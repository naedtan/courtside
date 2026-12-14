import { gameSd } from './matchup'

export function weekDates(days, today) {
  const d = new Date(today + 'T12:00:00Z')
  const sunday = new Date(d.getTime() + ((7 - d.getUTCDay()) % 7) * 86_400_000).toISOString().slice(0, 10)
  return days.filter((x) => x.date >= today && x.date <= sunday).map((x) => x.date)
}

export function weekRows(dayRows) {
  const byPlayer = new Map()
  for (const rows of dayRows) {
    for (const r of rows) {
      const p = byPlayer.get(r.player_id) || { ...r, games: 0, out_games: 0, fpts: 0, minutes: 0, stats: {}, sleeper_fpts: null, variance: 0 }
      if (r.out) {
        p.out_games += 1
      } else {
        p.games += 1
        p.fpts += r.fpts
        p.minutes += r.minutes
        p.variance += gameSd(r.fpts) ** 2
        for (const [k, v] of Object.entries(r.stats || {})) p.stats[k] = (p.stats[k] || 0) + v
        if (r.sleeper_fpts != null) p.sleeper_fpts = (p.sleeper_fpts || 0) + r.sleeper_fpts
      }
      p.injury_status = r.injury_status || p.injury_status
      byPlayer.set(r.player_id, p)
    }
  }
  const r1 = (x) => Math.round(x * 10) / 10
  return [...byPlayer.values()].map(({ variance, ...p }) => {
    const sd = Math.sqrt(variance)
    return {
      ...p,
      game_id: null,
      out: p.games === 0,
      fpts: r1(p.fpts),
      minutes: r1(p.minutes),
      sleeper_fpts: p.sleeper_fpts == null ? null : r1(p.sleeper_fpts),
      floor: r1(Math.max(0, p.fpts - 1.28 * sd)),
      ceiling: r1(p.fpts + 1.28 * sd),
    }
  })
}
