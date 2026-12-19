import { describe, expect, it } from 'vitest'
import { gamePoints, rescore } from '../league'
import { bestLineup, buildTeam, playerWeek, winChance } from '../matchup'

const base = { pts: 0.5, reb: 1, ast: 1, stl: 2, blk: 2, to: -1, tpm: 0.5, dd: 1, td: 2, bonus_pt_40p: 2, bonus_pt_50p: 2 }
const league = { ...base, pts: 1, reb: 1.2, ast: 1.5 }

const week = {
  dates: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'],
  teams: {
    MIA: [
      { date: '2026-12-14', opp: 'CHI', home: false, status: 'complete' },
      { date: '2026-12-16', opp: 'MEM', home: false, status: 'pre_game' },
      { date: '2026-12-18', opp: 'LAC', home: true, status: 'pre_game' },
    ],
  },
}
const history = {
  team: 'MIA',
  season_avg: { pts: 20, reb: 8, ast: 4, stl: 1, blk: 1, to: 2, tpm: 1, dd: 0, td: 0, fpts: 30 },
  games: [{ date: '2026-12-14', pts: 30, reb: 10, ast: 5, stl: 1, blk: 1, to: 2, tpm: 2, dd: 1, td: 0 }],
}
const slateRow = { player_id: '1', fpts: 30, floor: 20, ceiling: 40, stats: { pts: 20, reb: 8, ast: 4 }, sleeper_fpts: 28, sleeper_stats: { pts: 18, reb: 7, ast: 4 } }
const slates = { '2026-12-16': { rows: [slateRow] } }

describe('gamePoints', () => {
  it('takes off points for technical and flagrant fouls', () => {
    expect(gamePoints({ pts: 30, tf: 1, ff: 1 }, { pts: 1, tf: -2, ff: -2 })).toBe(26)
  })
  it('adds bonuses at 40 and 50 points', () => {
    expect(gamePoints({ pts: 39 }, base)).toBe(19.5)
    expect(gamePoints({ pts: 40 }, base)).toBe(22)
    expect(gamePoints({ pts: 50 }, base)).toBe(29)
  })
})

describe('rescore', () => {
  it('moves our projection and Sleeper projection by the weight change', () => {
    const r = rescore(slateRow, base, league)
    expect(r.fpts).toBe(30 + 0.5 * 20 + 0.2 * 8 + 0.5 * 4)
    expect(r.sleeper_fpts).toBe(28 + 0.5 * 18 + 0.2 * 7 + 0.5 * 4)
  })
  it('moves both projections by the bonus weight change times the bonus chance', () => {
    const row = { ...slateRow, stats: { ...slateRow.stats, dd: 0.4, td: 0.05, bonus_pt_40p: 0.1 }, sleeper_stats: { ...slateRow.sleeper_stats, dd: 0.3 } }
    const r = rescore(row, base, { ...base, dd: 3, td: 5, bonus_pt_40p: 0 })
    expect(r.fpts).toBe(Math.round((30 + 2 * 0.4 + 3 * 0.05 - 2 * 0.1) * 10) / 10)
    expect(r.sleeper_fpts).toBe(Math.round((28 + 2 * 0.3) * 10) / 10)
  })
  it('hides Sleeper number when its stat line is missing and scoring differs', () => {
    expect(rescore({ ...slateRow, sleeper_stats: null }, base, league).sleeper_fpts).toBeNull()
    expect(rescore({ ...slateRow, sleeper_stats: null }, base, base).sleeper_fpts).toBe(28)
  })
})

describe('playerWeek', () => {
  const args = { pid: '1', week, history, slates, base, weights: base }

  it('sums every game when Lock-In is off', () => {
    const w = playerWeek({ ...args, lockIn: false })
    const actual = gamePoints(history.games[0], base)
    expect(w.sofar).toBe(actual)
    expect(w.value).toBeCloseTo(actual + 30 + gamePoints(history.season_avg, base))
    expect(w.cells[2].proj).toBe(30)
    expect(w.cells[4].rough).toBe(true)
  })

  it('values a finished unlocked game at the better of keeping it and what is left', () => {
    const w = playerWeek({ ...args, lockIn: true, counted: 0 })
    expect(w.value).toBeGreaterThanOrEqual(gamePoints(history.games[0], base))
    expect(w.advice).toBeUndefined()
    expect(w.cells[0].suggest).toBeUndefined()
  })

  it('gives a bench player only the games left in Lock-In', () => {
    const w = playerWeek({ ...args, lockIn: true, counted: 0, starter: false })
    expect(w.sofar).toBeNull()
    expect(w.value).toBeLessThan(gamePoints(history.games[0], base))
  })

  it('reads finished games and statuses from live Sleeper data first', () => {
    const live = {
      status: new Map([['2026-12-16|MIA', 'complete']]),
      box: new Map([['1|2026-12-16', { pts: 10, reb: 2 }]]),
    }
    const w = playerWeek({ ...args, lockIn: true, counted: gamePoints(history.games[0], base), live })
    expect(w.cells[2].actual).toBe(gamePoints({ pts: 10, reb: 2 }, base))
    expect(w.locked).toBe(true)
    expect(w.cells[0].locked).toBe(true)
  })

  it('reads a lock from the points Sleeper is still counting', () => {
    const live = { ...week, teams: { MIA: week.teams.MIA.map((g, i) => (i === 1 ? { ...g, status: 'in_progress' } : g)) } }
    const actual = gamePoints(history.games[0], base)
    const w = playerWeek({ ...args, week: live, lockIn: true, counted: actual })
    expect(w.locked).toBe(true)
    expect(w.value).toBe(actual)
  })

  it('finds the locked game when Sleeper scores it a little differently', () => {
    const live = {
      status: new Map([['2026-12-16|MIA', 'complete'], ['2026-12-18|MIA', 'complete']]),
      box: new Map([['1|2026-12-16', { pts: 50, reb: 20 }], ['1|2026-12-18', { pts: 10 }]]),
    }
    const counted = gamePoints(history.games[0], base) + 1.5
    const w = playerWeek({ ...args, lockIn: true, counted, live })
    expect(w.cells[0].locked).toBe(true)
    expect(w.cells[2].locked).toBeUndefined()
    expect(w.cells[4].locked).toBeUndefined()
    expect(w.value).toBe(counted)
  })

  it('counts a latest game the user marked as locked', () => {
    const w = playerWeek({ ...args, lockIn: true, counted: 0, marks: new Set(['1|2026-12-14']) })
    expect(w.locked).toBe(true)
    expect(w.mark).toBe('1|2026-12-14')
    expect(w.value).toBe(gamePoints(history.games[0], base))
    expect(w.cells[0].locked).toBe(true)
  })

  it('marks a player out when the slate leaves them off', () => {
    const w = playerWeek({ ...args, pid: '2', lockIn: false })
    expect(w.cells[2].out).toBe(true)
  })
})

describe('bestLineup', () => {
  it('fills slots with the best eligible players', () => {
    const picked = bestLineup(['PG', 'C', 'UTIL'], [
      { value: 30, positions: ['PG'] },
      { value: 25, positions: ['SG'] },
      { value: 20, positions: ['C'] },
      { value: 40, positions: ['PG'] },
    ])
    expect([...picked].sort()).toEqual([0, 2, 3])
  })
  it('keeps required players even when someone scores more', () => {
    const picked = bestLineup(['C'], [{ value: 10, positions: ['C'], required: true }, { value: 50, positions: ['C'] }])
    expect([...picked]).toEqual([0])
  })
})

describe('buildTeam', () => {
  const lateWeek = { ...week, teams: { MIA: week.teams.MIA, BOS: [{ date: '2026-12-16', opp: 'NYK', home: true, status: 'pre_game' }] } }
  const histories = {
    1: { ...history, name: 'Starter', positions: ['PG'] },
    2: { team: 'BOS', name: 'Bench', positions: ['PG'], season_avg: { fpts: 0 }, games: [] },
  }
  const strongBench = { '2026-12-16': { rows: [slateRow, { ...slateRow, player_id: '2', fpts: 60, stats: {}, sleeper_stats: {} }] } }
  const team = { name: 'Me', slots: ['PG'], starters: ['1'], players: ['1', '2'], reserve: [], benchSlots: 1, irSlots: 0, points: {}, score: 0 }
  const ctx = { week: lateWeek, slates: strongBench, base, weights: base, histories }

  it('counts a better bench player in the Lock-In projection', () => {
    const t = buildTeam(team, { ...ctx, lockIn: true })
    expect(t.total.value).toBeCloseTo(60, 0)
  })

  it('keeps a locked starter in the Lock-In projection', () => {
    const live = { status: new Map([['2026-12-16|MIA', 'in_progress']]), box: new Map() }
    const counted = gamePoints(history.games[0], base)
    const t = buildTeam({ ...team, points: { 1: counted } }, { ...ctx, lockIn: true, live })
    expect(t.total.value).toBe(counted)
    expect(t.sofar).toBe(counted)
  })

  it('adds Sleeper points to the best daily lineup from the whole roster', () => {
    const t = buildTeam({ ...team, score: 45 }, { ...ctx, lockIn: false })
    expect(t.total.value).toBeCloseTo(45 + 60 + gamePoints(history.season_avg, base))
  })

  it('marks the games the daily lineup counts and totals each day', () => {
    const t = buildTeam(team, { ...ctx, lockIn: false })
    const [starter] = t.groups[0].rows
    const [bench] = t.groups[1].rows
    expect(starter.cells[0].counts).toBe(true)
    expect(starter.cells[2].counts).toBeUndefined()
    expect(bench.cells[2].counts).toBe(true)
    expect(t.total.days[0]).toBe(gamePoints(history.games[0], base))
    expect(t.total.days[2]).toBe(60)
    expect(t.total.days[1]).toBe(0)
  })

  it('marks the games still in play for the picked Lock-In player', () => {
    const t = buildTeam(team, { ...ctx, lockIn: true })
    expect(t.groups[1].rows[0].cells[2].counts).toBe(true)
    expect(t.groups[0].rows[0].cells[2].counts).toBeUndefined()
    expect(t.total.days).toBeUndefined()
  })

  it('greys out a finished Lock-In game that is not locked', () => {
    const t = buildTeam({ ...team, starters: ['1'], players: ['1'], benchSlots: 0 }, { ...ctx, lockIn: true })
    const [starter] = t.groups[0].rows
    expect(starter.locked).toBeFalsy()
    expect(starter.cells[0].counts).toBeUndefined()
    expect(starter.cells[2].counts).toBe(true)
  })
})

describe('winChance', () => {
  it('is even for equal teams and rises with the lead', () => {
    expect(winChance({ value: 300, variance: 100 }, { value: 300, variance: 100 })).toBeCloseTo(0.5, 2)
    expect(winChance({ value: 320, variance: 100 }, { value: 300, variance: 100 })).toBeGreaterThan(0.9)
  })
})
