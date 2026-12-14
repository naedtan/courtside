import { useMemo, useState } from 'react'
import Headshot from './Headshot'
import { PosTags } from './PosTag'
import { INJURY, one, positionsOf } from '../lib/format'

const STAT_COLS = [
  ['minutes', 'MIN'], ['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'],
  ['tpm', '3PM'], ['stl', 'STL'], ['blk', 'BLK'], ['to', 'TO'],
]
const POSITIONS = [['G', 'Guards'], ['F', 'Forwards'], ['C', 'Centers']]
const norm = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
const value = (r, key) => (key === 'minutes' || key === 'fpts' || key === 'sleeper_fpts' || key === 'games' ? r[key] : key === 'edge' ? r.fpts - (r.sleeper_fpts ?? r.fpts) : r.stats?.[key]) ?? -Infinity

export default function ProjectionTable({ rows, games, week = false, selectedId, onSelect }) {
  const [query, setQuery] = useState('')
  const [game, setGame] = useState(null)
  const [pos, setPos] = useState(null)
  const [sort, setSort] = useState({ key: 'fpts', dir: -1 })

  const shown = useMemo(() => {
    const q = norm(query.trim())
    return rows
      .filter((r) => !game || r.game_id === game)
      .filter((r) => !pos || positionsOf(r).some((p) => p.includes(pos)))
      .filter((r) => !q || norm(`${r.name} ${r.team}`).includes(q))
      .sort((a, b) => (a.out - b.out) || sort.dir * (value(a, sort.key) - value(b, sort.key)))
  }, [rows, game, pos, query, sort])

  const hasSleeper = rows.some((r) => r.sleeper_fpts != null)
  const max = useMemo(() => Math.max(10, ...rows.map((r) => r.ceiling)), [rows])
  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: -1 }))

  return (
    <section aria-label="Projections">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a player or team"
          aria-label="Find a player or team"
          className="w-full rounded border border-rule bg-paper px-3 py-1.5 placeholder:text-muted focus:border-lane focus:outline-none sm:w-64"
        />
        <Chips
          label="Position"
          options={POSITIONS}
          value={pos}
          onChange={setPos}
        />
      </div>
      {games.length > 1 && (
        <div className="-mx-4 mt-3 overflow-x-auto px-4 sm:mx-0 sm:px-0 [&>div]:flex-nowrap sm:[&>div]:flex-wrap">
          <Chips
            label="Game"
            options={games.map((g) => [g.game_id, `${g.away} at ${g.home}`])}
            value={game}
            onChange={setGame}
          />
        </div>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-sm tabular">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="w-8 py-2 pr-2 text-right font-semibold">#</th>
              <th className="py-2 pr-3 font-semibold">Player</th>
              {week && <Th sort={sort} onSort={sortBy} k="games" align="text-center" className="w-16">Games</Th>}
              <Th sort={sort} onSort={sortBy} k="fpts" className="min-w-[130px] sm:min-w-[260px]">{week ? 'Lock-In points' : 'Projected points'}</Th>
              {STAT_COLS.map(([k, label]) => <Th key={k} sort={sort} onSort={sortBy} k={k} className="hidden lg:table-cell">{label}</Th>)}
              {hasSleeper && <Th sort={sort} onSort={sortBy} k="edge" className="hidden md:table-cell">vs Sleeper</Th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <Row key={r.player_id} r={r} rank={r.out ? null : shown.indexOf(r) + 1} week={week} max={max} hasSleeper={hasSleeper} selected={r.player_id === selectedId} onSelect={onSelect} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="py-8 text-muted">
            {rows.length ? 'No players match. Clear the search or filters to see everyone.' : `No players are projected for this ${week ? 'week' : 'day'}.`}
          </p>
        )}
      </div>
      <p className="mt-4 max-w-[68ch] text-sm text-muted">
        Players who are out show what they would score if healthy, faded and listed after everyone who plays.{' '}
        {week
          ? 'Lock-In points are what a player is worth this week if you lock the first game that beats what is still to come. More games mean more chances. The bar runs from the best bad night to the best great night among those games, and the stats are per game. '
          : 'The bar runs from a bad night (10th percentile) to a great one (90th). '}
        The orange mark is our projection. The purple ring, and the small purple number under ours, is Sleeper&apos;s
        projection under your league&apos;s scoring.
      </p>
    </section>
  )
}

function Row({ r, rank, week, max, hasSleeper, selected, onSelect }) {
  const pct = (x) => `${(Math.max(0, x) / max) * 100}%`
  const edge = r.sleeper_fpts == null ? null : r.fpts - r.sleeper_fpts
  return (
    <tr
      onClick={() => onSelect(r.player_id)}
      className={`cursor-pointer border-b border-rule ${selected ? 'bg-lane-soft' : 'hover:bg-paper'} ${r.out ? 'text-muted' : ''}`}
    >
      <td className="py-2 pr-2 text-right font-semibold text-muted">{rank ?? '–'}</td>
      <td className="py-2 pr-3">
        <button onClick={(e) => { e.stopPropagation(); onSelect(r.player_id) }} className="flex items-center gap-3 text-left">
          <Headshot id={r.player_id} name={r.name} />
          <span className="min-w-0">
            <span className="block max-w-[150px] truncate font-semibold sm:max-w-none">{r.name}</span>
            <span className="block text-xs text-muted">
              <PosTags player={r} className="mr-1 align-middle" />
              {r.team}{week ? '' : ` ${r.home ? 'vs' : 'at'} ${r.opp}`}
              {(r.injury_status || r.out) && <span className="ml-1.5 font-semibold text-leather">{INJURY[r.injury_status] || r.injury_status || 'OUT'}</span>}
              {week && r.out_games > 0 && !r.out && <span className="ml-1 text-leather">misses {r.out_games}</span>}
            </span>
          </span>
        </button>
      </td>
      {week && <td className="px-1.5 text-center">{r.games}</td>}
      <td className="px-1.5">
        <div className="flex items-center gap-3">
          <span className="w-10 text-right">
            <span className="block font-display text-xl font-bold leading-tight">{one(r.fpts)}</span>
            {r.sleeper_fpts != null && (
              <span className="block text-[11px] font-semibold leading-none text-sleeper" title="Sleeper's projection">{one(r.sleeper_fpts)}</span>
            )}
          </span>
          <div className={`relative h-5 flex-1 ${r.out ? 'opacity-40' : ''}`} title={r.out ? 'If healthy' : `Range ${one(r.floor)} to ${one(r.ceiling)}`}>
            <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-lane/25" style={{ left: pct(r.floor), width: `calc(${pct(r.ceiling)} - ${pct(r.floor)})` }} />
            {r.sleeper_fpts != null && (
              <div className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sleeper bg-chalk" style={{ left: pct(r.sleeper_fpts) }} />
            )}
            <div className="absolute top-0 h-5 w-[3px] -translate-x-1/2 rounded-sm bg-leather" style={{ left: pct(r.fpts) }} />
          </div>
        </div>
      </td>
      {STAT_COLS.map(([k]) => (
        <td key={k} className="hidden px-1.5 text-right lg:table-cell">{(k === 'minutes' ? r.minutes : r.stats?.[k])?.toFixed(1)}</td>
      ))}
      {hasSleeper && <td className={`hidden px-1.5 text-right md:table-cell ${edge > 2 ? 'font-semibold text-lane' : edge < -2 ? 'text-leather' : 'text-muted'}`}>
        {edge == null ? '' : `${edge > 0 ? '+' : ''}${one(edge)}`}
      </td>}
    </tr>
  )
}

function Chips({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {[[null, 'All'], ...options].map(([id, text]) => (
        <button
          key={id ?? 'all'}
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={`shrink-0 rounded px-2.5 py-1 text-sm ${value === id ? 'bg-ink font-semibold text-chalk' : 'bg-paper text-muted hover:text-ink'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Th({ k, sort, onSort, children, align = 'text-right', className = '' }) {
  return (
    <th aria-sort={sort.key === k ? (sort.dir < 0 ? 'descending' : 'ascending') : undefined} className={`px-1.5 font-semibold ${className}`}>
      <button onClick={() => onSort(k)} className={`w-full ${align} ${sort.key === k ? 'text-lane' : ''}`}>
        {children}{sort.key === k ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  )
}
