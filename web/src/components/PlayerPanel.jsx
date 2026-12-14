import { useEffect, useRef } from 'react'
import { usePlayer } from '../lib/api'
import { INJURY, one, shortDate } from '../lib/format'
import Headshot from './Headshot'

const STATS = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['tpm', '3-pointers'], ['stl', 'Steals'], ['blk', 'Blocks'], ['to', 'Turnovers']]

/** Side panel (full screen on phones): the projection, and how recent games compare to it. */
export default function PlayerPanel({ id, projection: p, weights, onClose }) {
  const player = usePlayer(id, weights)
  const info = player.data
  const ref = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, id])

  const name = p?.name || info?.name || ''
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
              {p ? `${p.pos} ${p.team} ${p.home ? 'vs' : 'at'} ${p.opp}` : info ? `${info.pos} ${info.team}, not on this slate` : ''}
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

        {player.isError && <p className="mt-8 text-muted">{player.error.message}</p>}

        {info && (
          <>
            <section className="mt-8">
              <h3 className="font-display text-2xl font-bold">Last {info.games.length} games</h3>
              <RecentChart games={info.games} line={p?.fpts} />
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

function RecentChart({ games, line }) {
  const rows = [...games].reverse()
  const max = Math.max(10, line || 0, ...rows.map((g) => g.fpts)) * 1.1
  return (
    <div className="mt-3">
      <div className="relative flex h-40 items-end gap-1 border-b border-ink/40">
        {rows.map((g) => (
          <div key={g.date} className="flex h-full flex-1 flex-col justify-end" title={`${shortDate(g.date)} ${g.home ? 'vs' : 'at'} ${g.opp}: ${one(g.fpts)} pts in ${Math.round(g.min)} min`}>
            <span className="mb-0.5 text-center text-[11px] tabular text-muted">{Math.round(g.fpts)}</span>
            <div className={`w-full rounded-t-sm ${line != null && g.fpts >= line ? 'bg-lane' : 'bg-miss'}`} style={{ height: `${(Math.max(g.fpts, 0) / max) * 100}%` }} />
          </div>
        ))}
        {line != null && (
          <div className="pointer-events-none absolute inset-x-0 border-t-[3px] border-leather" style={{ bottom: `${(line / max) * 100}%` }} />
        )}
      </div>
      <div className="mt-1 flex gap-1">
        {rows.map((g) => (
          <span key={g.date} className="flex-1 text-center font-display text-xs font-bold">{g.home ? '' : '@'}{g.opp}</span>
        ))}
      </div>
      {line != null && (
        <p className="mt-2 text-sm text-muted">
          Beat the projection in {rows.filter((g) => g.fpts >= line).length} of {rows.length}. Gray bars fell short.
        </p>
      )}
    </div>
  )
}
