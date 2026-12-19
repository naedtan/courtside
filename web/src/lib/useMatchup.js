import { usePlayers, useSlates } from './api'
import { buildTeam, winChance } from './matchup'
import { usToday } from './format'
import { useFollowLive, useSleeperLive, useSleeperMatchup } from './sleeper'

export function useMatchup({ meta, week, league, base, lockIn: lockInChoice = null }) {
  const sleeper = useSleeperMatchup(league?.id, league?.userId, week?.week, !!week?.dates.includes(usToday()))
  const rostered = [sleeper.data?.me, sleeper.data?.opp].flatMap((t) => t ? [...t.players, ...t.reserve] : [])
  const players = usePlayers([...new Set(rostered)].filter((pid) => pid && pid !== '0'), meta.generated_at)
  const teams = new Set(Object.values(players.data || {}).map((h) => h?.team).filter(Boolean))
  const games = [...teams].flatMap((team) => (week?.teams[team] || []).map((g) => ({ ...g, team })))
  const live = useSleeperLive(meta.season, week?.week, games)
  useFollowLive(sleeper, live)
  const projected = new Set(meta.days.filter((d) => d.projected).map((d) => d.date))
  const slateQueries = useSlates((week?.dates || []).filter((d) => projected.has(d)), meta.generated_at)
  const slates = Object.fromEntries(slateQueries.filter((q) => q.data).map((q) => [q.data.date, q.data]))
  const slatesReady = slateQueries.every((q) => !q.isLoading)

  if (!league?.userId) return { status: 'no-league' }
  if (!week) return { status: 'no-week' }
  if (sleeper.isError) return { status: 'error', title: "Your matchup didn't load", error: sleeper.error }
  if (players.error) return { status: 'error', title: "Your players didn't load", error: players.error }
  if (!sleeper.data || !players.data || !slatesReady || live.isLoading) return { status: 'loading' }

  const lockIn = lockInChoice ?? sleeper.data.lockIn
  const ctx = { week, slates, base, weights: sleeper.data.weights, lockIn, histories: players.data, live: live.data }
  const me = buildTeam(sleeper.data.me, ctx)
  const opp = sleeper.data.opp && buildTeam(sleeper.data.opp, ctx)
  return { status: 'ready', lockIn, me, opp, chance: opp ? winChance(me.total, opp.total) : null }
}
