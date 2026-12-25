import { useState } from 'react'
import { ago, dayName } from '../lib/format'

export default function Header({ meta, days, hasWeek, date, onDate, tab, onTab, onOpenScoring, scoringName, refresh, onRefresh }) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-chalk/95 backdrop-blur">
      <div className={`mx-auto flex flex-wrap ${tab === 'matchup' ? 'max-w-[1640px]' : 'max-w-[1280px]'} items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-8`}>
        <a href="/" className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
          <img src="/favicon.svg" alt="" className="h-6 w-6" />
          Courtside
        </a>
        <nav aria-label="View" className="flex gap-1 border-r border-rule pr-4">
          {[['home', 'Home'], ['projections', 'Projections'], ['matchup', 'Matchup'], ['free-agents', 'Free agents']].map(([id, label]) => (
            <button key={id} onClick={() => onTab(id)} aria-current={tab === id ? 'page' : undefined}
              className={`rounded px-2.5 py-1 text-sm ${tab === id ? 'font-semibold text-ink underline decoration-leather decoration-2 underline-offset-[6px]' : 'text-muted hover:text-ink'}`}>
              {label}
            </button>
          ))}
        </nav>
        {tab === 'projections' && <nav aria-label="Day" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {hasWeek && (
            <button
              onClick={() => onDate('week')}
              aria-current={date === 'week' ? 'date' : undefined}
              className={`mr-2 shrink-0 rounded px-2.5 py-1 text-sm ${date === 'week' ? 'bg-ink font-semibold text-chalk' : 'text-muted hover:bg-paper hover:text-ink'}`}
            >
              Week
            </button>
          )}
          {days.map((d) => (
            <button
              key={d.date}
              onClick={() => onDate(d.date)}
              aria-current={d.date === date ? 'date' : undefined}
              className={`shrink-0 rounded px-2.5 py-1 text-sm ${d.date === date ? 'bg-ink font-semibold text-chalk' : 'text-muted hover:bg-paper hover:text-ink'}`}
            >
              {dayName(d.date, meta.today)}
              <span className={`ml-1.5 text-xs ${d.date === date ? 'text-chalk/70' : 'text-muted/70'}`}>{d.games}</span>
            </button>
          ))}
        </nav>}
        <div className="ml-auto flex items-center gap-4 text-sm">
          {meta && <RefreshControl generatedAt={meta.generated_at} refresh={refresh} onRefresh={onRefresh} />}
          <button onClick={onOpenScoring} className="text-muted hover:text-ink">
            League: <span className="font-semibold text-ink underline decoration-rule underline-offset-4">{scoringName || ''}</span>
          </button>
        </div>
      </div>
    </header>
  )
}

function RefreshControl({ generatedAt, refresh, onRefresh }) {
  if (refresh.phase === 'key') return <KeyForm error={refresh.text} onSubmit={onRefresh.submitKey} onCancel={onRefresh.cancel} />
  if (refresh.phase === 'running') {
    return <span role="status" className="text-muted">Refreshing projections, about 3 to 5 minutes…</span>
  }
  return (
    <span className="flex items-center gap-2">
      <span className={`hidden md:inline ${refresh.phase === 'error' ? 'text-leather' : 'text-muted'}`} role="status">
        {refresh.phase === 'error'
          ? refresh.text
          : refresh.phase === 'done' ? 'Projections refreshed.' : `Updated ${ago(generatedAt)}`}
        {refresh.url && <a href={refresh.url} className="ml-1 underline">Open</a>}
      </span>
      <button onClick={onRefresh.start} className="rounded border border-rule bg-paper px-2.5 py-1 font-semibold hover:border-lane">
        Refresh
      </button>
    </span>
  )
}

function KeyForm({ error, onSubmit, onCancel }) {
  const [key, setKey] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (key.trim()) onSubmit(key.trim()) }} className="flex items-center gap-2">
      {error && <span role="status" className="hidden text-leather md:inline">{error}</span>}
      <input type="password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder="Refresh key" aria-label="Refresh key"
        className="w-32 rounded border border-rule bg-paper px-2 py-1 focus:border-lane focus:outline-none" />
      <button type="submit" className="rounded border border-rule bg-paper px-2.5 py-1 font-semibold hover:border-lane">Refresh</button>
      <button type="button" onClick={onCancel} className="text-muted hover:text-ink">Cancel</button>
    </form>
  )
}
