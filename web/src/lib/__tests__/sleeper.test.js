import { describe, expect, it } from 'vitest'
import { pace } from '../sleeper'

const now = Date.parse('2026-12-18T00:30:00Z')
const game = (time, status = 'pre_game') => ({ date: '2026-12-17', team: 'MIA', time, status })

describe('pace', () => {
  it('polls every two minutes while a game is on', () => {
    expect(pace([game('2026-12-18T00:00:00Z')], new Map(), now)).toEqual({ live: true, wait: 2 * 60_000 })
  })
  it('waits for the next tip-off when nothing is on', () => {
    expect(pace([game('2026-12-18T02:30:00Z')], new Map(), now)).toEqual({ live: false, wait: 2 * 60 * 60_000 })
  })
  it('stops once every game is final', () => {
    const status = new Map([['2026-12-17|MIA', 'complete']])
    expect(pace([game('2026-12-18T00:00:00Z')], status, now)).toEqual({ live: false, wait: false })
  })
})
