import { expMax, gameSd } from './matchup'

export function weekDates(days, today) {
  const d = new Date(today + 'T12:00:00Z')
  const sunday = new Date(d.getTime() + ((7 - d.getUTCDay()) % 7) * 86_400_000).toISOString().slice(0, 10)
  return days.filter((x) => x.date >= today && x.date <= sunday).map((x) => x.date)
}

export function lockInValue(points) {
  let cont = null
  for (let i = points.length - 1; i >= 0; i--) {
    cont = cont == null ? points[i] : expMax(points[i], gameSd(points[i]), cont)
  }
  return cont
}

export function weekRows(dayRows) {
  const byPlayer = new Map()
  for (const rows of dayRows) {
    for (const r of rows) {
      const p = byPlayer.get(r.player_id) || { first: r, played: [], sat: [], out_games: 0 }
      if (r.out) {
        p.out_games += 1
        p.sat.push(r)
      } else p.played.push(r)
      p.injury_status = r.injury_status || p.injury_status
      byPlayer.set(r.player_id, p)
    }
  }
  const r1 = (x) => Math.round(x * 10) / 10
  return [...byPlayer.values()].map(({ first, played: playing, sat, out_games, injury_status }) => {
    const games = playing.length
    const base = { ...first, game_id: null, games, out_games, injury_status, out: games === 0 }
    const played = games ? playing : sat
    const stats = {}
    for (const g of played) for (const [k, v] of Object.entries(g.stats || {})) stats[k] = (stats[k] || 0) + v / played.length
    const sleeper = played.every((g) => g.sleeper_fpts != null) ? lockInValue(played.map((g) => g.sleeper_fpts)) : null
    return {
      ...base,
      fpts: r1(lockInValue(played.map((g) => g.fpts))),
      floor: r1(Math.max(...played.map((g) => g.floor))),
      ceiling: r1(Math.max(...played.map((g) => g.ceiling))),
      minutes: r1(played.reduce((s, g) => s + g.minutes, 0) / played.length),
      stats,
      sleeper_fpts: sleeper == null ? null : r1(sleeper),
    }
  })
}
