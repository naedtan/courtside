import { useState } from 'react'
import Headshot from './Headshot'
import { Notice } from './States'
import { useRecord, useRecordNight } from '../lib/api'
import { shortDate, tipTime } from '../lib/format'
import { SORTS, closer, headline } from '../lib/record'

const SHOWN = 15
const HISTORY = 'https://github.com/naedtan/courtside/commits/track-record'
const WHO = { ours: { name: 'Courtside', text: 'text-leather', bg: 'bg-leather' }, sleeper: { name: 'Sleeper', text: 'text-sleeper', bg: 'bg-sleeper' } }

export default function TrackRecord({ meta, onPlayer }) {
  const record = useRecord(meta.generated_at)
  const [picked, setPicked] = useState(null)
  const nights = record.data?.nights || []
  const night = nights.find((n) => n.date === picked) || nights[0]

  if (record.isError && record.error.status !== 404) return <Notice title="The track record didn't load">{record.error.message}</Notice>
  if (record.isLoading) return <p className="text-muted">Loading the track record…</p>

  return (
    <div>
      <h1 className="font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl">Track record</h1>
      {!night ? (
        <div className="mt-8"><Notice title="No nights scored yet">Results show up here the morning after the first saved games.</Notice></div>
      ) : (
        <>
          <p className="mt-4 max-w-[60ch] text-lg">{headline(record.data)}</p>
          <Totals total={record.data.total} />
          <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Night key={night.date} night={night} version={meta.generated_at} onPlayer={onPlayer} />
            <Nights nights={nights} selected={night.date} onSelect={setPicked} />
          </div>
        </>
      )}
      <HowItWorks scoring={record.data?.scoring || meta.scoring.name} />
    </div>
  )
}

function Totals({ total }) {
  const decided = total.ours_closer + total.sleeper_closer
  return (
    <section aria-label="All nights" className="mt-6 max-w-2xl">
      <dl className="grid grid-cols-2 gap-6 border-t-2 border-ink pt-3">
        {['ours', 'sleeper'].map((who) => (
          <div key={who}>
            <dt className="font-semibold">{WHO[who].name}</dt>
            <dd className={`font-display text-6xl font-extrabold leading-none tabular ${WHO[who].text}`}>{total[who].toFixed(1)}</dd>
            <dd className="mt-1 text-sm text-muted">points off per player, on average</dd>
          </div>
        ))}
      </dl>
      {decided > 0 && (
        <>
          <div aria-hidden="true" className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full">
            <div className={WHO.ours.bg} style={{ width: `${(total.ours_closer / decided) * 100}%` }} />
            <div className={`flex-1 ${WHO.sleeper.bg}`} />
          </div>
          <p className="mt-2 text-sm text-muted">
            Of {total.players.toLocaleString()} player games, Courtside was closer in {total.ours_closer.toLocaleString()} and Sleeper
            in {total.sleeper_closer.toLocaleString()}.
          </p>
        </>
      )}
    </section>
  )
}

function savedAt({ date, saved_from, saved_to }) {
  const day = (iso) => new Date(iso).toLocaleDateString('en-CA')
  const label = (iso) => (day(iso) === date ? tipTime(iso) : `${shortDate(day(iso))}, ${tipTime(iso)}`)
  return saved_from === saved_to ? label(saved_from) : `${label(saved_from)} to ${label(saved_to)}`
}

function Night({ night, version, onPlayer }) {
  const detail = useRecordNight(night.date, version)
  const [sort, setSort] = useState('scores')
  const [all, setAll] = useState(false)
  const players = [...(detail.data?.players || [])].sort(SORTS.find(([id]) => id === sort)[2])
  return (
    <section aria-label={`Results for ${shortDate(night.date)}`} className="min-w-0">
      <h2 className="font-display text-2xl font-bold">{shortDate(night.date)}</h2>
      <p className="mt-1 text-sm text-muted">Projections saved {savedAt(night)}, before tip-off.</p>
      <div role="radiogroup" aria-label="Order" className="mt-3 flex gap-1">
        {SORTS.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={sort === id} onClick={() => setSort(id)}
            className={`rounded px-2.5 py-1 text-sm ${sort === id ? 'bg-ink font-semibold text-chalk' : 'bg-paper text-muted hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      {detail.isError ? <p className="mt-4 text-leather">{detail.error.message}</p> : detail.isLoading ? <p className="mt-4 text-muted">Loading players…</p> : (
        <table className="mt-3 w-full text-sm tabular">
          <thead>
            <tr className="border-b-2 border-ink text-right">
              <th className="py-2 text-left font-semibold">Player</th>
              <th className="w-16 font-semibold sm:w-24">Courtside</th>
              <th className="w-16 font-semibold sm:w-24">Sleeper</th>
              <th className="w-14 font-semibold sm:w-24">Actual</th>
            </tr>
          </thead>
          <tbody>
            {(all ? players : players.slice(0, SHOWN)).map((p) => <Player key={p.id} p={p} onPlayer={onPlayer} />)}
          </tbody>
        </table>
      )}
      {players.length > SHOWN && (
        <button onClick={() => setAll(!all)} className="mt-3 text-sm font-semibold text-lane underline underline-offset-4">
          {all ? `Show ${SHOWN}` : `Show all ${players.length} players`}
        </button>
      )}
    </section>
  )
}

function Player({ p, onPlayer }) {
  const best = closer(p)
  const cell = (who) => (
    <td className={`text-right ${best === who ? `font-semibold ${WHO[who].text}` : 'text-muted'}`}>
      {p[who].toFixed(1)}
      {best === who && <span className="sr-only"> (closer)</span>}
    </td>
  )
  return (
    <tr className="border-b border-rule">
      <td className="py-2 pr-2">
        <button onClick={() => onPlayer(p.id)} className="flex items-center gap-3 text-left">
          <Headshot id={p.id} name={p.name} className="h-8 w-8" />
          <span className="min-w-0">
            <span className="block max-w-[130px] truncate font-semibold sm:max-w-none">{p.name}</span>
            <span className="block text-xs text-muted">{p.team} {p.home ? 'vs' : 'at'} {p.opp}</span>
          </span>
        </button>
      </td>
      {cell('ours')}
      {cell('sleeper')}
      <td className="text-right font-display text-xl font-bold">{p.actual.toFixed(1)}</td>
    </tr>
  )
}

function Nights({ nights, selected, onSelect }) {
  return (
    <section aria-label="Every night">
      <h2 className="font-display text-2xl font-bold">Every night</h2>
      <p className="mt-1 text-sm text-muted">Average points off per player. The closer one is in color.</p>
      <table className="mt-3 w-full text-sm tabular">
        <thead>
          <tr className="border-b-2 border-ink text-right">
            <th className="py-2 pl-2 text-left font-semibold">Night</th>
            <th className="font-semibold">Players</th>
            <th className="font-semibold">Courtside</th>
            <th className="pr-2 font-semibold">Sleeper</th>
          </tr>
        </thead>
        <tbody>
          {nights.map((n) => (
            <tr key={n.date} onClick={() => onSelect(n.date)} className={`cursor-pointer border-b border-rule text-right ${n.date === selected ? 'bg-lane-soft' : 'hover:bg-paper'}`}>
              <td className="py-2 pl-2 text-left">
                <button aria-pressed={n.date === selected} className="font-semibold">{shortDate(n.date)}</button>
              </td>
              <td className="text-muted">{n.players}</td>
              <td className={n.ours < n.sleeper ? `font-semibold ${WHO.ours.text}` : 'text-muted'}>{n.ours.toFixed(2)}</td>
              <td className={`pr-2 ${n.sleeper < n.ours ? `font-semibold ${WHO.sleeper.text}` : 'text-muted'}`}>{n.sleeper.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function HowItWorks({ scoring }) {
  return (
    <section aria-label="How it works" className="mt-12 max-w-[68ch] border-t border-rule pt-4 text-sm text-muted">
      <h2 className="font-semibold text-ink">How this is scored</h2>
      <p className="mt-1">
        Both projections are saved at the same moment before each game tips off, and stay as they were after that. You can check
        the <a href={HISTORY} className="font-semibold text-lane underline underline-offset-4">public history on GitHub</a>. Every
        player who played and had a projection from both counts, good nights and bad. Scoring here is {scoring}, whichever league you picked.
      </p>
    </section>
  )
}
