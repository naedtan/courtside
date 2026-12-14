import { dayName, ago } from '../lib/format'

export default function Header({ appState, date, onDate, scoringName, onOpenScoring }) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-chalk/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-8">
        <a href="/" className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
          <img src="/favicon.svg" alt="" className="h-6 w-6" />
          Courtside
        </a>
        <nav aria-label="Day" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {appState?.days.map((d) => (
            <button
              key={d.date}
              onClick={() => onDate(d.date)}
              aria-current={d.date === date ? 'date' : undefined}
              className={`shrink-0 rounded px-2.5 py-1 text-sm ${d.date === date ? 'bg-ink font-semibold text-chalk' : 'text-muted hover:bg-paper hover:text-ink'}`}
            >
              {dayName(d.date, appState.today)}
              <span className={`ml-1.5 text-xs ${d.date === date ? 'text-chalk/70' : 'text-muted/70'}`}>{d.games}</span>
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-4 text-sm">
          {appState?.has_data && (
            <span className="hidden text-muted md:inline" title="Box scores, injuries and Sleeper projections">
              {appState.refreshing ? 'Updating data…' : `Data updated ${ago(appState.data_version)}`}
            </span>
          )}
          <button onClick={onOpenScoring} className="text-muted hover:text-ink">
            Scoring: <span className="font-semibold text-ink underline decoration-rule underline-offset-4">{scoringName}</span>
          </button>
        </div>
      </div>
    </header>
  )
}
