import { useQueries, useQuery } from '@tanstack/react-query'
import { gamePoints, rescore } from './league'

const SLEEPER = 'https://api.sleeper.app/v1'
const get = async (path) => {
  const res = await fetch(SLEEPER + path)
  if (!res.ok) throw new Error(`Sleeper answered ${res.status}. Try again in a minute.`)
  return res.json()
}

/** League, rosters, owners and this week's pairings, straight from Sleeper. */
export function useSleeperMatchup(leagueId, userId, week) {
  return useQuery({
    queryKey: ['sleeper-matchup', leagueId, week],
    enabled: !!(leagueId && userId && week),
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const [league, rosters, users, matchups] = await Promise.all([
        get(`/league/${leagueId}`), get(`/league/${leagueId}/rosters`),
        get(`/league/${leagueId}/users`), get(`/league/${leagueId}/matchups/${week}`),
      ])
      const mine = rosters.find((r) => r.owner_id === userId || (r.co_owners || []).includes(userId))
      if (!mine) throw new Error("You don't have a team in this league.")
      const myMatch = (matchups || []).find((m) => m.roster_id === mine.roster_id)
      if (!myMatch?.matchup_id) throw new Error(`No matchup for week ${week} yet (a bye, or the schedule isn't out).`)
      const oppMatch = matchups.find((m) => m.matchup_id === myMatch.matchup_id && m.roster_id !== mine.roster_id)
      const oppRoster = rosters.find((r) => r.roster_id === oppMatch?.roster_id)
      const team = (roster, match) => {
        const user = users.find((u) => u.user_id === roster?.owner_id)
        return {
          name: user?.metadata?.team_name || user?.display_name || 'Opponent',
          owner: user?.display_name,
          // Starting slots, bench size and IR size all come from the league's settings.
          slots: (league.roster_positions || []).filter((p) => p !== 'BN' && p !== 'IR'),
          benchSlots: (league.roster_positions || []).filter((p) => p === 'BN').length,
          irSlots: league.settings?.reserve_slots || 0,
          starters: match?.starters || [],
          players: match?.players || roster?.players || [],
          reserve: roster?.reserve || [],
          points: match?.players_points || {},
        }
      }
      return {
        // Sleeper's "Lock-In" leagues count one game per player per week. The API doesn't name
        // the mode; game_mode 1 matched in the leagues we checked. The page lets you switch it.
        lockIn: league.settings?.game_mode === 1,
        me: team(mine, myMatch),
        opp: oppMatch ? team(oppRoster, oppMatch) : null,
      }
    },
  })
}

export function useSlates(dates, version) {
  return useQueries({
    queries: dates.map((d) => ({
      queryKey: ['slate', d, version],
      queryFn: async () => {
        const res = await fetch(`/data/slate-${d}.json?v=${version}`)
        return res.ok ? res.json() : null
      },
      staleTime: Infinity,
    })),
  })
}

// --- maths ------------------------------------------------------------------------

const pdf = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)
export function cdf(z) {
  // Abramowitz and Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2)
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2
}
/** E[max(X, c)] for X ~ Normal(mu, sd). */
const expMax = (mu, sd, c) => {
  if (sd <= 0) return Math.max(mu, c)
  const d = (mu - c) / sd
  return mu * cdf(d) + sd * pdf(d) + c * cdf(-d)
}
// Spread of one game's fantasy points, from the model's backtest residuals.
export const gameSd = (fp) => 0.13 * fp + 4.3

/**
 * One player's week: a cell per day, and the value the matchup gets from them.
 * Every-game leagues add up all games. Lock-In leagues keep one game, so the
 * value is what you'd expect if you lock a finished game only when it beats
 * what's still to come (backward induction over the remaining games).
 */
export function playerWeek({ pid, week, history, slates, base, weights, counted, lockIn }) {
  const team = history?.team
  const games = team ? week.teams[team] || [] : []
  const played = new Map((history?.games || []).map((g) => [g.date, g]))
  const cells = week.dates.map((date) => {
    const g = games.find((x) => x.date === date)
    if (!g) return null
    const cell = dayCell(g, date)
    return g.status === 'pre_game' && g.time ? { ...cell, time: g.time } : cell
  })
  function dayCell(g, date) {
    const opp = `${g.home ? '' : '@'}${g.opp}`
    if (g.status === 'complete') {
      const box = played.get(date)
      return box ? { date, opp, actual: gamePoints(box, weights) } : { date, opp, dnp: true }
    }
    const slate = slates[date]
    if (slate) {
      const row = slate.rows.find((r) => r.player_id === pid)
      if (!row) return { date, opp, out: true, proj: 0, sd: 0 }
      const r = rescore(row, base, weights)
      return { date, opp, proj: r.fpts, sleeper: r.sleeper_fpts, sd: gameSd(r.fpts), injury: row.injury_status, live: g.status !== 'pre_game' }
    }
    // Beyond the projected days: fall back to the season average.
    const avg = history?.season_avg?.fpts != null ? gamePoints(history.season_avg, weights) : 0
    return { date, opp, proj: avg, sd: gameSd(avg), rough: true, live: g.status !== 'pre_game' }
  }

  const done = cells.filter((c) => c && (c.actual != null || c.dnp))
  const ahead = cells.filter((c) => c && c.proj != null)

  if (!lockIn) {
    const value = done.reduce((s, c) => s + (c.actual || 0), 0) + ahead.reduce((s, c) => s + c.proj, 0)
    const variance = ahead.reduce((s, c) => s + c.sd * c.sd, 0)
    return { cells, value, variance, sofar: done.reduce((s, c) => s + (c.actual || 0), 0) }
  }

  // Lock-In. A finished game whose score Sleeper is still counting after a later game
  // has started (or finished) was locked.
  const latest = done.length ? (done.at(-1).actual ?? 0) : null
  const laterStarted = (i) => i < done.length - 1 || (ahead[0]?.live ?? false)
  const lockedIdx = counted != null && counted > 0
    ? done.findIndex((c, i) => c.actual != null && laterStarted(i) && Math.abs(c.actual - counted) < 0.05)
    : -1
  if (lockedIdx >= 0) {
    done[lockedIdx].locked = true
    return { cells, value: counted, variance: 0, sofar: counted, locked: true }
  }
  let cont = null // expected value of passing on everything finished so far
  for (let i = ahead.length - 1; i >= 0; i--) {
    const c = ahead[i]
    cont = cont == null ? c.proj : expMax(c.proj, c.sd, cont)
  }
  if (cont == null) {
    if (done.length) done.at(-1).locked = true // last game of the week counts
    return { cells, value: latest ?? 0, variance: 0, sofar: latest ?? 0 }
  }
  const first = ahead[0]
  const variance = first.sd * first.sd
  // The latest finished game can still be locked until the next one tips off.
  if (latest != null && !first.live) {
    const lock = latest >= cont
    if (lock) done.at(-1).suggest = true
    return { cells, value: Math.max(latest, cont), variance: lock ? 0 : variance, sofar: latest, advice: lock ? 'Lock' : 'Pass' }
  }
  return { cells, value: cont, variance, sofar: null }
}

export const winChance = (a, b) => {
  const sd = Math.sqrt(a.variance + b.variance)
  return sd > 0 ? cdf((a.value - b.value) / sd) : a.value > b.value ? 1 : a.value < b.value ? 0 : 0.5
}
