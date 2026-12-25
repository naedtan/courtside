import { usePlayers, useSlates } from './api'
import { availablePool, freeAgentRows } from './freeAgents'
import { useMatchup } from './useMatchup'

export function useFreeAgents({ meta, week, league, base }) {
  const m = useMatchup({ meta, week, league, base, followAllGames: true })
  const slates = useSlates(meta.days.filter((d) => d.projected).map((d) => d.date), meta.generated_at)
  const ready = m.status === 'ready' && slates.every((q) => !q.isLoading)
  const pool = ready
    ? availablePool({
      slates: slates.flatMap((q) => q.data || []), week, base,
      taken: m.sleeper.taken, weights: m.ctx.weights, status: m.ctx.live.status,
    })
    : []
  const players = usePlayers(pool, meta.generated_at)

  if (m.status !== 'ready') return m
  if (players.error) return { status: 'error', title: "The free agents didn't load", error: players.error }
  if (!ready || !players.data) return { status: 'loading' }

  const ctx = { ...m.ctx, histories: { ...m.ctx.histories, ...players.data } }
  return { ...m, rows: freeAgentRows({ pool, team: m.sleeper.me, me: m.me, opp: m.opp, ctx }) }
}
