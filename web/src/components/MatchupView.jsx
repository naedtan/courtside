import { useState } from 'react'
import Headshot from './Headshot'
import { Notice } from './States'
import { usePlayers, useSlates } from '../lib/api'
import { buildTeam, winChance } from '../lib/matchup'
import { useSleeperMatchup } from '../lib/sleeper'
import { INJURY, one } from '../lib/format'

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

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

const SECTIONS = [
  { key: 'guards', label: 'Guards', group: 'start', slots: ['PG', 'SG', 'G'] },
  { key: 'forwards', label: 'Forwards', group: 'start', slots: ['SF', 'PF', 'F'] },
  { key: 'center', label: 'Center', group: 'start', slots: ['C'] },
  { key: 'flex', label: 'Utility', group: 'start', slots: null },
  { key: 'bench', label: 'Bench', group: 'bench', note: "Doesn't count toward your total" },
  { key: 'ir', label: 'Injured reserve', group: 'ir', note: "Can't play while here" },
]

const NAMED = SECTIONS.flatMap((s) => s.slots || [])

function sections(team) {
  const rows = Object.fromEntries(team.groups.map((g) => [g.key, g.rows]))
  return SECTIONS.map((s) => ({
    ...s,
    rows: s.group !== 'start' ? rows[s.group] || []
      : (rows.start || []).filter((r) => (s.slots ? s.slots.includes(r.slot) : !NAMED.includes(r.slot))),
  }))
}

const subtotal = (rows) => rows.reduce((sum, r) => sum + (r.empty ? 0 : r.value), 0)

const CARD = {
  start: 'border-rule bg-paper',
  bench: 'border-dashed border-rule bg-chalk',
  ir: 'border-leather/30 bg-leather-soft/40',
}

const LABEL = { start: 'text-ink', bench: 'text-muted', ir: 'text-leather' }

function CardHead({ section, left, right }) {
  const pts = (x) => one(Math.round(x * 10) / 10)
  const starter = section.group === 'start'
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 pb-1 pt-3">
      <h3 className={`font-display text-lg font-bold ${LABEL[section.group]}`}>
        {section.label}
        {starter && <span className="ml-3 tabular text-lane">{pts(left)}</span>}
        {section.note && <span className="ml-2 font-sans text-xs font-normal text-muted">{section.note}</span>}
      </h3>
      {starter && right != null && <p className="font-display text-lg font-bold tabular text-leather">{pts(right)}</p>}
    </div>
  )
}

function DayHeads({ week }) {
  return week.dates.map((d, i) => (
    <th key={d} className="py-1 text-center font-normal" title={d}>
      <span className="font-semibold text-ink">{DAY[i]}</span> {Number(d.slice(8))}
    </th>
  ))
}

function PlayerCell({ r, align = 'left', pad = '' }) {
  if (r.empty) return <td className={`py-1.5 text-xs italic text-muted ${pad} ${align === 'right' ? 'pl-2 text-right' : 'pr-2'}`}>Empty</td>
  return (
    <td className={`${pad} ${align === 'right' ? 'pl-2' : 'pr-2'}`}>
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

function SideCols() {
  return (
    <colgroup>
      <col className="w-[172px]" /><col className="w-14" />
      {Array.from({ length: 7 }, (_, i) => <col key={`a${i}`} className="w-11" />)}
      <col className="w-14" />
      {Array.from({ length: 7 }, (_, i) => <col key={`b${i}`} className="w-11" />)}
      <col className="w-14" /><col className="w-[172px]" />
    </colgroup>
  )
}

function SideBySide({ me, opp, week, lockIn }) {
  const mine = sections(me)
  const theirs = sections(opp)
  return (
    <div>
      <div className="flex items-end justify-between gap-6">
        <div>
          <h2 className="font-display text-2xl font-bold">{me.name}</h2>
          <p className="text-sm text-muted">Projected {one(me.total.value)}, {one(me.sofar)} scored so far</p>
        </div>
        <div className="text-right">
          <h2 className="font-display text-2xl font-bold">{opp.name}</h2>
          <p className="text-sm text-muted">Projected {one(opp.total.value)}, {one(opp.sofar)} scored so far</p>
        </div>
      </div>
      <div className="mt-4 grid gap-4">
        {mine.map((sec, si) => {
          const other = theirs[si].rows
          const n = Math.max(sec.rows.length, other.length)
          if (!n) return null
          return (
            <section key={sec.key} aria-label={sec.label} className={`overflow-hidden rounded-lg border ${CARD[sec.group]}`}>
              <CardHead section={sec} left={subtotal(sec.rows)} right={subtotal(other)} />
              <table className="w-full table-fixed text-sm tabular">
                <SideCols />
                <thead>
                  <tr className="border-b border-rule text-[11px] text-muted">
                    <th className="pl-4 text-left font-normal">Player</th>
                    <th className="pr-3 text-right font-normal">Week</th>
                    <DayHeads week={week} small />
                    <th className="bg-ink/5 text-center font-normal">Slot</th>
                    <DayHeads week={week} small />
                    <th className="pl-3 text-left font-normal">Week</th>
                    <th className="pr-4 text-right font-normal">Player</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: n }, (_, i) => {
                    const a = sec.rows[i] || { slot: sec.rows[0]?.slot || other[0]?.slot, empty: true }
                    const b = other[i] || { slot: a.slot, empty: true }
                    return (
                      <tr key={i} className={`border-b border-rule last:border-0 ${sec.group === 'start' ? '' : 'text-muted'}`}>
                        <PlayerCell r={a} pad="pl-4" />
                        <WeekCell r={a} lockIn={lockIn} />
                        <DayCells r={a} />
                        <td className={`bg-ink/5 text-center text-xs font-bold ${LABEL[sec.group]}`}>{a.slot}</td>
                        <DayCells r={b} />
                        <WeekCell r={b} lockIn={lockIn} align="left" />
                        <PlayerCell r={b} align="right" pad="pr-4" />
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function TeamTable({ team, week, lockIn }) {
  return (
    <div className="min-w-0">
      <h2 className="font-display text-2xl font-bold">{team.name}</h2>
      <p className="text-sm text-muted">Projected {one(team.total.value)}, {one(team.sofar)} scored so far</p>
      <div className="mt-3 grid gap-3">
        {sections(team).filter((sec) => sec.rows.length).map((sec) => (
          <section key={sec.key} aria-label={sec.label} className={`overflow-hidden rounded-lg border ${CARD[sec.group]}`}>
            <CardHead section={sec} left={subtotal(sec.rows)} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed text-sm tabular">
                <colgroup>
                  <col className="w-14" /><col className="w-[172px]" /><col className="w-14" />
                  {Array.from({ length: 7 }, (_, i) => <col key={i} />)}
                </colgroup>
                <thead>
                  <tr className="border-b border-rule text-left text-[11px] text-muted">
                    <th className="pl-4 pr-2 font-normal">Slot</th>
                    <th className="pr-2 font-normal">Player</th>
                    <th className="pr-3 text-right font-normal">Week</th>
                    <DayHeads week={week} small />
                  </tr>
                </thead>
                <tbody>
                  {sec.rows.map((r, i) => (
                    <tr key={r.pid || `${sec.key}${i}`} className={`border-b border-rule last:border-0 ${sec.group === 'start' ? '' : 'text-muted'}`}>
                      <td className={`py-1.5 pl-4 pr-2 text-xs font-bold ${LABEL[sec.group]}`}>{r.slot}</td>
                      <PlayerCell r={r} />
                      <WeekCell r={r} lockIn={lockIn} />
                      <DayCells r={r} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function Cell({ c, quiet = false }) {
  if (!c) return <td className="text-center text-rule">–</td>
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
