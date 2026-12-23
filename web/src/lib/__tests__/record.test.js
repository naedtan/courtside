import { describe, expect, it } from 'vitest'
import { SORTS, closer, headline } from '../record'

const total = { ours: 4.9, sleeper: 5.2 }
const nights = (n) => Array(n).fill({})

describe('headline', () => {
  it('names a leader only when the verdict does', () => {
    expect(headline({ verdict: 'early', total, nights: nights(1) })).toMatch(/^1 night scored so far/)
    expect(headline({ verdict: 'close', total, nights: nights(12) })).toMatch(/too close to call/)
    expect(headline({ verdict: 'ours', total, nights: nights(12) })).toMatch(/Courtside is closer than Sleeper by 0\.3/)
    expect(headline({ verdict: 'sleeper', total, nights: nights(12) })).toMatch(/Sleeper is closer than Courtside/)
  })
})

describe('closer', () => {
  it('picks the smaller miss and calls equal misses a tie', () => {
    expect(closer({ ours: 20, sleeper: 25, actual: 21 })).toBe('ours')
    expect(closer({ ours: 20, sleeper: 25, actual: 30 })).toBe('sleeper')
    expect(closer({ ours: 20.1, sleeper: 20.3, actual: 20.2 })).toBe(null)
  })
})

it('sorts our biggest misses first', () => {
  const [, , byMiss] = SORTS.find(([id]) => id === 'misses')
  expect([{ ours: 20, actual: 21 }, { ours: 20, actual: 5 }].sort(byMiss)[0].actual).toBe(5)
})
