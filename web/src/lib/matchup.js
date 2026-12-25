import { gamePoints, rescore } from './league'
import { positionsOf } from './format'

const pdf = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)
// Abramowitz and Stegun 7.1.26 approximation of the error function.
export function cdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2)
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2
}
export const expMax = (mu, sd, c) => {
  if (sd <= 0) return Math.max(mu, c)
  const d = (mu - c) / sd
  return mu * cdf(d) + sd * pdf(d) + c * cdf(-d)
}
export const gameSd = (fp) => 0.13 * fp + 4.3

const NO_LIVE = { status: new Map(), box: new Map() }

export function playerWeek({ pid, week, history, slates, base, weights, counted, lockIn, starter = true, live = NO_LIVE, marks = new Set() }) {
  const team = history?.team
  const games = (team ? week.teams[team] || [] : []).map((g) => ({ ...g, status: live.status.get(`${g.date}|${team}`) ?? g.status }))
  const played = new Map((history?.games || []).map((g) => [g.date, g]))
  const cells = week.dates.map((date) => {
    const g = games.find((x) => x.date === date)
    if (!g) return null
    const cell = dayCell(g, date)
    return g.status === 'pre_game' && g.time ? { ...cell, time: g.time } : cell
  })
  function dayCell(g, date) {
    const opp = `${g.home ? '' : '@'}${g.opp}`
    if (g.status === 'complete') {
      const box = live.box.get(`${pid}|${date}`) ?? played.get(date)
      return box ? { date, opp, actual: gamePoints(box, weights) } : { date, opp, dnp: true }
    }
    const slate = slates[date]
    if (slate) {
      const row = slate.rows.find((r) => r.player_id === pid)
      if (!row || row.out) return { date, opp, out: true, proj: 0, sd: 0 }
      const r = rescore(row, base, weights)
      const now = live.box.get(`${pid}|${date}`)
      return { date, opp, proj: r.fpts, sleeper: r.sleeper_fpts, sd: gameSd(r.fpts), injury: row.injury_status, live: g.status !== 'pre_game', now: now ? gamePoints(now, weights) : 0 }
    }
    const avg = history?.season_avg?.fpts != null ? gamePoints(history.season_avg, weights) : 0
    return { date, opp, proj: avg, sd: gameSd(avg), rough: true, live: g.status !== 'pre_game', now: 0 }
  }

  const done = cells.filter((c) => c && (c.actual != null || c.dnp))
  const ahead = cells.filter((c) => c && c.proj != null && (starter || !c.live))

  if (!lockIn) {
    const value = done.reduce((s, c) => s + (c.actual || 0), 0) + ahead.reduce((s, c) => s + c.proj, 0)
    const variance = ahead.reduce((s, c) => s + c.sd * c.sd, 0)
    return { cells, value, variance, sofar: done.reduce((s, c) => s + (c.actual || 0), 0) }
  }

  const latest = starter && done.length ? (done.at(-1).actual ?? 0) : null
  const laterStarted = (i) => i < done.length - 1 || (ahead[0]?.live ?? false)
  const lockedIdx = starter && counted > 0 ? nearestGame(done, counted) : -1
  if (lockedIdx >= 0 && (laterStarted(lockedIdx) || !ahead.length)) {
    done[lockedIdx].locked = true
    return { cells, value: counted, variance: 0, sofar: counted, locked: true }
  }
  let cont = null
  for (let i = ahead.length - 1; i >= 0; i--) {
    const c = ahead[i]
    cont = cont == null ? c.proj : expMax(c.proj, c.sd, cont)
  }
  if (cont == null) {
    const final = latest != null
    if (final) done.at(-1).locked = true
    return { cells, value: latest ?? 0, variance: 0, sofar: latest ?? 0, locked: final }
  }
  const first = ahead[0]
  const variance = first.sd * first.sd
  if (latest != null && !first.live) {
    const last = done.at(-1)
    const mark = last.actual != null ? `${pid}|${last.date}` : null
    if (mark && marks.has(mark)) {
      last.locked = true
      return { cells, value: latest, variance: 0, sofar: latest, locked: true, mark }
    }
    return { cells, value: Math.max(latest, cont), variance: latest >= cont ? 0 : variance, sofar: latest, mark }
  }
  return { cells, value: cont, variance, sofar: null }
}

function nearestGame(games, points) {
  let best = -1
  games.forEach((c, i) => {
    if (c.actual != null && (best < 0 || Math.abs(c.actual - points) < Math.abs(games[best].actual - points))) best = i
  })
  return best
}

export const winChance = (a, b) => {
  const sd = Math.sqrt(a.variance + b.variance)
  return sd > 0 ? cdf((a.value - b.value) / sd) : a.value > b.value ? 1 : a.value < b.value ? 0 : 0.5
}

const SLOT_POSITIONS = { G: ['PG', 'SG'], F: ['SF', 'PF'] }
const fitsSlot = (slot, positions) =>
  slot === 'UTIL' || (SLOT_POSITIONS[slot] || [slot]).some((p) => positions.includes(p))

export function bestLineup(slots, players) {
  const full = 1 << slots.length
  let best = new Array(full).fill(-Infinity)
  best[0] = 0
  const steps = []
  players.forEach((p) => {
    const next = p.required ? new Array(full).fill(-Infinity) : best.slice()
    const from = new Array(full).fill(-1)
    for (let mask = 0; mask < full; mask++) {
      if (best[mask] === -Infinity) continue
      slots.forEach((slot, j) => {
        const bit = 1 << j
        if (mask & bit || !fitsSlot(slot, p.positions)) return
        const v = best[mask] + p.value
        if (v > next[mask | bit]) {
          next[mask | bit] = v
          from[mask | bit] = mask
        }
      })
    }
    steps.push(from)
    best = next
  })
  const top = Math.max(...best)
  if (top === -Infinity) return bestLineup(slots, players.map((p) => ({ ...p, required: false })))
  let mask = best.indexOf(top)
  const picked = new Set()
  for (let i = players.length - 1; i >= 0; i--) {
    const prev = steps[i][mask]
    if (prev >= 0) {
      picked.add(i)
      mask = prev
    }
  }
  return picked
}

export function buildTeam(t, { week, slates, base, weights, lockIn, histories, live, marks }) {
  const slateInjury = new Map(Object.values(slates).flatMap((s) => s.rows).filter((r) => r.injury_status).map((r) => [r.player_id, r.injury_status]))
  const row = (pid, slot) => {
    const h = histories[pid]
    const w = playerWeek({ pid, week, history: h, slates, base, weights, counted: t.points[pid], lockIn, starter: slot !== 'BN' && slot !== 'IR', live, marks })
    const injury = h?.injury
      || slateInjury.get(pid)
      || (w.cells.some((c) => c?.out) ? 'Out' : null)
    return { pid, slot, name: h?.name || `Player ${pid}`, team: h?.team, pos: h?.pos, positions: h ? positionsOf(h) : [], injury, injuryNote: h?.injury_note, ...w }
  }
  const starters = t.slots.map((slot, i) => {
    const pid = t.starters[i]
    return pid && pid !== '0' ? row(pid, slot) : { slot, empty: true }
  })
  const pad = (rows, n, slot) => [...rows, ...Array.from({ length: Math.max(0, n - rows.length) }, () => ({ slot, empty: true }))]
  const benchRows = t.players.filter((p) => !t.starters.includes(p) && !t.reserve.includes(p)).map((p) => row(p, 'BN'))
  const bench = pad(benchRows, t.benchSlots, 'BN')
  const ir = pad(t.reserve.map((p) => row(p, 'IR')), t.irSlots, 'IR')
  const playing = starters.filter((r) => !r.empty)
  const total = lockIn ? lockInTotal(t.slots, [...playing, ...benchRows]) : dailyTotal(t, starters, [...playing, ...benchRows], week)
  return {
    name: t.name,
    groups: [
      { key: 'start', label: 'Starters', rows: starters },
      { key: 'bench', label: 'Bench', rows: bench },
      { key: 'ir', label: 'Injured reserve', rows: ir },
    ].filter((g) => g.rows.length),
    total,
    sofar: lockIn ? playing.reduce((sum, r) => sum + (r.locked ? r.value : 0), 0) : t.score,
  }
}

function lockInTotal(slots, rows) {
  const players = rows.map((r) => ({ value: r.value, positions: r.positions, required: r.locked }))
  const picked = bestLineup(slots, players)
  rows.forEach((r, i) => {
    if (!picked.has(i) || r.locked) return
    for (const c of r.cells) if (c?.proj != null && !(r.slot === 'BN' && c.live)) c.counts = true
  })
  return rows.reduce((a, r, i) => picked.has(i) ? { value: a.value + r.value, variance: a.variance + r.variance } : a, { value: 0, variance: 0 })
}

function dailyTotal(t, starters, rows, week) {
  let value = t.score
  let variance = 0
  const started = (c) => c && (c.actual != null || c.dnp || c.live)
  const days = week.dates.map((_, d) => {
    let day = 0
    const open = starters.filter((r) => r.empty || !started(r.cells[d])).map((r) => r.slot)
    for (const r of starters) {
      const c = r.cells?.[d]
      if (!started(c)) continue
      c.counts = true
      day += c.actual ?? 0
      if (c.live && c.proj != null) {
        const left = Math.max(0, c.proj - c.now)
        day += c.now + left
        value += left
        variance += c.sd * c.sd
      }
    }
    const ready = rows.filter((r) => {
      const c = r.cells[d]
      return c && c.proj != null && !c.live && !c.out
    })
    const picked = bestLineup(open, ready.map((r) => ({ value: r.cells[d].proj, positions: r.positions })))
    ready.forEach((r, i) => {
      if (!picked.has(i)) return
      const c = r.cells[d]
      c.counts = true
      day += c.proj
      value += c.proj
      variance += c.sd ** 2
    })
    return day
  })
  return { value, variance, days }
}
