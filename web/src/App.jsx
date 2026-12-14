import { useEffect, useMemo, useState } from 'react'
import { useAppState, useSlate } from './lib/api'
import { useScoring } from './lib/scoring'
import { useUrlParam } from './lib/useUrlParam'
import { dayName } from './lib/format'
import Header from './components/Header'
import SlateTable from './components/SlateTable'
import PlayerPanel from './components/PlayerPanel'
import ScoringDialog from './components/ScoringDialog'
import { Waiting, Notice } from './components/States'

export default function App() {
  const appState = useAppState()
  const [scoring, setScoring, resetScoring] = useScoring()
  const [dateParam, setDateParam] = useUrlParam('date')
  const [playerId, setPlayerId] = useUrlParam('player')
  const [scoringOpen, setScoringOpen] = useState(false)

  const s = appState.data
  // Default to the first day that still has games to play.
  const date = dateParam || s?.days.find((d) => d.pending > 0)?.date || s?.today
  const slate = useSlate(s?.has_data ? date : null, scoring.weights, s?.data_version)
  const rows = useMemo(() => slate.data?.rows || [], [slate.data])
  const selected = rows.find((r) => r.player_id === playerId)

  useEffect(() => {
    document.title = date && s ? `${dayName(date, s.today)}'s slate | Courtside` : 'Courtside'
  }, [date, s])

  return (
    <div className="min-h-screen">
      <Header
        appState={s}
        date={date}
        onDate={(d) => { setDateParam(d); setPlayerId(null) }}
        scoringName={scoring.name}
        onOpenScoring={() => setScoringOpen(true)}
      />
      <main className="mx-auto max-w-[1280px] px-4 pb-20 pt-6 sm:px-8">
        {appState.isError ? (
          <Notice title="The server isn't answering">
            {appState.error.message} Start it with <code>python server.py</code> and reload.
          </Notice>
        ) : !s ? null : !s.has_data ? (
          <Waiting title="Downloading box scores and projections from Sleeper">
            This happens once and takes a couple of minutes. The page fills in on its own.
          </Waiting>
        ) : slate.data?.status === 'computing' || (slate.isLoading && !slate.data) ? (
          <Waiting title={`Projecting ${dayName(date, s.today).toLowerCase()}'s slate`}>
            The model refits on the latest games first, so this takes about 15 seconds.
          </Waiting>
        ) : slate.data?.status === 'error' ? (
          <Notice title="The projection didn't finish">{slate.data.error}. Reload to try again.</Notice>
        ) : slate.isError ? (
          <Notice title="The slate didn't load">{slate.error.message}</Notice>
        ) : (
          <SlateTable
            rows={rows}
            games={slate.data?.games || []}
            stale={slate.data?.stale}
            selectedId={playerId}
            onSelect={setPlayerId}
          />
        )}
      </main>

      {playerId && (
        <PlayerPanel
          id={playerId}
          projection={selected}
          weights={scoring.weights}
          onClose={() => setPlayerId(null)}
        />
      )}

      <ScoringDialog
        open={scoringOpen}
        onClose={() => setScoringOpen(false)}
        scoring={scoring}
        onChange={setScoring}
        onReset={resetScoring}
      />
    </div>
  )
}
