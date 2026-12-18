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
            <div className="flex items-center gap-3">
              <p className="font-display text-6xl font-extrabold leading-none text-leather">{one(p.fpts)}</p>
              <RangeBar fpts={p.fpts} floor={p.floor} ceiling={p.ceiling} />
            </div>
            <p className="mt-1 text-muted">projected fantasy points in {one(p.minutes)} minutes</p>
          </section>
        )}

        {info && (
          <>
            <section className="mt-8">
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

function RangeBar({ fpts, floor, ceiling }) {
  const filled = ceiling > floor ? Math.min(1, Math.max(0, (fpts - floor) / (ceiling - floor))) : 0.5
  const label = `Likely range ${one(floor)} to ${one(ceiling)}`
  return (
    <div title={label} aria-label={label} className="flex h-16 items-stretch gap-1.5">
      <div className="relative w-2 overflow-hidden rounded-full bg-chalk ring-1 ring-rule">
        <div className="absolute inset-x-0 bottom-0 bg-leather/30" style={{ height: `${filled * 100}%` }} />
        <div className="absolute inset-x-0 h-0.5 bg-leather" style={{ bottom: `${filled * 100}%` }} />
      </div>
      <div className="flex flex-col justify-between leading-none">
        <RangeLabel name="Ceil" value={ceiling} />
        <RangeLabel name="Floor" value={floor} />
      </div>
    </div>
  )
}

function RangeLabel({ name, value }) {
  return (
    <span>
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{name} </span>
      <span className="font-display text-xs font-semibold tabular text-muted">{one(value)}</span>
    </span>
  )
}

function RecentChart({ games, line, upcoming }) {
  const past = [...games].reverse()
  const max = Math.max(10, line || 0, ...past.map((g) => g.fpts), ...upcoming.map((g) => g.fpts)) * 1.05
  const at = (g) => `${g.home ? '' : '@'}${g.opp}`
  return (
    <div className="relative mt-3 flex gap-1">
      {past.map((g) => (
        <Column key={g.date} title={`${shortDate(g.date)} ${g.home ? 'vs' : 'at'} ${g.opp}: ${one(g.fpts)} pts in ${Math.round(g.min)} min`} label={at(g)}>
          <Bar value={g.fpts} max={max} className={line != null && g.fpts >= line ? 'bg-lane text-white' : 'bg-miss text-ink'} />
        </Column>
      ))}
      {upcoming.map((g) => (
        <Column
          key={g.date}
          title={g.out ? `${shortDate(g.date)}: out` : `${shortDate(g.date)} ${g.home ? 'vs' : 'at'} ${g.opp}: projected ${one(g.fpts)}`}
          label={at(g)}
          day={new Date(g.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })}
        >
          {g.out ? (
            <span className="mb-1 text-center text-[11px] font-semibold text-leather">Out</span>
          ) : (
            <Bar value={g.fpts} max={max} className="bg-lane-soft text-lane" />
          )}
        </Column>
      ))}
      {line != null && <div className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-ink/35" style={{ top: `${10 * (1 - line / max)}rem` }} />}
    </div>
  )
}

function Bar({ value, max, className }) {
  const h = (Math.max(value, 0) / max) * 10
  const inside = h >= 1.5
  return (
    <>
      {!inside && <span className="mb-0.5 text-center font-display text-xs font-semibold tabular text-muted">{Math.round(value)}</span>}
      <div className={`flex w-full items-end justify-center rounded-t-sm pb-1 ${className}`} style={{ height: `${h}rem` }}>
        {inside && <span className="font-display text-xs font-semibold leading-none tabular">{Math.round(value)}</span>}
      </div>
    </>
  )
}

function Column({ title, label, day, children }) {
  return (
    <div className="min-w-0 flex-1" title={title}>
      <div className="flex h-40 flex-col justify-end border-b border-ink/40">{children}</div>
      <p className="mt-1 text-center font-display text-[11px] font-bold leading-tight tracking-tight">{label}</p>
      {day && <p className="text-center text-[11px] leading-tight text-muted">{day}</p>}
    </div>
  )
}
