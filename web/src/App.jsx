import { useEffect, useMemo, useState } from 'react'
import { useMeta, usePlayers, useSlate, useWeeks } from './lib/api'
import MatchupView from './components/MatchupView'
import { useRefresh } from './lib/useRefresh'
import { useUrlParam } from './lib/useUrlParam'
import { dayName } from './lib/format'
import Header from './components/Header'
import SlateTable from './components/SlateTable'
import PlayerPanel from './components/PlayerPanel'
import LeagueDialog from './components/LeagueDialog'
import { gamePoints, rescore, useLeague } from './lib/league'
import { Notice } from './components/States'

export default function App() {
  const meta = useMeta()
  const m = meta.data
  const [dateParam, setDateParam] = useUrlParam('date')
  const [playerId, setPlayerId] = useUrlParam('player')
  const [tab, setTab] = useUrlParam('tab')
  const [scoringOpen, setScoringOpen] = useState(false)
  const [refresh, startRefresh] = useRefresh(m?.generated_at)

  const projectedDays = useMemo(() => (m?.days || []).filter((d) => d.projected), [m])
  const date = projectedDays.some((d) => d.date === dateParam) ? dateParam : projectedDays.find((d) => d.date >= m.today)?.date
  const slate = useSlate(date, m?.generated_at)
  const players = usePlayers(m?.generated_at, !!playerId)
  const weeks = useWeeks(m?.generated_at, tab === 'matchup')
  const [league, setLeague] = useLeague()
  const base = m?.scoring.weights
  const weights = league?.weights || base
  const rows = useMemo(
    () => (slate.data?.rows || []).map((r) => (league ? rescore(r, base, weights) : r)),
    [slate.data, league, base, weights],
  )
  const history = useMemo(() => {
    const h = players.data?.[playerId]
    return h && weights ? { ...h, games: h.games.map((g) => ({ ...g, fpts: gamePoints(g, weights) })) } : h
  }, [players.data, playerId, weights])

  useEffect(() => {
    document.title = date && m ? `${dayName(date, m.today)}'s slate | Courtside` : 'Courtside'
  }, [date, m])

  return (
    <div className="min-h-screen">
      <Header
        meta={m}
        days={projectedDays}
        date={date}
        onDate={(d) => { setDateParam(d); setPlayerId(null); setTab(null) }}
        tab={tab === 'matchup' ? 'matchup' : 'slate'}
        onTab={(t) => { setTab(t === 'matchup' ? 'matchup' : null); setPlayerId(null) }}
        onOpenScoring={() => setScoringOpen(true)}
        scoringName={league?.name || m?.scoring.name}
        refresh={refresh}
        onRefresh={startRefresh}
      />
      <main className={`mx-auto px-4 pb-20 pt-6 sm:px-8 ${tab === 'matchup' ? 'max-w-[1640px]' : 'max-w-[1280px]'}`}>
        {meta.isError ? (
          <Notice title="No projections yet">
            The site hasn&apos;t been given any data. Run the &ldquo;Update projections&rdquo; Action on GitHub, or locally run{' '}
            <code>python pipeline/build.py</code>.
          </Notice>
        ) : !m ? null : tab === 'matchup' ? (
          <MatchupView meta={m} weeks={weeks.data} league={league} base={base} weights={weights} onSignIn={() => setScoringOpen(true)} />
        ) : !date ? (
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
          history={history}
          onClose={() => setPlayerId(null)}
        />
      )}
      <LeagueDialog
        open={scoringOpen}
        onClose={() => setScoringOpen(false)}
        season={m?.season}
        league={league}
        onChoose={setLeague}
        baseScoring={m?.scoring}
      />
    </div>
  )
}
