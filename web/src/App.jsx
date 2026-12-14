import { useEffect, useMemo, useState } from 'react'
import { useMeta, usePlayers, useSlate, useSlates, useWeeks } from './lib/api'
import MatchupView from './components/MatchupView'
import { useRefresh } from './lib/useRefresh'
import { useUrlParam } from './lib/useUrlParam'
import { dayName } from './lib/format'
import Header from './components/Header'
import ProjectionTable from './components/ProjectionTable'
import PlayerPanel from './components/PlayerPanel'
import LeagueDialog from './components/LeagueDialog'
import { gamePoints, rescore, useLeague } from './lib/league'
import { Notice } from './components/States'
import { weekDates, weekRows } from './lib/projections'

export default function App() {
  const meta = useMeta()
  const m = meta.data
  const [dateParam, setDateParam] = useUrlParam('date')
  const [playerId, setPlayerId] = useUrlParam('player')
  const [tab, setTab] = useUrlParam('tab')
  const [scoringOpen, setScoringOpen] = useState(false)
  const [refresh, refreshActions] = useRefresh(m?.generated_at)

  const projectedDays = useMemo(() => (m?.days || []).filter((d) => d.projected), [m])
  const thisWeek = useMemo(() => (m ? weekDates(projectedDays, m.today) : []), [m, projectedDays])
  const isWeek = (!dateParam || dateParam === 'week') && thisWeek.length > 0
  const date = isWeek ? 'week' : projectedDays.some((d) => d.date === dateParam) ? dateParam : projectedDays.find((d) => d.date >= m.today)?.date
  const slate = useSlate(isWeek ? null : date, m?.generated_at)
  const weekSlates = useSlates(isWeek || playerId ? thisWeek : [], m?.generated_at)
  const players = usePlayers(m?.generated_at, !!playerId)
  const weeks = useWeeks(m?.generated_at, tab === 'matchup')
  const [league, setLeague] = useLeague()
  const base = m?.scoring.weights
  const weights = league?.weights || base
  const score = useMemo(() => (r) => (league ? rescore(r, base, weights) : r), [league, base, weights])
  const weekData = weekSlates.every((q) => q.data) ? weekSlates.map((q) => q.data.rows) : []
  const dayRows = (isWeek ? weekData : [slate.data?.rows || []]).map((day) => day.map(score))
  const rows = isWeek ? weekRows(dayRows) : dayRows[0]
  const loadError = isWeek ? weekSlates.find((q) => q.isError)?.error : slate.isError && slate.error
  const upcoming = playerId && weekData.length
    ? thisWeek.flatMap((d, i) => weekData[i].filter((r) => r.player_id === playerId).map((r) => ({ ...score(r), date: d })))
    : []
  const history = useMemo(() => {
    const h = players.data?.[playerId]
    return h && weights ? { ...h, games: h.games.map((g) => ({ ...g, fpts: gamePoints(g, weights) })) } : h
  }, [players.data, playerId, weights])

  useEffect(() => {
    document.title = date && m ? `${isWeek ? "This week's" : `${dayName(date, m.today)}'s`} projections | Courtside` : 'Courtside'
  }, [date, m, isWeek])

  return (
    <div className="min-h-screen">
      <Header
        meta={m}
        days={projectedDays}
        hasWeek={thisWeek.length > 0}
        date={date}
        onDate={(d) => { setDateParam(d); setPlayerId(null); setTab(null) }}
        tab={tab === 'matchup' ? 'matchup' : 'projections'}
        onTab={(t) => { setTab(t === 'matchup' ? 'matchup' : null); setPlayerId(null) }}
        onOpenScoring={() => setScoringOpen(true)}
        scoringName={league?.name || m?.scoring.name}
        refresh={refresh}
        onRefresh={refreshActions}
      />
      <main className={`mx-auto px-4 pb-20 pt-6 sm:px-8 ${tab === 'matchup' ? 'max-w-[1640px]' : 'max-w-[1280px]'}`}>
        {meta.isError ? (
          <Notice title="No projections yet">
            The site hasn&apos;t been given any data. Run the &ldquo;Update projections&rdquo; Action on GitHub, or locally run{' '}
            <code>python pipeline/build.py</code>.
          </Notice>
        ) : !m ? null : tab === 'matchup' ? (
          <MatchupView meta={m} weeks={weeks.data} league={league} base={base} weights={weights} onPickLeague={() => setScoringOpen(true)} />
        ) : !date ? (
          <Notice title="No games in the next few days">Projections appear here once the schedule has games.</Notice>
        ) : loadError ? (
          <Notice title="These projections didn't load">{loadError.message}</Notice>
        ) : (
          <ProjectionTable rows={rows} week={isWeek} games={isWeek ? [] : slate.data?.games || []} selectedId={playerId} onSelect={setPlayerId} />
        )}
      </main>

      {playerId && (
        <PlayerPanel
          id={playerId}
          projection={dayRows.flat().find((r) => r.player_id === playerId && !r.out) || dayRows.flat().find((r) => r.player_id === playerId)}
          history={history}
          upcoming={upcoming}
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
