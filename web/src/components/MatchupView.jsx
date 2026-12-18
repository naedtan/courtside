import { useState } from 'react'
import PosTag from './PosTag'
import Headshot from './Headshot'
import { Notice } from './States'
import { useMatchup } from '../lib/useMatchup'
import { INJURY, one, tipTime, usToday } from '../lib/format'

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

const tipTitle = (iso) => `Tip-off ${new Date(iso).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`

export default function MatchupView({ meta, weeks, league, base, weights, onPickLeague }) {
  const [weekIdx, setWeekIdx] = useState(0)
  const week = weeks?.[weekIdx]
  const [modeOverride, setMode] = useState(null)
  const m = useMatchup({ meta, week, league, base, weights, lockIn: modeOverride })

  if (m.status === 'no-league') {
    return (
      <Notice title="Pick your Sleeper league to see your matchup">
        <button onClick={onPickLeague} className="font-semibold text-lane underline underline-offset-4">Pick your league</button>
        {' '}with your Sleeper username. Your team and this week&apos;s opponent load from Sleeper.
      </Notice>
    )
  }
  if (m.status === 'no-week') return <Notice title="No schedule yet">The next projection run will add this week&apos;s games.</Notice>
  if (m.status === 'error') return <Notice title={m.title}>{m.error.message}</Notice>
  if (m.status === 'loading') return <p className="py-10 text-muted">Loading your matchup…</p>

  const { lockIn, me, opp, chance } = m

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

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <TeamPanel team={me} week={week} lockIn={lockIn} side="me" />
        {opp ? <TeamPanel team={opp} week={week} lockIn={lockIn} side="opp" /> : <p className="text-muted">No opponent this week.</p>}
      </div>
      <p className="mt-6 max-w-[68ch] text-sm text-muted">
        {lockIn
          ? 'A locked player is worth their locked game. Anyone else is worth what you can expect from their games left, or from their latest game if it can still be locked. Projected totals fill the open slots with the best players on the roster, bench included.'
          : 'Each player is worth their finished games plus the projections for games left. Projected totals add the points Sleeper has counted to the best lineup each day from the whole roster, bench included. Points by day adds up the games that count each day.'}{' '}
        Faded games are ones that won't count toward the total. Injured reserve doesn't count. Days past the projection window use the season average (shown in italics). The small purple number is Sleeper's projection. Tip-off times are in your time zone, under US game days. Scores and locks update from Sleeper every two minutes while one of these players is in a game, and after each game ends.
      </p>
    </section>
  )
}

export function WinBar({ me, opp, chance, className = 'mt-8' }) {
  const pct = Math.round(chance * 100)
  return (
    <div className={className}>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{me.name}</p>
          <p className="font-display text-5xl font-extrabold leading-none">{one(me.total.value)}</p>
        </div>
        <p className="pb-1 text-center font-display text-xl font-bold">
          <span className={pct >= 50 ? 'text-lane' : 'text-ink'}>{pct}%</span>
          <span className="block font-sans text-xs font-normal text-muted">chance to win</span>
        </p>
        <div className="text-right">
          <p className="text-sm text-muted">{opp.name}</p>
          <p className="font-display text-5xl font-extrabold leading-none">{one(opp.total.value)}</p>
        </div>
      </div>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-rule" role="img" aria-label={`${pct}% chance to win`}>
        <div className="bg-lane transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

const GROUPS = {
  start: { row: '', slot: 'text-ink' },
  bench: { row: 'text-muted', slot: 'text-muted' },
  ir: { row: 'text-muted', slot: 'text-muted' },
}

function DayHeads({ week, today }) {
  return week.dates.map((d, i) => {
    const isToday = d === today
    return (
      <th key={d} className={`relative py-1.5 text-center font-normal ${dayShade(d, today)}`} title={d}>
        {isToday && <span className="absolute inset-x-0 top-0 h-[3px] bg-leather" />}
        <span className={`block font-semibold leading-tight ${isToday ? 'text-leather' : d < today ? 'text-muted' : 'text-ink'}`}>{isToday ? 'Today' : DAY[i]}</span>
        <span className={`block leading-tight ${isToday ? 'text-leather' : 'text-muted'}`}>{Number(d.slice(8))}</span>
      </th>
    )
  })
}

function PlayerCell({ r, align = 'left', pad = '' }) {
  if (r.empty) return <td className={`py-1.5 text-xs italic text-muted ${pad} ${align === 'right' ? 'pl-2 text-right' : 'pr-2'}`}>Empty</td>
  return (
    <td className={`${pad} ${align === 'right' ? 'pl-2' : 'pr-2'}`}>
      <span className={`flex items-center gap-2 py-1 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
        <Headshot id={r.pid} name={r.name} className="h-7 w-7 shrink-0" />
        <span className="min-w-0">
          <span className={`block max-w-[150px] truncate font-semibold ${r.slot === 'BN' || r.slot === 'IR' ? '' : 'text-ink'}`}>{r.name}</span>
          <span className="block text-xs text-muted">
            {r.team}
            {r.injury && (
              <span className="ml-1 font-semibold text-leather" title={r.injuryNote || undefined}>
                {INJURY[r.injury] || r.injury}{r.injuryNote && <span className="font-normal"> ({r.injuryNote})</span>}
              </span>
            )}
          </span>
        </span>
      </span>
    </td>
  )
}

function SlotCell({ r, group, lockIn }) {
  const starter = group === 'start'
  return (
    <td className={`py-1.5 pl-4 text-xs font-semibold ${GROUPS[group].slot}`}>
      {starter ? <PosTag pos={r.slot} /> : r.slot}
      {!r.empty && (
        <span className={`mt-1 block text-sm font-semibold ${starter ? 'text-ink' : ''}`} title="Points this player should count for in your matchup this week">
          {one(Math.round(r.value * 10) / 10)}
        </span>
      )}
      {lockIn && r.locked && <span className="block text-[11px] text-lane">Locked</span>}
    </td>
  )
}

function DayCells({ r, week, today }) {
  if (r.empty) return week.dates.map((d) => <td key={d} className={dayShade(d, today)} />)
  return r.cells.map((c, i) => <Cell key={week.dates[i]} c={c} shade={dayShade(week.dates[i], today)} />)
}

function TeamPanel({ team, week, lockIn, side }) {
  const today = usToday()
  return (
    <section aria-label={team.name} className="min-w-0 overflow-hidden rounded-lg border border-rule bg-paper">
      <header className={`flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-2 px-4 py-3 ${side === 'me' ? 'border-lane' : 'border-ink'}`}>
        <h2 className="font-display text-2xl font-bold">{team.name}</h2>
        <p className="flex gap-5 text-sm text-muted">
          <span>{lockIn ? 'Locked' : 'Scored'} <span className="font-display text-lg font-bold text-ink tabular">{pts(team.sofar)}</span></span>
          <span>Projected <span className={`font-display text-lg font-bold tabular ${side === 'me' ? 'text-lane' : 'text-ink'}`}>{pts(team.total.value)}</span></span>
        </p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] table-fixed text-sm tabular">
          <colgroup>
            <col className="w-16" /><col className="w-[170px]" />
            {Array.from({ length: 7 }, (_, i) => <col key={i} />)}
          </colgroup>
          <thead>
            <tr className="border-b border-rule text-[11px] text-muted">
              <th className="py-1.5 pl-4 text-left font-normal" title="Expected points sit under each slot">Slot</th>
              <th className="text-left font-normal">Player</th>
              <DayHeads week={week} today={today} />
            </tr>
          </thead>
          {team.groups.map((g) => (
            <tbody key={g.key} className={g.key === 'start' ? '' : 'border-t-2 border-dashed border-rule'}>
              {g.rows.map((r, i) => (
                <tr key={r.pid || `${g.key}${i}`} className={`border-b border-rule last:border-0 ${GROUPS[g.key].row}`}>
                  <SlotCell r={r} group={g.key} lockIn={lockIn} />
                  <PlayerCell r={r} />
                  <DayCells r={r} week={week} today={today} />
                </tr>
              ))}
            </tbody>
          ))}
          {team.total.days && <DayTotals days={team.total.days} week={week} today={today} />}
        </table>
      </div>
    </section>
  )
}

const pts = (x) => one(Math.round(x * 10) / 10)

const dayShade = (date, today) => (date < today ? 'bg-chalk' : date === today ? 'bg-leather-soft/40' : '')

function cellState(c) {
  if (c.locked) return 'locked'
  if (c.dnp) return 'unused'
  if (c.out) return 'miss'
  if (c.live) return 'live'
  if (c.actual != null) return c.counts ? 'scored' : 'unused'
  return c.counts ? 'ahead' : 'spare'
}

const TONE = {
  locked: 'rounded-md bg-lane text-paper',
  scored: 'text-ink',
  unused: 'text-muted/45',
  miss: 'text-leather',
  live: 'text-leather',
  ahead: 'text-lane',
  spare: 'text-lane/35',
}

function cellValue(c) {
  if (c.actual != null) return pts(c.actual)
  if (c.dnp) return 'DNP'
  if (c.out) return 'OUT'
  if (c.live) return pts(c.now)
  return pts(c.proj)
}

function Cell({ c, shade }) {
  if (!c) return <td className={`text-center text-rule ${shade}`}>–</td>
  const state = cellState(c)
  const upcoming = state === 'ahead' || state === 'spare'
  return (
    <td className={`px-1.5 py-1.5 text-center ${shade}`}>
      <span className={`mx-auto block max-w-[72px] py-1 font-display ${TONE[state]} ${c.rough ? 'italic' : ''}`}>
        <span className="block text-xs font-semibold leading-tight opacity-80">{c.opp}</span>
        <span className="block text-lg font-bold leading-tight tabular">{cellValue(c)}</span>
        {state === 'live' && <span className="block font-sans text-[11px] font-semibold leading-none">Live</span>}
        {upcoming && c.time && <span className="block font-sans text-[11px] leading-tight text-muted" title={tipTitle(c.time)}>{tipTime(c.time)}</span>}
        {upcoming && c.sleeper != null && <span className={`block text-[11px] font-semibold leading-none text-sleeper ${state === 'spare' ? 'opacity-40' : ''}`} title="Sleeper's projection">{one(c.sleeper)}</span>}
      </span>
    </td>
  )
}

function DayTotals({ days, week, today }) {
  return (
    <tfoot>
      <tr className="border-t-2 border-ink">
        <td colSpan={2} className="py-2 pl-4 text-xs text-muted">Points by day</td>
        {days.map((v, i) => {
          const d = week.dates[i]
          return (
            <td key={d} className={`py-2 text-center font-display text-lg font-bold tabular ${dayShade(d, today)} ${d < today ? 'text-ink' : 'text-lane'}`}>
              {v ? pts(v) : '–'}
            </td>
          )
        })}
      </tr>
    </tfoot>
  )
}
