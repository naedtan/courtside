import { useMemo } from 'react'
import Headshot from './Headshot'
import PosTag, { PosTags } from './PosTag'
import { Notice } from './States'
import { WinBar } from './MatchupView'
import { useSlate } from '../lib/api'
import { useMatchup } from '../lib/useMatchup'
import { useSleeperLive } from '../lib/sleeper'
import { INJURY, dayName, one, tipTime } from '../lib/format'

const TOP = 8

export default function Home({ meta, weeks, league, base, weights, score, onPickLeague, onOpen, onPlayer }) {
  const day = meta.days.find((d) => d.projected && d.date >= meta.today)
  const week = weeks?.find((w) => day && w.dates.includes(day.date)) || weeks?.[0]
  const slate = useSlate(day?.date, meta.generated_at)
  const live = useSleeperLive(meta.season, week?.week)
  const rows = useMemo(() => (slate.data?.rows || []).filter((r) => !r.out).map(score).sort((a, b) => b.fpts - a.fpts), [slate.data, score])

  if (!day) return <Notice title="No games in the next few days">This page fills in once the schedule has games.</Notice>

  const when = dayName(day.date, meta.today)
  const games = (slate.data?.games || []).map((g) => {
    const status = live.data?.status.get(`${day.date}|${g.home}`) || g.status
    const time = week?.teams[g.home]?.find((x) => x.date === day.date)?.time
    return { ...g, status, time }
  }).sort((a, b) => (a.time || '').localeCompare(b.time || ''))
  const first = games.find((g) => g.time)?.time

  return (
    <div>
      <h1 className="font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl">
        {when === 'Today' ? 'Tonight' : when}
      </h1>
      <p className="mt-2 text-lg text-muted">
        {day.games} {day.games === 1 ? 'game' : 'games'}
        {first && `, first tip-off at ${tipTime(first)}`}
      </p>

      <div className="mt-10 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-12">
          <MatchupSummary meta={meta} week={week} date={day.date} when={when} league={league} base={base} weights={weights}
            onPickLeague={onPickLeague} onOpen={() => onOpen('matchup')} onPlayer={onPlayer} />
          <TopPlayers rows={rows} when={when} loading={slate.isLoading} onPlayer={onPlayer} onOpen={() => onOpen('projections', day.date)} />
        </div>
        <Games games={games} when={when} />
      </div>
    </div>
  )
}

function MatchupSummary({ meta, week, date, when, league, base, weights, onPickLeague, onOpen, onPlayer }) {
  const m = useMatchup({ meta, week, league, base, weights })

  if (m.status === 'no-league') {
    return (
      <section aria-label="Your matchup" className="border-l-4 border-lane bg-paper px-5 py-4">
        <h2 className="font-display text-2xl font-bold">See your matchup here</h2>
        <p className="mt-1 max-w-[60ch] text-muted">
          Pick your Sleeper league and this page shows your score against this week&apos;s opponent, your chance to win, and which of your players are on the court {when === 'Today' ? 'tonight' : when}.
        </p>
        <button onClick={onPickLeague} className="mt-3 rounded bg-lane px-3 py-1.5 font-semibold text-paper hover:bg-ink">Pick your league</button>
      </section>
    )
  }
  if (m.status === 'no-week') return null
  if (m.status === 'error') return <Notice title={m.title}>{m.error.message}</Notice>
  if (m.status === 'loading') return <p className="text-muted">Loading your matchup…</p>

  const dayIdx = week.dates.indexOf(date)
  const playing = m.me.groups
    .filter((g) => g.key !== 'ir')
    .flatMap((g) => g.rows)
    .filter((r) => !r.empty && r.cells[dayIdx])
    .map((r) => ({ ...r, cell: r.cells[dayIdx] }))

  return (
    <section aria-label="Your matchup">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-2xl font-bold">Your matchup</h2>
        <button onClick={onOpen} className="text-sm font-semibold text-lane underline underline-offset-4">Full matchup</button>
      </div>
      {m.opp
        ? <WinBar me={m.me} opp={m.opp} chance={m.chance} className="mt-4" />
        : <p className="mt-2 text-muted">No opponent this week. You&apos;re projected for {one(Math.round(m.me.total.value * 10) / 10)}.</p>}

      <h3 className="mt-8 font-semibold">
        {playing.length ? `Your players ${when === 'Today' ? 'tonight' : when}` : `None of your players have a game ${when === 'Today' ? 'tonight' : when}.`}
      </h3>
      {playing.length > 0 && (
        <ul className="mt-2 divide-y divide-rule border-y border-rule">
          {playing.map((r) => (
            <li key={r.pid}>
              <button onClick={() => onPlayer(r.pid)} className={`flex w-full items-center gap-3 py-2 text-left hover:bg-paper ${r.slot === 'BN' ? 'text-muted' : ''}`}>
                <span className="w-12 shrink-0 text-xs font-semibold">{r.slot === 'BN' ? 'Bench' : <PosTag pos={r.slot} />}</span>
                <Headshot id={r.pid} name={r.name} className="h-8 w-8" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${r.slot === 'BN' ? '' : 'text-ink'}`}>{r.name}</span>
                  <span className="block text-xs text-muted">
                    {r.team} {r.cell.opp.startsWith('@') ? `at ${r.cell.opp.slice(1)}` : `vs ${r.cell.opp}`}
                    {r.cell.time && !r.cell.live && r.cell.actual == null && `, ${tipTime(r.cell.time)}`}
                    {r.injury && <span className="ml-1.5 font-semibold text-leather">{INJURY[r.injury] || r.injury}</span>}
                  </span>
                </span>
                <DayScore c={r.cell} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function DayScore({ c }) {
  if (c.actual != null) return <span className="text-right"><span className="block font-display text-xl font-bold leading-tight">{one(c.actual)}</span><span className="block text-[11px] text-muted">{c.locked ? 'Locked' : 'Final'}</span></span>
  if (c.dnp) return <span className="text-sm font-semibold text-leather">DNP</span>
  if (c.out) return <span className="text-sm font-semibold text-leather">Out</span>
  return (
    <span className="text-right">
      <span className="block font-display text-xl font-bold leading-tight">{one(Math.round(c.proj * 10) / 10)}</span>
      <span className="block text-[11px] text-muted">{c.live ? 'Playing now' : 'Projected'}</span>
    </span>
  )
}

function TopPlayers({ rows, when, loading, onPlayer, onOpen }) {
  return (
    <section aria-label="Top projections">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-2xl font-bold">Top projections {when === 'Today' ? 'tonight' : when}</h2>
        <button onClick={onOpen} className="text-sm font-semibold text-lane underline underline-offset-4">All projections</button>
      </div>
      {loading ? <p className="mt-2 text-muted">Loading projections…</p> : (
        <ol className="mt-3 grid gap-x-8 border-t border-rule sm:grid-cols-2">
          {rows.slice(0, TOP).map((r, i) => (
            <li key={r.player_id} className="border-b border-rule">
              <button onClick={() => onPlayer(r.player_id)} className="flex w-full items-center gap-3 py-2 text-left hover:bg-paper">
                <span className="w-4 shrink-0 text-right text-sm font-semibold text-muted">{i + 1}</span>
                <Headshot id={r.player_id} name={r.name} className="h-8 w-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="block text-xs text-muted">
                    <PosTags player={r} className="mr-1 align-middle" />
                    {r.team} {r.home ? 'vs' : 'at'} {r.opp}
                    {r.injury_status && <span className="ml-1.5 font-semibold text-leather">{INJURY[r.injury_status] || r.injury_status}</span>}
                  </span>
                </span>
                <span className="font-display text-xl font-bold">{one(r.fpts)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Games({ games, when }) {
  return (
    <section aria-label="Games">
      <h2 className="font-display text-2xl font-bold">Games {when === 'Today' ? 'tonight' : when}</h2>
      <ul className="mt-3 divide-y divide-rule border-y border-rule">
        {games.map((g) => (
          <li key={g.game_id} className="flex items-center justify-between gap-4 py-2.5">
            <span className="font-semibold">
              {g.away} <span className="font-normal text-muted">at</span> {g.home}
            </span>
            <span className="text-sm tabular text-muted">
              {g.status === 'complete'
                ? g.away_pts != null ? `${g.away_pts} to ${g.home_pts}, final` : 'Final'
                : g.status === 'pre_game' ? (g.time ? tipTime(g.time) : '') : <span className="font-semibold text-leather">Live</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
