const pts = (x) => x.toFixed(1)
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`

export function headline({ verdict, total, nights }) {
  const gap = pts(Math.abs(total.sleeper - total.ours))
  if (verdict === 'early') return `${plural(nights.length, 'night')} scored so far. That's too few to say who is better.`
  if (verdict === 'close') return `After ${plural(nights.length, 'night')}, it's too close to call.`
  return verdict === 'ours'
    ? `After ${plural(nights.length, 'night')}, Courtside is closer than Sleeper by ${gap} points a player.`
    : `After ${plural(nights.length, 'night')}, Sleeper is closer than Courtside by ${gap} points a player.`
}

const miss = (p, who) => Math.abs(p[who] - p.actual)

export const closer = (p) => {
  const gap = miss(p, 'sleeper') - miss(p, 'ours')
  return Math.abs(gap) < 1e-9 ? null : gap > 0 ? 'ours' : 'sleeper'
}

export const SORTS = [
  ['scores', 'Top scores', (a, b) => b.actual - a.actual],
  ['misses', 'Our biggest misses', (a, b) => miss(b, 'ours') - miss(a, 'ours')],
]
