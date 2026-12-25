import { describe, expect, it } from 'vitest'
import { availablePool, freeAgentRows } from '../freeAgents'
import { buildTeam } from '../matchup'

const weights = { pts: 1 }
const dates = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']
const [, , today, , friday] = dates
const game = (date, status = 'pre_game') => ({ date, opp: 'CHI', home: true, status })
const week = { dates, teams: { MIA: [game(today), game(friday)], LAL: [game(today, 'complete')], BOS: [game(today, 'in_progress'), game(friday)] } }
const row = (player_id, team, fpts, extra = {}) => ({ player_id, team, fpts, floor: 0, ceiling: 0, stats: {}, out: false, ...extra })
const slate = (date, rows) => ({ date, rows })
const live = { status: new Map(), box: new Map() }

const history = (team) => ({ name: team, team, positions: ['C'], games: [], season_avg: {} })
const team = { name: 'Me', slots: ['C'], benchSlots: 1, irSlots: 0, starters: ['mine'], players: ['mine'], reserve: [], points: {}, score: 0 }

const setup = (fa, lockIn = true) => {
  const slates = {
    [today]: slate(today, [row('mine', 'MIA', 20), row('fa', fa.team, fa.fpts)]),
    [friday]: slate(friday, [row('mine', 'MIA', 20), row('fa', fa.team, fa.fpts)]),
  }
  const ctx = { week, slates, base: weights, weights, lockIn, live, marks: new Set(), histories: { mine: history('MIA'), fa: history(fa.team) } }
  const me = buildTeam(team, ctx)
  const opp = { total: { value: 30, variance: 25 } }
  return freeAgentRows({ pool: ['fa'], team, me, opp, ctx })
}

describe('availablePool', () => {
  const pool = (rows, taken = []) => availablePool({ slates: [slate(today, rows)], week, taken: new Set(taken), base: weights, weights, status: live.status })

  it('ranks players nobody has and skips anyone out or finished for the week', () => {
    const rows = [row('low', 'MIA', 10), row('high', 'BOS', 30), row('taken', 'MIA', 50), row('hurt', 'MIA', 40, { out: true }), row('done', 'LAL', 45)]
    expect(pool(rows, ['taken'])).toEqual(['high', 'low'])
  })
})

describe('freeAgentRows', () => {
  it('adds a better player to the total and the chance to win', () => {
    const [fa] = setup({ team: 'MIA', fpts: 40 })
    expect(fa.games).toHaveLength(2)
    expect(fa.gain).toBeGreaterThan(15)
    expect(fa.chance).toBeGreaterThan(0.9)
  })

  it('adds nothing when the player would not make the lineup', () => {
    const [fa] = setup({ team: 'MIA', fpts: 10 })
    expect(fa.gain).toBe(0)
  })

  it.each([true, false])('ignores a game that has already started (Lock-In %s)', (lockIn) => {
    const [fa] = setup({ team: 'BOS', fpts: 40 }, lockIn)
    expect(fa.games.map((c) => c.date)).toEqual([friday])
    if (lockIn) expect(fa.value).toBe(40)
  })
})
