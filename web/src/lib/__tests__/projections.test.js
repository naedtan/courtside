import { describe, expect, it } from 'vitest'
import { lockInValue, weekDates, weekRows } from '../projections'

const row = (id, fpts, extra = {}) => ({ player_id: id, name: id, fpts, floor: fpts - 10, ceiling: fpts + 10, minutes: 30, stats: { pts: fpts / 2 }, sleeper_fpts: fpts - 1, ...extra })

describe('weekDates', () => {
  it('keeps days from today through Sunday', () => {
    const days = ['2026-12-14', '2026-12-16', '2026-12-20', '2026-12-21'].map((date) => ({ date }))
    expect(weekDates(days, '2026-12-14')).toEqual(['2026-12-14', '2026-12-16', '2026-12-20'])
    expect(weekDates(days, '2026-12-20')).toEqual(['2026-12-20'])
  })
})

describe('lockInValue', () => {
  it('is the projection for a single game and grows with more chances', () => {
    expect(lockInValue([30])).toBe(30)
    expect(lockInValue([30, 30])).toBeGreaterThan(30)
    expect(lockInValue([30, 30, 30])).toBeGreaterThan(lockInValue([30, 30]))
  })
})

describe('weekRows', () => {
  it('values a player by Lock-In and skips games they sit', () => {
    const [a, b] = weekRows([
      [row('a', 30), row('b', 20)],
      [row('a', 40), row('b', 0, { out: true, injury_status: 'Out' })],
    ])
    expect(a).toMatchObject({ games: 2, out: false, stats: { pts: 17.5 }, floor: 30, ceiling: 50 })
    expect(a.fpts).toBeGreaterThan(40)
    expect(a.fpts).toBeLessThan(70)
    expect(b).toMatchObject({ games: 1, out_games: 1, fpts: 20, sleeper_fpts: 19, injury_status: 'Out', out: false })
  })

  it('keeps a healthy projection for a player who sits every game', () => {
    const [p] = weekRows([[row('c', 25, { out: true, sleeper_fpts: null })]])
    expect(p).toMatchObject({ out: true, games: 0, fpts: 25, sleeper_fpts: null })
  })
})
