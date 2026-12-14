import { gamePoints, rescore } from './league'

const pdf = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)
export function cdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2)
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2
}
const expMax = (mu, sd, c) => {
  if (sd <= 0) return Math.max(mu, c)
  const d = (mu - c) / sd
  return mu * cdf(d) + sd * pdf(d) + c * cdf(-d)
}
export const gameSd = (fp) => 0.13 * fp + 4.3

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

  const latest = done.length ? (done.at(-1).actual ?? 0) : null
  const laterStarted = (i) => i < done.length - 1 || (ahead[0]?.live ?? false)
  const lockedIdx = counted != null && counted > 0
    ? done.findIndex((c, i) => c.actual != null && laterStarted(i) && Math.abs(c.actual - counted) < 0.05)
    : -1
  if (lockedIdx >= 0) {
    done[lockedIdx].locked = true
    return { cells, value: counted, variance: 0, sofar: counted, locked: true }
  }
  let cont = null
  for (let i = ahead.length - 1; i >= 0; i--) {
    const c = ahead[i]
    cont = cont == null ? c.proj : expMax(c.proj, c.sd, cont)
  }
  if (cont == null) {
    if (done.length) done.at(-1).locked = true
    return { cells, value: latest ?? 0, variance: 0, sofar: latest ?? 0 }
  }
  const first = ahead[0]
  const variance = first.sd * first.sd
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
