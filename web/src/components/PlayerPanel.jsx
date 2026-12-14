import { useEffect, useRef } from 'react'
import { INJURY, one, shortDate } from '../lib/format'
import Headshot from './Headshot'

const STATS = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['tpm', '3-pointers'], ['stl', 'Steals'], ['blk', 'Blocks'], ['to', 'Turnovers']]

export default function PlayerPanel({ id, projection: p, history: info, upcoming = [], onClose }) {
  const ref = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, id])

  const name = p?.name || ''
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={name}
      className="fixed inset-y-0 right-0 z-40 w-full overflow-y-auto border-l border-rule bg-paper shadow-2xl focus:outline-none sm:w-[460px]"
    >
      <div className="p-6">
        <button onClick={onClose} className="text-sm font-semibold text-lane">Close</button>
        <div className="mt-4 flex items-center gap-4">
          <Headshot id={id} name={name} className="h-16 w-16" />
          <div className="min-w-0">
            <h2 className="truncate font-display text-4xl font-extrabold leading-none tracking-tight">{name}</h2>
            <p className="mt-1 text-muted">
              {p ? `${p.pos} ${p.team} ${p.home ? 'vs' : 'at'} ${p.opp}` : 'No game this day'}
              {p?.injury_status && <span className="ml-2 font-semibold text-leather">{INJURY[p.injury_status] || p.injury_status}</span>}
            </p>
          </div>
        </div>

        {p && (
          <section className="mt-8">
            <p className="font-display text-6xl font-extrabold leading-none text-leather">{one(p.fpts)}</p>
            <p className="mt-1 text-muted">
              projected fantasy points in {one(p.minutes)} minutes. Likely range {one(p.floor)} to {one(p.ceiling)}
              {p.sleeper_fpts != null && <>; Sleeper projects {one(p.sleeper_fpts)}</>}.
            </p>
          </section>
        )}

        {info && (
          <>
            <section className="mt-8">
              <h3 className="font-display text-2xl font-bold">Last {info.games.length} games{upcoming.length > 0 && ', then this week'}</h3>
              <RecentChart games={info.games} line={p?.fpts} upcoming={upcoming} />
            </section>

            <section className="mt-8">
              <h3 className="font-display text-2xl font-bold">By stat</h3>
              <table className="mt-2 w-full text-sm tabular">
                <thead>
                  <tr className="border-b-2 border-ink text-left">
                    <th className="py-1.5 font-semibold">Stat</th>
                    {p && <th className="text-right font-semibold">Projected</th>}
                    <th className="text-right font-semibold">Season avg</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-rule">
                    <td className="py-1.5">Minutes</td>
                    {p && <td className="text-right font-semibold">{one(p.minutes)}</td>}
                    <td className="text-right">{one(info.season_avg.min)}</td>
                  </tr>
                  {STATS.map(([k, label]) => (
                    <tr key={k} className="border-b border-rule">
                      <td className="py-1.5">{label}</td>
                      {p && <td className="text-right font-semibold">{p.stats?.[k]?.toFixed(1)}</td>}
                      <td className="text-right">{one(info.season_avg[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-sm text-muted">
                {info.games_played} games played this season{info.games_missed ? `, ${info.games_missed} missed` : ''}.
              </p>
            </section>
          </>
        )}
      </div>
    </aside>
  )
}

function RecentChart({ games, line, upcoming }) {
  const past = [...games].reverse()
  const max = Math.max(10, line || 0, ...past.map((g) => g.fpts), ...upcoming.map((g) => g.ceiling || 0)) * 1.1
  const pct = (x) => `${(Math.max(x, 0) / max) * 100}%`
  const at = (g) => `${g.home ? 'vs' : 'at'} ${g.opp}`
  return (
    <div className="mt-4 flex items-stretch gap-2">
      <div className="flex min-w-0" style={{ flex: past.length }}>
        {past.map((g) => {
          const beat = line != null && g.fpts >= line
          return (
            <Column key={g.date} title={`${shortDate(g.date)} ${at(g)}: ${one(g.fpts)} pts in ${Math.round(g.min)} min`} label={g.opp}>
              {line != null && <div className="absolute inset-x-0 border-t border-dashed border-ink/35" style={{ bottom: pct(line) }} />}
              <div className={`absolute bottom-0 left-1/2 w-3 -translate-x-1/2 rounded-t-full ${beat ? 'bg-ink' : 'bg-miss'}`} style={{ height: pct(g.fpts) }} />
              <span className={`absolute left-1/2 z-10 -translate-x-1/2 bg-paper px-0.5 text-[11px] tabular ${beat ? 'font-semibold text-ink' : 'text-muted'}`} style={{ bottom: `calc(${pct(g.fpts)} + 4px)` }}>{Math.round(g.fpts)}</span>
            </Column>
          )
        })}
      </div>
      {upcoming.length > 0 && (
        <div className="flex min-w-0 rounded-md bg-lane-soft/50 px-1" style={{ flex: upcoming.length }}>
          {upcoming.map((g) => (
            <Column
              key={g.date}
              title={g.out ? `${shortDate(g.date)}: out` : `${shortDate(g.date)} ${at(g)}: projected ${one(g.fpts)}, likely ${one(g.floor)} to ${one(g.ceiling)}`}
              label={new Date(g.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })}
              future
            >
              {g.out ? (
                <span className="absolute inset-x-0 bottom-1 text-center text-[11px] font-semibold text-leather">Out</span>
              ) : (
                <>
                  <div className="absolute left-1/2 w-1 -translate-x-1/2 rounded-full bg-lane/20" style={{ bottom: pct(g.floor), height: `calc(${pct(g.ceiling)} - ${pct(g.floor)})` }} />
                  <div className="absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-lane bg-paper" style={{ bottom: pct(g.fpts) }} />
                  <span className="absolute inset-x-0 text-center text-[11px] font-semibold tabular text-lane" style={{ bottom: `calc(${pct(g.ceiling)} + 4px)` }}>{Math.round(g.fpts)}</span>
                </>
              )}
            </Column>
          ))}
        </div>
      )}
    </div>
  )
}

function Column({ title, label, future, children }) {
  return (
    <div className="min-w-0 flex-1" title={title}>
      <div className={`relative h-36 ${future ? '' : 'border-b border-rule'}`}>{children}</div>
      <p className={`mt-2 text-center text-[11px] leading-none ${future ? 'pb-2 font-semibold text-lane' : 'text-muted'}`}>{label}</p>
    </div>
  )
}
