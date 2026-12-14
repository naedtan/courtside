import { useEffect, useMemo, useState } from 'react'
import { useMeta, usePlayers, useSlate } from './lib/api'
import { useRefresh } from './lib/useRefresh'
import { useUrlParam } from './lib/useUrlParam'
import { dayName } from './lib/format'
import Header from './components/Header'
import SlateTable from './components/SlateTable'
import PlayerPanel from './components/PlayerPanel'
import ScoringInfo from './components/ScoringInfo'
import { Notice } from './components/States'

export default function App() {
  const meta = useMeta()
  const m = meta.data
  const [dateParam, setDateParam] = useUrlParam('date')
  const [playerId, setPlayerId] = useUrlParam('player')
  const [scoringOpen, setScoringOpen] = useState(false)
  const [refresh, startRefresh] = useRefresh(m?.generated_at)

  const projectedDays = useMemo(() => (m?.days || []).filter((d) => d.projected), [m])
  const date = projectedDays.some((d) => d.date === dateParam) ? dateParam : projectedDays.find((d) => d.date >= m.today)?.date
  const slate = useSlate(date, m?.generated_at)
  const players = usePlayers(m?.generated_at)
  const rows = useMemo(() => slate.data?.rows || [], [slate.data])

  useEffect(() => {
    document.title = date && m ? `${dayName(date, m.today)}'s slate | Courtside` : 'Courtside'
  }, [date, m])

  return (
    <div className="min-h-screen">
      <Header
        meta={m}
        days={projectedDays}
        date={date}
        onDate={(d) => { setDateParam(d); setPlayerId(null) }}
        onOpenScoring={() => setScoringOpen(true)}
        refresh={refresh}
        onRefresh={startRefresh}
      />
      <main className="mx-auto max-w-[1280px] px-4 pb-20 pt-6 sm:px-8">
        {meta.isError ? (
          <Notice title="No projections yet">
            The site hasn&apos;t been given any data. Run the &ldquo;Update projections&rdquo; Action on GitHub, or locally run{' '}
            <code>python pipeline/build.py</code>.
          </Notice>
        ) : !m ? null : !date ? (
          <Notice title="No games in the next few days">Projections appear here once the schedule has games.</Notice>
        ) : slate.isError ? (
          <Notice title="This day's projections didn't load">{slate.error.message}</Notice>
        ) : (
          <SlateTable rows={rows} games={slate.data?.games || []} selectedId={playerId} onSelect={setPlayerId} />
        )}
      </main>

      {playerId && (
        <PlayerPanel
          id={playerId}
          projection={rows.find((r) => r.player_id === playerId)}
          history={players.data?.[playerId]}
          onClose={() => setPlayerId(null)}
        />
      )}
      <ScoringInfo open={scoringOpen} onClose={() => setScoringOpen(false)} scoring={m?.scoring} />
    </div>
  )
}
