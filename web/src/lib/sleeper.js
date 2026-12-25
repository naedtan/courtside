import { useEffect, useRef } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { usToday } from './format'
import { leagueWeights } from './league'

const API = 'https://api.sleeper.app'
const MINUTE = 60_000
const LIVE_MS = 2 * MINUTE
const ROSTER_STALE_MS = 5 * MINUTE
const UNTIMED_MS = 15 * MINUTE
const MAX_WAIT_MS = 6 * 60 * MINUTE

export async function sleeper(path, root = `${API}/v1`) {
  const res = await fetch(root + path, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Sleeper answered ${res.status}. Try again in a minute.`)
  return res.json()
}

export function useSleeperMatchup(leagueId, userId, week, current = false) {
  const enabled = !!(leagueId && userId && week)
  const setup = useQuery({
    queryKey: ['sleeper-league', leagueId],
    enabled,
    staleTime: ROSTER_STALE_MS,
    queryFn: async () => {
      const [league, rosters, users] = await Promise.all([
        sleeper(`/league/${leagueId}`), sleeper(`/league/${leagueId}/rosters`), sleeper(`/league/${leagueId}/users`),
      ])
      return { league, rosters, users }
    },
  })
  const matchups = useQuery({
    queryKey: ['sleeper-matchups', leagueId, week],
    enabled: enabled && !!setup.data,
    staleTime: 0,
    refetchInterval: current ? LIVE_MS : false,
    queryFn: () => sleeper(`/league/${leagueId}/matchups/${week}`),
    select: (rows) => matchupTeams(setup.data, rows, userId, week),
  })
  const error = setup.error || matchups.error
  return { data: matchups.data, isError: !!error, error, refetch: matchups.refetch }
}

function matchupTeams({ league, rosters, users }, matchups, userId, week) {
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
      slots: (league.roster_positions || []).filter((p) => p !== 'BN' && p !== 'IR'),
      benchSlots: (league.roster_positions || []).filter((p) => p === 'BN').length,
      irSlots: league.settings?.reserve_slots || 0,
      starters: match?.starters || [],
      players: match?.players || roster?.players || [],
      reserve: roster?.reserve || [],
      points: match?.players_points || {},
      score: match?.points || 0,
    }
  }
  return {
    // Sleeper's API doesn't name Lock-In mode; game_mode 1 is what Lock-In leagues report.
    lockIn: league.settings?.game_mode === 1,
    weights: leagueWeights(league.scoring_settings),
    taken: new Set([
      ...rosters.flatMap((r) => [...(r.players || []), ...(r.reserve || []), ...(r.taxi || [])]),
      ...matchups.flatMap((m) => m.players || []),
    ]),
    me: team(mine, myMatch),
    opp: oppMatch ? team(oppRoster, oppMatch) : null,
  }
}

export function pace(games, status, now = Date.now()) {
  let live = false
  let next = Infinity
  const today = usToday(now)
  for (const g of games) {
    const state = status?.get(`${g.date}|${g.team}`) ?? g.status
    if (state === 'complete') continue
    const tip = g.time ? Date.parse(g.time) : null
    if (state !== 'pre_game' || (tip != null && tip <= now)) live = true
    else if (tip != null) next = Math.min(next, tip - now)
    else if (g.date === today) next = Math.min(next, UNTIMED_MS)
  }
  if (live) return { live, wait: LIVE_MS }
  return { live, wait: next === Infinity ? false : Math.min(Math.max(next, MINUTE), MAX_WAIT_MS) }
}

export function useSleeperLive(season, week, games) {
  const schedule = useQuery({
    queryKey: ['sleeper-schedule', season, week],
    enabled: !!(season && week),
    refetchInterval: (q) => pace(games, q.state.data).wait,
    queryFn: async () => {
      const status = new Map()
      for (const g of (await sleeper(`/schedule/nba/regular/${season}`, API)) || []) {
        if (g.week !== week) continue
        status.set(`${g.date}|${g.home?.team}`, g.status)
        status.set(`${g.date}|${g.away?.team}`, g.status)
      }
      return status
    },
  })
  const status = schedule.data
  const finished = status ? games.filter((g) => status.get(`${g.date}|${g.team}`) === 'complete').length : 0
  const stats = useQuery({
    queryKey: ['sleeper-stats', season, week, finished],
    enabled: !!status,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const rows = (await sleeper(`/stats/nba/${season}/${week}?season_type=regular`, API)) || []
      return new Map(rows.filter((r) => r.stats?.min > 0).map((r) => [`${r.player_id}|${r.date}`, r.stats]))
    },
  })
  return {
    data: status && stats.data ? { status, box: stats.data } : undefined,
    isLoading: schedule.isLoading || stats.isLoading,
    live: pace(games, status).live,
    finished,
  }
}

export function useFollowLive(query, { finished }) {
  const { refetch } = query
  const seen = useRef(finished)
  useEffect(() => {
    if (finished === seen.current) return
    seen.current = finished
    refetch()
  }, [finished, refetch])
}
