import { describe, expect, it } from 'vitest'
import { weekDates, weekRows } from '../projections'

const row = (id, fpts, extra = {}) => ({ player_id: id, name: id, fpts, minutes: 30, stats: { pts: fpts / 2 }, sleeper_fpts: fpts - 1, ...extra })

describe('weekDates', () => {
  it('keeps days from today through Sunday', () => {
    const days = ['2026-12-14', '2026-12-16', '2026-12-20', '2026-12-21'].map((date) => ({ date }))
    expect(weekDates(days, '2026-12-14')).toEqual(['2026-12-14', '2026-12-16', '2026-12-20'])
    expect(weekDates(days, '2026-12-20')).toEqual(['2026-12-20'])
  })
})

describe('weekRows', () => {
  it('sums games and skips the ones a player sits', () => {
    const [a, b] = weekRows([
      [row('a', 30), row('b', 20)],
      [row('a', 40), row('b', 0, { out: true, injury_status: 'Out' })],
    ])
    expect(a).toMatchObject({ games: 2, fpts: 70, sleeper_fpts: 68, out: false, stats: { pts: 35 } })
    expect(b).toMatchObject({ games: 1, out_games: 1, fpts: 20, injury_status: 'Out', out: false })
    expect(a.floor).toBeLessThan(70)
    expect(a.ceiling).toBeGreaterThan(70)
  })

  it('marks a player out when they sit every game', () => {
    const [p] = weekRows([[row('c', 0, { out: true })]])
    expect(p).toMatchObject({ out: true, games: 0, fpts: 0, sleeper_fpts: null })
  })
})
