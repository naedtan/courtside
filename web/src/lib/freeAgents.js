import { rescore } from './league'
import { buildTeam, winChance } from './matchup'

export const POOL_SIZE = 60

export function availablePool({ slates, week, taken, base, weights, status }) {
  const canStillPlay = (team) => (week.teams[team] || []).some((g) => (status.get(`${g.date}|${team}`) ?? g.status) === 'pre_game')
  const best = new Map()
  for (const r of slates.flatMap((s) => s.rows)) {
    if (r.out || taken.has(r.player_id) || !canStillPlay(r.team)) continue
    const { fpts } = rescore(r, base, weights)
    best.set(r.player_id, Math.max(fpts, best.get(r.player_id) ?? -Infinity))
  }
  return [...best].sort((a, b) => b[1] - a[1]).slice(0, POOL_SIZE).map(([pid]) => pid)
}

export function freeAgentRows({ pool, team, me, opp, ctx }) {
  return pool.map((pid) => {
    const { groups, total } = buildTeam({ ...team, players: [...team.players, pid] }, ctx)
    const added = groups.find((g) => g.key === 'bench').rows.find((r) => r.pid === pid)
    return {
      ...added,
      games: added.cells.filter((c) => c?.proj != null && !c.out && !c.live),
      gain: Math.max(0, total.value - me.total.value),
      chance: opp && winChance(total, opp.total),
    }
  }).filter((r) => r.games.length)
}
