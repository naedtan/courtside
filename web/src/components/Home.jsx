import { useMemo } from 'react'
import Headshot from './Headshot'
import { PosTags } from './PosTag'
import { Notice } from './States'
import { WinBar } from './MatchupView'
import { useSlate } from '../lib/api'
import { useMatchup } from '../lib/useMatchup'
import { useSleeperLive } from '../lib/sleeper'
import { INJURY, dayName, one, tipTime } from '../lib/format'

const TOP = 8
const r1 = (x) => one(Math.round(x * 10) / 10)

export default function Home({ meta, weeks, league, base, weights, score, onPickLeague, onOpen, onPlayer }) {
  const day = meta.days.find((d) => d.projected && d.date >= meta.today)
  const week = weeks?.find((w) => day && w.dates.includes(day.date)) || weeks?.[0]
  const slate = useSlate(day?.date, meta.generated_at)
  const live = useSleeperLive(meta.season, week?.week)
  const m = useMatchup({ meta, week, league, base, weights })
  const rows = useMemo(() => (slate.data?.rows || []).filter((r) => !r.out).map(score).sort((a, b) => b.fpts - a.fpts), [slate.data, score])

  if (!day) return <Notice title="No games in the next few days">This page fills in once the schedule has games.</Notice>

  const when = dayName(day.date, meta.today)
  const tonight = when === 'Today' ? 'tonight' : when
  const games = (slate.data?.games || []).map((g) => ({
    ...g,
    status: live.data?.status.get(`${day.date}|${g.home}`) || g.status,
    time: week?.teams[g.home]?.find((x) => x.date === day.date)?.time,
  }))
  const first = games.map((g) => g.time).filter(Boolean).sort()[0]
  const dayIdx = week?.dates.indexOf(day.date) ?? -1
  const ready = m.status === 'ready' && dayIdx >= 0
  const mine = ready ? playingOn(m.me, dayIdx) : []
  const theirs = ready && m.opp ? playingOn(m.opp, dayIdx) : []

  return (
    <div>
      <div className="grid items-end gap-x-16 gap-y-8 lg:grid-cols-[auto_minmax(0,560px)] lg:justify-between">
        <div>
          <h1 className="font-display text-6xl font-extrabold leading-[0.85] tracking-tight sm:text-8xl">
            {when === 'Today' ? 'Tonight' : when}
          </h1>
          <p className="mt-3 text-lg text-muted">
            {day.games} {day.games === 1 ? 'game' : 'games'}{first && `, from ${tipTime(first)}`}
          </p>
        </div>
        <Matchup m={m} tonight={tonight} onPickLeague={onPickLeague} onOpen={() => onOpen('matchup')} />
      </div>

      <Timeline games={games} mine={mine} theirs={theirs} oppName={m.opp?.name} onPlayer={onPlayer} />

      <TopPlayers rows={rows} tonight={tonight} loading={slate.isLoading} onPlayer={onPlayer} onOpen={() => onOpen('projections', day.date)} />
    </div>
  )
}

function playingOn(team, dayIdx) {
  return team.groups
    .filter((g) => g.key !== 'ir')
    .flatMap((g) => g.rows)
    .filter((r) => !r.empty && r.cells[dayIdx])
    .map((r) => ({ ...r, cell: r.cells[dayIdx] }))
}

function Matchup({ m, tonight, onPickLeague, onOpen }) {
  if (m.status === 'no-league') {
    return (
      <p className="max-w-[46ch] text-muted lg:justify-self-end">
        <button onClick={onPickLeague} className="font-semibold text-lane underline underline-offset-4">Pick your Sleeper league</button>
        {' '}to see your matchup here and your players on {tonight === 'tonight' ? "tonight's" : 'the'} schedule.
      </p>
    )
  }
  if (m.status === 'no-week') return null
  if (m.status === 'error') return <p className="text-leather lg:text-right">{m.title}. {m.error.message}</p>
  if (m.status === 'loading') return <p className="text-muted lg:text-right">Loading your matchup…</p>
  return (
    <div>
      {m.opp
        ? <WinBar me={m.me} opp={m.opp} chance={m.chance} className="" />
        : <p className="text-muted">No opponent this week. You&apos;re projected for {r1(m.me.total.value)}.</p>}
      <button onClick={onOpen} className="mt-3 text-sm font-semibold text-lane underline underline-offset-4">Open your matchup</button>
    </div>
  )
}

function Timeline({ games, mine, theirs, oppName, onPlayer }) {
  const slots = useMemo(() => {
    const by = new Map()
    for (const g of [...games].sort((a, b) => (a.time || '~').localeCompare(b.time || '~'))) {
      const key = g.time ? tipTime(g.time) : 'Time to be set'
      by.set(key, [...(by.get(key) || []), g])
    }
    return [...by]
  }, [games])

  return (
    <section aria-label="Games" className="mt-14">
      {(mine.length > 0 || theirs.length > 0) && (
        <p className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
          <span className="flex items-center gap-2"><span className="h-3 w-1 rounded-full bg-lane" />Your players, {mine.length}</span>
          {oppName && <span className="flex items-center gap-2"><span className="h-3 w-1 rounded-full bg-miss" />{oppName}, {theirs.length}</span>}
        </p>
      )}
      <ol className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
        {slots.map(([time, list]) => (
          <li key={time} className="min-w-0 border-t-2 border-ink pt-2">
            <h2 className="font-display text-3xl font-bold leading-none tabular">{time}</h2>
            <ul className="mt-3 space-y-4">
              {list.map((g) => (
                <Game key={g.game_id} g={g}
                  mine={mine.filter((r) => r.team === g.home || r.team === g.away)}
                  theirs={theirs.filter((r) => r.team === g.home || r.team === g.away)}
                  onPlayer={onPlayer} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Game({ g, mine, theirs, onPlayer }) {
  return (
    <li>
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{g.away} <span className="font-normal text-muted">at</span> {g.home}</span>
        <span className="text-xs tabular text-muted">
          {g.status === 'complete' ? (g.away_pts != null ? `${g.away_pts}–${g.home_pts}` : 'Final')
            : g.status !== 'pre_game' && <span className="font-semibold text-leather">Live</span>}
        </span>
      </p>
      {(mine.length > 0 || theirs.length > 0) && (
        <ul className="mt-1.5 space-y-1">
          {mine.map((r) => <Player key={r.pid} r={r} side="me" onPlayer={onPlayer} />)}
          {theirs.map((r) => <Player key={r.pid} r={r} side="opp" onPlayer={onPlayer} />)}
        </ul>
      )}
    </li>
  )
}

function Player({ r, side, onPlayer }) {
  const c = r.cell
  const bench = r.slot === 'BN'
  const pts = c.actual != null ? one(c.actual) : c.out || c.dnp ? null : r1(c.proj)
  return (
    <li>
      <button onClick={() => onPlayer(r.pid)}
        title={bench ? `${r.name}, on the bench` : r.name}
        className={`flex w-full items-center gap-2 border-l-[3px] py-0.5 pl-2 text-left text-sm hover:bg-paper ${side === 'me' ? 'border-lane' : 'border-miss text-muted'}`}>
        <Headshot id={r.pid} name={r.name} className="h-6 w-6" />
        <span className={`min-w-0 flex-1 truncate ${side === 'me' && !bench ? 'font-semibold' : ''}`}>
          {r.name}{bench && <span className="font-normal text-muted"> (bench)</span>}
        </span>
        {pts == null
          ? <span className="text-xs font-semibold text-leather">{c.dnp ? 'DNP' : 'Out'}</span>
          : <span className={`tabular ${c.actual != null ? 'font-semibold text-ink' : ''}`}>{pts}</span>}
        {r.injury && !c.out && c.actual == null && <span className="text-[11px] font-semibold text-leather">{INJURY[r.injury] || r.injury}</span>}
      </button>
    </li>
  )
}

function TopPlayers({ rows, tonight, loading, onPlayer, onOpen }) {
  return (
    <section aria-label="Top projections" className="mt-16">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-3xl font-bold">Top projections {tonight}</h2>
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
