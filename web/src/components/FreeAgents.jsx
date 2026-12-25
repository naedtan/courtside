import { memo, useState } from 'react'
import Chips from './Chips'
import Headshot from './Headshot'
import SortHeader from './SortHeader'
import WeekToggle from './WeekToggle'
import { Notice } from './States'
import { PosTags } from './PosTag'
import { useFreeAgents } from '../lib/useFreeAgents'
import { INJURY, POSITIONS, one, playsPosition, searchable } from '../lib/format'

const pts = (x) => one(Math.round(x * 10) / 10)
const percent = (x) => Math.round(x * 100)
const weekday = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })

export default memo(function FreeAgents({ meta, weeks, league, base, onPickLeague, onPlayer }) {
  const [weekIdx, setWeekIdx] = useState(0)
  const fa = useFreeAgents({ meta, week: weeks?.[weekIdx], league, base })

  if (fa.status === 'no-league') {
    return (
      <Notice title="Pick your Sleeper league to see who's available">
        <button onClick={onPickLeague} className="font-semibold text-lane underline underline-offset-4">Pick your league</button>
        {' '}with your Sleeper username. Players already on a team in your league are left out.
      </Notice>
    )
  }
  if (fa.status === 'no-week') return <Notice title="No schedule yet">The next projection run will add this week&apos;s games.</Notice>

  return (
    <section aria-label="Free agents">
      <WeekToggle weeks={weeks} index={weekIdx} onChange={setWeekIdx} />
      {fa.status === 'error' ? <div className="mt-6"><Notice title={fa.title}>{fa.error.message}</Notice></div>
        : fa.status === 'loading' ? <p className="py-10 text-muted">Loading free agents…</p>
          : <FreeAgentTable fa={fa} thisWeek={weekIdx === 0} onPlayer={onPlayer} />}
    </section>
  )
})

function helpfulText(n) {
  if (!n) return 'No free agent would raise your projected total; the players you have project higher.'
  return n === 1 ? 'One free agent would raise your projected total.' : `${n} free agents would raise your projected total.`
}

function FreeAgentTable({ fa, thisWeek, onPlayer }) {
  const [query, setQuery] = useState('')
  const [pos, setPos] = useState(null)
  const [sort, setSort] = useState({ key: 'value', dir: -1 })
  const q = searchable(query.trim())
  const shown = fa.rows
    .filter((r) => !pos || playsPosition(r, pos))
    .filter((r) => !q || searchable(`${r.name} ${r.team}`).includes(q))
    .sort((a, b) => sort.dir * (a[sort.key] - b[sort.key]) || b.value - a.value)
  const sortBy = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }))
  const now = fa.opp && percent(fa.chance)
  const when = thisWeek ? 'this week' : 'next week'
  const helpful = fa.rows.filter((r) => r.gain >= 0.05).length

  return (
    <>
      <p className="mt-6 max-w-[68ch]">
        {fa.opp
          ? <>You have a <span className="font-semibold">{now}% chance to win</span> {when} against {fa.opp.name}, {pts(fa.me.total.value)} to {pts(fa.opp.total.value)} projected.</>
          : <>You have no opponent {when}. Your projected total is {pts(fa.me.total.value)}.</>}
        {fa.rows.length > 0 && ` ${helpfulText(helpful)}`}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a player or team" aria-label="Find a player or team"
          className="w-full rounded border border-rule bg-paper px-3 py-1.5 placeholder:text-muted focus:border-lane focus:outline-none sm:w-64" />
        <Chips label="Position" options={POSITIONS} value={pos} onChange={setPos} />
      </div>

      <table className="mt-5 w-full text-sm tabular">
        <thead>
          <tr className="border-b-2 border-ink text-left">
            <th className="py-2 pr-3 font-semibold">Player</th>
            <th className="hidden px-1.5 font-semibold md:table-cell">Games left</th>
            <SortHeader sort={sort} onSort={sortBy} k="value">{fa.lockIn ? <><span className="hidden sm:inline">Lock-In points</span><span className="sm:hidden">Points</span></> : 'Points'}</SortHeader>
            <SortHeader sort={sort} onSort={sortBy} k="gain">Adds to total</SortHeader>
            {fa.opp && <SortHeader sort={sort} onSort={sortBy} k="chance">Chance to win</SortHeader>}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <Row key={r.pid} r={r} now={now} hasOpponent={!!fa.opp} onPlayer={onPlayer} />
          ))}
        </tbody>
      </table>
      {!shown.length && (
        <p className="py-8 text-muted">
          {fa.rows.length ? 'No free agents match. Clear the search or filters to see everyone.'
            : `No free agents have games left ${when}.${thisWeek ? ' Try next week.' : ''}`}
        </p>
      )}
      <p className="mt-4 max-w-[68ch] text-sm text-muted">
        These are the best projected players who aren&apos;t on a team in your league. Some may still be on waivers.
        The last {fa.opp ? 'two columns show' : 'column shows'} what changes if you add that player and drop someone your projected total doesn&apos;t use.
        &ldquo;Bench&rdquo; means they wouldn&apos;t make your best lineup.
        {' '}Games in italics are past our projections, so they use the player&apos;s season average.
      </p>
    </>
  )
}

function Row({ r, now, hasOpponent, onPlayer }) {
  const gain = Math.round(r.gain * 10) / 10
  const lift = hasOpponent ? percent(r.chance) - now : 0
  return (
    <tr onClick={() => onPlayer(r.pid)} className="cursor-pointer border-b border-rule hover:bg-paper">
      <td className="py-2 pr-3">
        <button onClick={(e) => { e.stopPropagation(); onPlayer(r.pid) }} className="flex items-center gap-3 text-left">
          <Headshot id={r.pid} name={r.name} />
          <span className="min-w-0">
            <span className="block max-w-[130px] truncate font-semibold sm:max-w-none">{r.name}</span>
            <span className="block text-xs text-muted">
              <PosTags player={r} className="mr-1 align-middle" />
              {r.team}
              {r.injury && <span className="ml-1.5 font-semibold text-leather" title={r.injuryNote || undefined}>{INJURY[r.injury] || r.injury}</span>}
              <span className="ml-1.5 whitespace-nowrap md:hidden">{r.games.length} {r.games.length === 1 ? 'game' : 'games'}</span>
            </span>
          </span>
        </button>
      </td>
      <td className="hidden px-1.5 md:table-cell">
        <span className="flex flex-wrap gap-x-5 gap-y-1">
          {r.games.map((c) => (
            <span key={c.date} className="whitespace-nowrap">
              <span className="text-muted">{weekday(c.date)} {c.opp}</span>{' '}
              <span className={`font-semibold ${c.rough ? 'italic' : ''}`}>{pts(c.proj)}</span>
            </span>
          ))}
        </span>
      </td>
      <td className="px-1.5 text-right font-display text-xl font-bold">{pts(r.value)}</td>
      <td className="px-1.5 text-right">
        {gain ? <span className="font-display text-xl font-bold text-lane">+{pts(gain)}</span> : <span className="text-muted">Bench</span>}
      </td>
      {hasOpponent && (
        <td className="whitespace-nowrap px-1.5 text-right">
          <span className={`font-display text-xl font-bold ${gain ? '' : 'text-muted'}`}>{percent(r.chance)}%</span>
          {lift !== 0 && <span className={`ml-1.5 text-xs font-semibold ${lift > 0 ? 'text-lane' : 'text-leather'}`}>{lift > 0 ? `+${lift}` : lift}</span>}
        </td>
      )}
    </tr>
  )
}
