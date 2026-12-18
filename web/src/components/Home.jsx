import { useMemo } from 'react'
import Headshot from './Headshot'
import PosTag, { PosTags } from './PosTag'
import { Notice } from './States'
import { useSlate } from '../lib/api'
import { useMatchup } from '../lib/useMatchup'
import { useSleeperLive } from '../lib/sleeper'
import { INJURY, dayName, one, tipTime } from '../lib/format'

const TOP = 8

export default function Home({ meta, weeks, league, base, weights, score, onPickLeague, onOpen, onPlayer }) {
  const day = meta.days.find((d) => d.projected && d.date >= meta.today)
  const week = weeks?.find((w) => day && w.dates.includes(day.date)) || weeks?.[0]
  const slate = useSlate(day?.date, meta.generated_at)
  const dayGames = useMemo(() => Object.entries(week?.teams || {})
    .flatMap(([team, list]) => list.filter((g) => g.date === day?.date).map((g) => ({ ...g, team }))), [week, day])
  const live = useSleeperLive(meta.season, week?.week, dayGames)
  const m = useMatchup({ meta, week, league, base, weights })
  const rows = useMemo(() => (slate.data?.rows || []).filter((r) => !r.out).map(score).sort((a, b) => b.fpts - a.fpts), [slate.data, score])

  if (!day) return <Notice title="No games in the next few days">This page fills in once the schedule has games.</Notice>

  const when = dayName(day.date, meta.today)
  const games = (slate.data?.games || []).map((g) => {
    const status = live.data?.status.get(`${day.date}|${g.home}`) || g.status
    const time = week?.teams[g.home]?.find((x) => x.date === day.date)?.time
    return { ...g, status, time }
  }).sort((a, b) => (a.time || '~').localeCompare(b.time || '~'))
  const dayIdx = week ? week.dates.indexOf(day.date) : -1
  const playing = m.status === 'ready' && dayIdx >= 0
    ? m.me.groups
      .filter((g) => g.key !== 'ir')
      .flatMap((g) => g.rows)
      .filter((r) => !r.empty && r.cells[dayIdx])
      .map((r) => ({ ...r, cell: r.cells[dayIdx] }))
    : []

  return (
    <div>
      <h1 className="font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl">
        {when === 'Today' ? 'Tonight' : when}
      </h1>

      <div className="mt-10 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-12">
          <MatchupSummary m={m} dayIdx={dayIdx} when={when} onPickLeague={onPickLeague} onOpen={() => onOpen('matchup')} onPlayer={onPlayer} />
          <TopPlayers rows={rows} when={when} loading={slate.isLoading} onPlayer={onPlayer} onOpen={() => onOpen('projections', day.date)} />
        </div>
        <Games games={games} when={when} playing={playing} onPlayer={onPlayer} />
      </div>
    </div>
  )
}

function MatchupSummary({ m, dayIdx, when, onPickLeague, onOpen, onPlayer }) {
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

  const slots = pairSlots(m)
  const settled = m.lockIn ? slots.filter(({ me, opp }) => (!me || me.locked) && (!opp || opp.locked)) : []
  const open = slots.filter((s) => !settled.includes(s))
  const tonight = when === 'Today' ? 'tonight' : when

  return (
    <section aria-label="Your matchup">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-2xl font-bold">Your matchup</h2>
        <button onClick={onOpen} className="text-sm font-semibold text-lane underline underline-offset-4">Full matchup</button>
      </div>
      <Scoreboard m={m} />

      {m.lockIn && <h3 className="mt-6 font-semibold">Still in play</h3>}
      <table className={`${m.lockIn ? 'mt-2' : 'mt-6'} w-full table-fixed border-t border-rule text-sm`}>
        <colgroup><col /><col className="w-12 sm:w-14" /><col /></colgroup>
        <tbody>
          {open.map(({ slot, me, opp }, i) => (
            <tr key={i} className="border-b border-rule">
              <td className="py-2"><SlotPlayer r={me} dayIdx={dayIdx} tonight={tonight} onPlayer={onPlayer} /></td>
              <td className="text-center"><PosTag pos={slot} /></td>
              <td><SlotPlayer r={opp} dayIdx={dayIdx} tonight={tonight} onPlayer={onPlayer} right /></td>
            </tr>
          ))}
        </tbody>
      </table>

      {settled.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold">Both sides locked</h3>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {settled.map(({ slot, me, opp }, i) => (
              <li key={i} className="flex items-center gap-2 rounded border border-rule bg-paper px-2 py-1"
                title={`${me?.name || 'Empty'} ${me ? r1(me.value) : ''}, ${opp?.name || 'Empty'} ${opp ? r1(opp.value) : ''}`}>
                <span className="font-display font-bold text-lane tabular">{me ? r1(me.value) : '–'}</span>
                <PosTag pos={slot} />
                <span className="font-display font-bold tabular">{opp ? r1(opp.value) : '–'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

const r1 = (x) => one(Math.round(x * 10) / 10)

function pairSlots(m) {
  const starters = (t) => t?.groups.find((g) => g.key === 'start')?.rows || []
  const opp = starters(m.opp)
  return starters(m.me).map((r, i) => ({
    slot: r.slot,
    me: r.empty ? null : r,
    opp: !opp[i] || opp[i].empty ? null : opp[i],
  }))
}

function Scoreboard({ m }) {
  const side = (t, right = false) => (
    <div className={right ? 'text-right' : ''}>
      <p className="text-sm text-muted">{t.name}</p>
      <p className="font-display text-4xl font-extrabold leading-none tabular">{r1(t.total.value)}</p>
      <p className="mt-1 text-sm text-muted">{m.lockIn ? 'Locked' : 'Scored'} <span className="font-semibold text-ink">{r1(t.sofar)}</span></p>
    </div>
  )
  if (!m.opp) return <div className="mt-4">{side(m.me)}</div>
  const pct = Math.round(m.chance * 100)
  return (
    <div className="mt-4 flex items-end justify-between gap-4">
      {side(m.me)}
      <p className="pb-6 text-center font-display text-xl font-bold">
        <span className={pct >= 50 ? 'text-lane' : 'text-ink'}>{pct}%</span>
        <span className="block font-sans text-xs font-normal text-muted">chance to win</span>
      </p>
      {side(m.opp, true)}
    </div>
  )
}

function gameNote(r, dayIdx, tonight) {
  if (r.locked) return 'Locked'
  const c = r.cells[dayIdx]
  if (!c) return `No game ${tonight}`
  if (c.out) return 'Out'
  if (c.dnp) return 'DNP'
  if (c.actual != null) return 'Final'
  if (c.live) return 'Playing now'
  const where = c.opp.startsWith('@') ? `at ${c.opp.slice(1)}` : `vs ${c.opp}`
  return c.time ? `${where}, ${tipTime(c.time)}` : where
}

function SlotPlayer({ r, dayIdx, tonight, onPlayer, right = false }) {
  if (!r) return <span className={`block text-xs italic text-muted ${right ? 'text-right' : ''}`}>Empty</span>
  const plays = r.cells[dayIdx]
  return (
    <button onClick={() => onPlayer(r.pid)} className={`flex w-full items-center gap-2 ${right ? 'flex-row-reverse text-right' : 'text-left'}`}>
      <span className="hidden shrink-0 sm:block"><Headshot id={r.pid} name={r.name} className="h-8 w-8 text-[10px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{r.name}</span>
        <span className={`block truncate text-xs ${r.injury && !r.locked ? 'text-leather' : 'text-muted'}`}>
          {gameNote(r, dayIdx, tonight)}
          {r.injury && !r.locked && !plays?.out && ` (${INJURY[r.injury] || r.injury})`}
        </span>
      </span>
      <span className={`inline-block shrink-0 min-w-[2.75rem] rounded px-1 py-0.5 text-center font-display text-lg font-bold tabular ${r.locked ? 'bg-lane text-paper' : plays ? 'text-ink' : 'text-muted'}`}>
        {r1(r.value)}
      </span>
    </button>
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

function Games({ games, when, playing, onPlayer }) {
  const slots = new Map()
  for (const g of games) {
    const key = g.time ? tipTime(g.time) : 'Time to be set'
    slots.set(key, [...(slots.get(key) || []), g])
  }
  return (
    <section aria-label="Games">
      <h2 className="font-display text-2xl font-bold">Games {when === 'Today' ? 'tonight' : when}</h2>
      <ol className="mt-3 space-y-5">
        {[...slots].map(([time, list]) => (
          <li key={time} className="border-t-2 border-ink pt-1.5">
            <h3 className="font-display text-xl font-bold tabular">{time}</h3>
            <ul className="mt-1 divide-y divide-rule">
              {list.map((g) => (
                <li key={g.game_id} className="flex items-center justify-between gap-3 py-2">
                  <span className="font-semibold">
                    {g.away} <span className="font-normal text-muted">at</span> {g.home}
                    {g.status === 'complete'
                      ? <span className="ml-2 text-sm font-normal tabular text-muted">{g.away_pts != null ? `${g.away_pts}–${g.home_pts}` : 'Final'}</span>
                      : g.status !== 'pre_game' && <span className="ml-2 text-sm text-leather">Live</span>}
                  </span>
                  <span className="flex -space-x-1.5">
                    {playing.filter((r) => r.team === g.home || r.team === g.away).map((r) => (
                      <button key={r.pid} onClick={() => onPlayer(r.pid)} title={r.name} aria-label={r.name} className="rounded-full ring-2 ring-lane">
                        <Headshot id={r.pid} name={r.name} className="h-7 w-7 text-[10px]" />
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}
