import { useCallback, useEffect, useMemo, useState } from 'react'
import { useMeta, usePlayer, useSlate, useSlates, useWeeks } from './lib/api'
import MatchupView from './components/MatchupView'
import FreeAgents from './components/FreeAgents'
import Home from './components/Home'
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

const TITLES = { matchup: 'Matchup | Courtside', 'free-agents': 'Free agents | Courtside' }

export default function App() {
  const meta = useMeta()
  const m = meta.data
  const [dateParam, setDateParam] = useUrlParam('date')
  const [playerId, setPlayerId] = useUrlParam('player')
  const [tab, setTab] = useUrlParam('tab')
  const view = ['matchup', 'projections', 'free-agents'].includes(tab) ? tab : dateParam ? 'projections' : 'home'
  const [scoringOpen, setScoringOpen] = useState(false)
  const openScoring = useCallback(() => setScoringOpen(true), [])
  const [refresh, refreshActions] = useRefresh(m?.generated_at)

  const projectedDays = useMemo(() => (m?.days || []).filter((d) => d.projected), [m])
  const thisWeek = useMemo(() => (m ? weekDates(projectedDays, m.today) : []), [m, projectedDays])
  const isWeek = (!dateParam || dateParam === 'week') && thisWeek.length > 0
  const date = isWeek ? 'week' : projectedDays.some((d) => d.date === dateParam) ? dateParam : projectedDays.find((d) => d.date >= m.today)?.date
  const slate = useSlate(isWeek ? null : date, m?.generated_at)
  const weekSlates = useSlates(isWeek || playerId ? thisWeek : [], m?.generated_at)
  const player = usePlayer(playerId, m?.generated_at)
  const weeks = useWeeks(m?.generated_at, view !== 'projections')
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
    const h = player.data
    return h && weights ? { ...h, games: h.games.map((g) => ({ ...g, fpts: gamePoints(g, weights) })) } : h
  }, [player.data, weights])

  useEffect(() => {
    document.title = view === 'projections' && date && m ? `${isWeek ? "This week's" : `${dayName(date, m.today)}'s`} projections | Courtside`
      : TITLES[view] || 'Courtside'
  }, [view, date, m, isWeek])

  const open = (next, d = null) => { setTab(next); setDateParam(d); setPlayerId(null) }

  return (
    <div className="min-h-screen">
      <Header
        meta={m}
        days={projectedDays}
        hasWeek={thisWeek.length > 0}
        date={date}
        onDate={(d) => open('projections', d)}
        tab={view}
        onTab={(t) => open(t === 'home' ? null : t)}
        onOpenScoring={openScoring}
        scoringName={league?.name || m?.scoring.name}
        refresh={refresh}
        onRefresh={refreshActions}
      />
      <main className={`mx-auto px-4 pb-20 pt-6 sm:px-8 ${view === 'matchup' ? 'max-w-[1640px]' : 'max-w-[1280px]'}`}>
        {meta.isError ? (
          <Notice title="No projections yet">
            The site hasn&apos;t been given any data. Run the &ldquo;Update projections&rdquo; Action on GitHub, or locally run{' '}
            <code>python pipeline/build.py</code>.
          </Notice>
        ) : !m ? null : view === 'home' ? (
          <Home meta={m} weeks={weeks.data} league={league} base={base} score={score}
            onPickLeague={openScoring} onOpen={open} onPlayer={setPlayerId} />
        ) : view === 'matchup' ? (
          <MatchupView meta={m} weeks={weeks.data} league={league} base={base} onPickLeague={openScoring} />
        ) : view === 'free-agents' ? (
          <FreeAgents meta={m} weeks={weeks.data} league={league} base={base}
            onPickLeague={openScoring} onPlayer={setPlayerId} />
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
