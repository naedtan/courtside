import { useState } from 'react'
import Headshot from './Headshot'
import { Notice } from './States'
import { usePlayers } from '../lib/api'
import { playerWeek, useSleeperMatchup, useSlates, winChance } from '../lib/matchup'
import { INJURY, one } from '../lib/format'

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

// Tip-off in the viewer's own time zone. Columns are US game days, so where you are a game may
// tip off the next morning; the hover title has the full day.
const tip = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  .replace(/\s?([AP])M/i, (_, x) => x.toLowerCase())
const tipTitle = (iso) => `Tip-off ${new Date(iso).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`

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

      {opp ? (
        <>
          <div className="mt-8 hidden xl:block"><SideBySide me={me} opp={opp} week={week} lockIn={lockIn} /></div>
          <div className="mt-8 grid gap-12 xl:hidden">
            <TeamTable team={me} week={week} lockIn={lockIn} />
            <TeamTable team={opp} week={week} lockIn={lockIn} />
          </div>
        </>
      ) : (
        <div className="mt-8"><TeamTable team={me} week={week} lockIn={lockIn} /><p className="mt-4 text-muted">No opponent this week.</p></div>
      )}
      <p className="mt-6 max-w-3xl text-sm text-muted">
        {lockIn
          ? 'Each player is worth what you can expect if you lock a finished game only when it beats what is still to come. Lock or pass shows that call for the latest game.'
          : 'Each player is worth their finished games plus the projections for games left.'}{' '}
        Days past the projection window use the season average (shown in italics). The small purple number is Sleeper's projection. Tip-off times are in your time zone, under US game days. Totals count your current starters only; the bench and injured reserve don't add to them.
      </p>
    </section>
  )
}

function buildTeam(t, { week, slates, base, weights, lockIn, histories }) {
  const row = (pid, slot) => {
    const h = histories[pid]
    const w = playerWeek({ pid, week, history: h, slates, base, weights, counted: t.points[pid], lockIn })
    // Sleeper's current status first, then today's slate, then "Out" if a projected game has them out.
    const injury = h?.injury
      || Object.values(slates).flatMap((s) => s.rows).find((r) => r.player_id === pid)?.injury_status
      || (w.cells.some((c) => c?.out) ? 'Out' : null)
    return { pid, slot, name: h?.name || `Player ${pid}`, team: h?.team, injury, injuryNote: h?.injury_note, ...w }
  }
  // One row per slot in the league's settings, so empty slots show and both sides line up.
  const starters = t.slots.map((slot, i) => {
    const pid = t.starters[i]
    return pid && pid !== '0' ? row(pid, slot) : { slot, empty: true }
  })
  const pad = (rows, n, slot) => [...rows, ...Array.from({ length: Math.max(0, n - rows.length) }, () => ({ slot, empty: true }))]
  const bench = pad(t.players.filter((p) => !t.starters.includes(p) && !t.reserve.includes(p)).map((p) => row(p, 'BN')), t.benchSlots, 'BN')
  const ir = pad(t.reserve.map((p) => row(p, 'IR')), t.irSlots, 'IR')
  const live = starters.filter((r) => !r.empty)
  const total = live.reduce((a, r) => ({ value: a.value + r.value, variance: a.variance + r.variance }), { value: 0, variance: 0 })
  return {
    name: t.name,
    groups: [
      { key: 'start', label: 'Starters', rows: starters },
      { key: 'bench', label: 'Bench', rows: bench },
      { key: 'ir', label: 'Injured reserve', rows: ir },
    ].filter((g) => g.rows.length),
    total,
    sofar: live.reduce((sum, r) => sum + (r.sofar || 0), 0),
  }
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

const GROUP = {
  start: { row: 'bg-paper', label: 'text-ink' },
  bench: { row: 'text-muted', label: 'text-muted' },
  ir: { row: 'bg-leather-soft/50 text-muted', label: 'text-leather' },
}

function GroupHeader({ group, span, note }) {
  return (
    <tr>
      <th colSpan={span} scope="colgroup"
        className={`pb-1 pt-5 text-left font-display text-base font-bold ${GROUP[group.key].label} ${group.key !== 'start' ? 'border-t-2 border-dashed border-rule' : ''}`}>
        {group.label}
        {note && <span className="ml-2 font-sans text-xs font-normal text-muted">{note}</span>}
      </th>
    </tr>
  )
}

const benchNote = (key) => (key === 'start' ? null : key === 'bench' ? "Doesn't count toward your total" : "Can't play while here")

function DayHeads({ week }) {
  return week.dates.map((d, i) => (
    <th key={d} className="w-11 text-center font-semibold" title={d}>
      {DAY[i]}<span className="block text-[10px] font-normal text-muted">{Number(d.slice(8))}</span>
    </th>
  ))
}

function PlayerCell({ r, align = 'left' }) {
  if (r.empty) return <td className={`py-1.5 text-xs italic text-muted ${align === 'right' ? 'pl-2 text-right' : 'pr-2'}`}>Empty</td>
  return (
    <td className={align === 'right' ? 'pl-2' : 'pr-2'}>
      <span className={`flex items-center gap-2 py-1 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
        <Headshot id={r.pid} name={r.name} className="h-7 w-7 shrink-0" />
        <span className="min-w-0">
          <span className={`block max-w-[130px] truncate font-semibold ${r.slot === 'BN' || r.slot === 'IR' ? '' : 'text-ink'}`}>{r.name}</span>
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

function WeekCell({ r, lockIn, align = 'right' }) {
  if (r.empty) return <td />
  const starter = r.slot !== 'BN' && r.slot !== 'IR'
  return (
    <td className={align === 'right' ? 'pr-3 text-right' : 'pl-3 text-left'}>
      <span className={`font-display text-lg font-bold ${starter ? 'text-ink' : ''}`}>{one(Math.round(r.value * 10) / 10)}</span>
      {lockIn && r.advice && starter && (
        <span className={`block text-[11px] font-semibold ${r.advice === 'Lock' ? 'text-leather' : 'text-muted'}`}>{r.advice}</span>
      )}
      {lockIn && r.locked && <span className="block text-[11px] font-semibold text-lane">Locked</span>}
    </td>
  )
}

function DayCells({ r }) {
  if (r.empty) return Array.from({ length: 7 }, (_, i) => <td key={i} />)
  const quiet = r.slot === 'BN' || r.slot === 'IR'
  return r.cells.map((c, i) => <Cell key={i} c={c} quiet={quiet} />)
}

function SideBySide({ me, opp, week, lockIn }) {
  const span = 19
  return (
    <table className="w-full text-sm tabular">
      <caption className="sr-only">{me.name} against {opp.name}, by roster slot</caption>
      <thead>
        <tr className="text-left">
          <th colSpan={9} className="pb-2 font-display text-2xl font-bold">
            {me.name}<span className="block font-sans text-sm font-normal text-muted">Projected {one(me.total.value)}, {one(me.sofar)} scored so far</span>
          </th>
          <th />
          <th colSpan={9} className="pb-2 text-right font-display text-2xl font-bold">
            {opp.name}<span className="block font-sans text-sm font-normal text-muted">Projected {one(opp.total.value)}, {one(opp.sofar)} scored so far</span>
          </th>
        </tr>
        <tr className="border-b-2 border-ink">
          <th className="py-2 text-left font-semibold">Player</th>
          <th className="pr-3 text-right font-semibold">Week</th>
          <DayHeads week={week} />
          <th className="w-14 bg-ink/5 text-center font-semibold">Slot</th>
          <DayHeads week={week} />
          <th className="pl-3 text-left font-semibold">Week</th>
          <th className="text-right font-semibold">Player</th>
        </tr>
      </thead>
      {me.groups.map((g) => {
        const og = opp.groups.find((x) => x.key === g.key)?.rows || []
        const n = Math.max(g.rows.length, og.length)
        return (
          <tbody key={g.key}>
            {g.key !== 'start' && <GroupHeader group={g} span={span} note={benchNote(g.key)} />}
            {Array.from({ length: n }, (_, i) => {
              const a = g.rows[i] || { slot: g.rows[0]?.slot, empty: true }
              const b = og[i] || { slot: a.slot, empty: true }
              return (
                <tr key={i} className={`border-b border-rule ${GROUP[g.key].row}`}>
                  <PlayerCell r={a} />
                  <WeekCell r={a} lockIn={lockIn} />
                  <DayCells r={a} />
                  <td className={`bg-ink/5 text-center text-xs font-bold ${g.key === 'start' ? 'text-ink' : GROUP[g.key].label}`}>{a.slot}</td>
                  <DayCells r={b} />
                  <WeekCell r={b} lockIn={lockIn} align="left" />
                  <PlayerCell r={b} align="right" />
                </tr>
              )
            })}
          </tbody>
        )
      })}
    </table>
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
              <DayHeads week={week} />
            </tr>
          </thead>
          {team.groups.map((g) => (
            <tbody key={g.key}>
              {g.key !== 'start' && <GroupHeader group={g} span={10} note={benchNote(g.key)} />}
              {g.rows.map((r, i) => (
                <tr key={r.pid || `${g.key}${i}`} className={`border-b border-rule ${GROUP[g.key].row}`}>
                  <td className={`py-1.5 pr-2 text-xs font-bold ${GROUP[g.key].label}`}>{r.slot}</td>
                  <PlayerCell r={r} />
                  <WeekCell r={r} lockIn={lockIn} />
                  <DayCells r={r} />
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  )
}

function Cell({ c, quiet = false }) {
  if (!c) return <td className="text-center text-rule">–</td>
  // Bench and IR games don't count, so their locks are drawn softer than a starter's.
  const ring = c.locked ? (quiet ? 'bg-lane-soft text-lane' : 'bg-lane text-paper') : c.suggest ? 'ring-2 ring-inset ring-leather' : ''
  return (
    <td className="px-0.5 py-1 text-center">
      <span className={`block rounded px-1 py-0.5 ${ring}`}>
        <span className="block text-[10px] font-semibold">{c.opp}</span>
        {c.time && <span className="block text-[9px] leading-tight text-muted" title={tipTitle(c.time)}>{tip(c.time)}</span>}
        {c.actual != null ? <span className="block font-semibold">{one(c.actual)}</span>
          : c.dnp ? <span className="block text-[11px] text-leather">DNP</span>
            : c.out ? <span className="block text-[11px] font-semibold text-leather">OUT</span>
              : (
                <>
                  <span className={`block text-muted ${c.rough ? 'italic' : ''}`}>{one(Math.round(c.proj * 10) / 10)}</span>
                  {c.sleeper != null && <span className="block text-[10px] font-semibold leading-none text-sleeper" title="Sleeper's projection">{one(c.sleeper)}</span>}
                </>
              )}
      </span>
    </td>
  )
}
