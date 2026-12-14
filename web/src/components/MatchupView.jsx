import { useState } from 'react'
import Headshot from './Headshot'
import { Notice } from './States'
import { usePlayers } from '../lib/api'
import { playerWeek, useSleeperMatchup, useSlates, winChance } from '../lib/matchup'
import { INJURY, one } from '../lib/format'

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export default function MatchupView({ meta, weeks, league, base, weights, onSignIn }) {
  const [weekIdx, setWeekIdx] = useState(0)
  const week = weeks?.[weekIdx]
  const [modeOverride, setMode] = useState(null)
  const sleeper = useSleeperMatchup(league?.id, league?.userId, week?.week)
  const players = usePlayers(meta.generated_at)
  const projected = new Set(meta.days.filter((d) => d.projected).map((d) => d.date))
  const slateQueries = useSlates((week?.dates || []).filter((d) => projected.has(d)), meta.generated_at)
  const slates = Object.fromEntries(slateQueries.filter((q) => q.data).map((q) => [q.data.date, q.data]))
  const slatesReady = slateQueries.every((q) => !q.isLoading)

  if (!league?.userId) {
    return (
      <Notice title="Sign in with your Sleeper username to see your matchup">
        <button onClick={onSignIn} className="font-semibold text-lane underline underline-offset-4">Sign in</button>
        {' '}and pick your league. Your team and this week&apos;s opponent load from Sleeper.
      </Notice>
    )
  }
  if (!weeks?.length) return <Notice title="No schedule yet">The next projection run will add this week&apos;s games.</Notice>
  if (sleeper.isError) return <Notice title="Your matchup didn't load">{sleeper.error.message}</Notice>
  if (!sleeper.data || !players.data || !slatesReady) return <p className="py-10 text-muted">Loading your matchup…</p>

  const lockIn = modeOverride ?? sleeper.data.lockIn
  const ctx = { week, slates, base, weights, lockIn, histories: players.data }
  const me = buildTeam(sleeper.data.me, ctx)
  const opp = sleeper.data.opp && buildTeam(sleeper.data.opp, ctx)
  const chance = opp ? winChance(me.total, opp.total) : null

  return (
    <section aria-label="Matchup">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="radiogroup" aria-label="Week" className="flex gap-1">
          {weeks.map((w, i) => (
            <button key={w.week} role="radio" aria-checked={i === weekIdx} onClick={() => setWeekIdx(i)}
              className={`rounded px-2.5 py-1 text-sm ${i === weekIdx ? 'bg-ink font-semibold text-chalk' : 'bg-paper text-muted hover:text-ink'}`}>
              {i === 0 ? 'This week' : 'Next week'}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={lockIn} onChange={(e) => setMode(e.target.checked)} className="accent-lane" />
          Lock-In league (one game per player counts)
        </label>
      </div>

      {opp && <WinBar me={me} opp={opp} chance={chance} />}

      <div className="mt-8 grid gap-12 min-[1800px]:grid-cols-2">
        <TeamTable team={me} week={week} lockIn={lockIn} />
        {opp ? <TeamTable team={opp} week={week} lockIn={lockIn} /> : <p className="text-muted">Bye week.</p>}
      </div>
      <p className="mt-6 max-w-3xl text-sm text-muted">
        {lockIn
          ? 'Each player is worth what you can expect if you lock a finished game only when it beats what is still to come. Lock or pass shows that call for the latest game.'
          : 'Each player is worth their finished games plus the projections for games left.'}{' '}
        Days past the projection window use the season average (shown in italics). Totals count your current starters.
      </p>
    </section>
  )
}

function buildTeam(t, { week, slates, base, weights, lockIn, histories }) {
  const row = (pid, slot) => {
    const h = histories[pid]
    const w = playerWeek({ pid, week, history: h, slates, base, weights, counted: t.points[pid], lockIn })
    const injury = Object.values(slates).flatMap((s) => s.rows).find((r) => r.player_id === pid)?.injury_status
      || (w.cells.some((c) => c?.out) ? 'Out' : null)
    return { pid, slot, name: h?.name || `Player ${pid}`, team: h?.team, injury, ...w }
  }
  const starters = t.starters.map((pid, i) => (pid && pid !== '0' ? row(pid, t.slots[i] || 'UTIL') : null)).filter(Boolean)
  const bench = t.players.filter((p) => !t.starters.includes(p) && !t.reserve.includes(p)).map((p) => row(p, 'BN'))
  const ir = t.reserve.map((p) => row(p, 'IR'))
  const total = starters.reduce((a, r) => ({ value: a.value + r.value, variance: a.variance + r.variance }), { value: 0, variance: 0 })
  return { name: t.name, rows: [...starters, ...bench, ...ir], total, sofar: starters.reduce((s, r) => s + (r.sofar || 0), 0) }
}

function WinBar({ me, opp, chance }) {
  const pct = Math.round(chance * 100)
  return (
    <div className="mt-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{me.name}</p>
          <p className="font-display text-5xl font-extrabold leading-none">{one(me.total.value)}</p>
        </div>
        <p className="pb-1 text-center font-display text-xl font-bold">
          <span className={pct >= 50 ? 'text-lane' : 'text-leather'}>{pct}%</span>
          <span className="block font-sans text-xs font-normal text-muted">chance to win</span>
        </p>
        <div className="text-right">
          <p className="text-sm text-muted">{opp.name}</p>
          <p className="font-display text-5xl font-extrabold leading-none">{one(opp.total.value)}</p>
        </div>
      </div>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-leather/70" role="img" aria-label={`${pct}% chance to win`}>
        <div className="bg-lane transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function TeamTable({ team, week, lockIn }) {
  return (
    <div className="min-w-0">
      <h2 className="font-display text-2xl font-bold">{team.name}</h2>
      <p className="text-sm text-muted">Projected {one(team.total.value)}, {one(team.sofar)} scored so far</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm tabular">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="py-2 pr-2 font-semibold">Slot</th>
              <th className="pr-2 font-semibold">Player</th>
              <th className="pr-3 text-right font-semibold">Week</th>
              {week.dates.map((d, i) => (
                <th key={d} className="w-14 text-center font-semibold" title={d}>{DAY[i]}<span className="block text-[10px] font-normal text-muted">{Number(d.slice(8))}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {team.rows.map((r) => (
              <tr key={r.pid} className={`border-b border-rule ${r.slot === 'BN' || r.slot === 'IR' ? 'text-muted' : ''}`}>
                <td className="py-1.5 pr-2 text-xs font-semibold">{r.slot}</td>
                <td className="pr-2">
                  <span className="flex items-center gap-2">
                    <Headshot id={r.pid} name={r.name} className="h-7 w-7" />
                    <span className="min-w-0">
                      <span className="block max-w-[140px] truncate font-semibold text-ink">{r.name}</span>
                      <span className="block text-xs text-muted">
                        {r.team}
                        {r.injury && <span className="ml-1 font-semibold text-leather">{INJURY[r.injury] || r.injury}</span>}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="pr-3 text-right">
                  <span className="font-display text-lg font-bold text-ink">{one(Math.round(r.value * 10) / 10)}</span>
                  {lockIn && r.advice && r.slot !== 'BN' && r.slot !== 'IR' && (
                    <span className={`block text-[11px] font-semibold ${r.advice === 'Lock' ? 'text-leather' : 'text-muted'}`}>{r.advice}</span>
                  )}
                  {lockIn && r.locked && <span className="block text-[11px] font-semibold text-lane">Locked</span>}
                </td>
                {r.cells.map((c, i) => <Cell key={i} c={c} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Cell({ c }) {
  if (!c) return <td className="text-center text-rule">–</td>
  const ring = c.locked ? 'bg-lane text-paper' : c.suggest ? 'ring-2 ring-inset ring-leather' : ''
  return (
    <td className="px-0.5 py-1 text-center">
      <span className={`block rounded px-1 py-0.5 ${ring}`}>
        <span className="block text-[10px] font-semibold">{c.opp}</span>
        {c.actual != null ? <span className="block font-semibold">{one(c.actual)}</span>
          : c.dnp ? <span className="block text-[11px] text-leather">DNP</span>
            : c.out ? <span className="block text-[11px] font-semibold text-leather">OUT</span>
              : <span className={`block text-muted ${c.rough ? 'italic' : ''}`}>{one(Math.round(c.proj * 10) / 10)}</span>}
      </span>
    </td>
  )
}
