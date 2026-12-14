import { useEffect, useRef, useState } from 'react'
import { findLeagues } from '../lib/league'

const LABELS = {
  pts: 'Point', reb: 'Rebound', ast: 'Assist', stl: 'Steal', blk: 'Block', to: 'Turnover', tpm: '3-pointer made',
  dd: 'Double-double', td: 'Triple-double', bonus_pt_40p: '40+ point game', bonus_pt_50p: '50+ point game',
}

export default function LeagueDialog({ open, onClose, season, league, onChoose, baseScoring }) {
  const ref = useRef(null)
  const [username, setUsername] = useState(league?.username || '')
  const [found, setFound] = useState(null)
  const [status, setStatus] = useState({})

  useEffect(() => {
    const d = ref.current
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const search = async (e) => {
    e.preventDefault()
    if (!username.trim()) return
    setStatus({ loading: true })
    setFound(null)
    try {
      const result = await findLeagues(username, season)
      setFound(result)
      setStatus(result.leagues.length ? {} : { error: true, text: `${result.username} has no NBA leagues on Sleeper this season.` })
    } catch (err) {
      setStatus({ error: true, text: err.message })
    }
  }

  const choose = (l) => {
    onChoose({ username: found.username, userId: found.userId, id: l.id, name: l.name, weights: l.weights, ignored: l.ignored })
    onClose()
  }

  const weights = league?.weights || baseScoring?.weights || {}

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}
      className="w-[min(520px,94vw)] rounded-md bg-chalk p-0 text-ink backdrop:bg-ink/40">
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-3xl font-bold">Your league</h2>
          <button onClick={onClose} className="text-sm font-semibold text-lane">Done</button>
        </div>
        <p className="mt-1 text-muted">
          Projections are scored for <span className="font-semibold text-ink">{league?.name || baseScoring?.name}</span>.
          {' '}This browser remembers your choice.
        </p>

        <form onSubmit={search} className="mt-5">
          <label htmlFor="username" className="font-semibold">Sleeper username</label>
          <div className="mt-2 flex gap-2">
            <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username"
              autoCapitalize="none" spellCheck="false" placeholder="Your username"
              className="min-w-0 flex-1 rounded border border-rule bg-paper px-3 py-1.5 focus:border-lane focus:outline-none" />
            <button disabled={status.loading} className="rounded bg-lane px-4 py-1.5 font-semibold text-paper disabled:opacity-60">
              {status.loading ? 'Looking up' : 'Find my leagues'}
            </button>
          </div>
          {status.text && <p role="status" className={`mt-2 text-sm ${status.error ? 'text-leather' : 'text-muted'}`}>{status.text}</p>}
        </form>

        {found?.leagues.length > 0 && (
          <ul className="mt-4 divide-y divide-rule border-y border-rule">
            {found.leagues.map((l) => (
              <li key={l.id}>
                <button onClick={() => choose(l)}
                  className={`flex w-full items-baseline justify-between gap-3 px-1 py-2.5 text-left hover:bg-paper ${l.id === league?.id ? 'font-semibold text-lane' : ''}`}>
                  <span className="truncate">{l.name}</span>
                  <span className="shrink-0 text-sm text-muted">{l.id === league?.id ? 'Selected' : `${l.teams} teams`}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <h3 className="mt-6 font-semibold">Scoring in use</h3>
        <table className="mt-1 w-full text-sm tabular">
          <tbody>
            {Object.entries(weights).map(([k, v]) => (
              <tr key={k} className="border-b border-rule">
                <td className="py-1.5">{LABELS[k] || k}</td>
                <td className="text-right font-semibold">{v > 0 ? `+${v}` : v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {league?.ignored?.length > 0 && (
          <p className="mt-2 text-sm text-muted">Your league also scores {league.ignored.join(', ')}, which the site can&apos;t project yet.</p>
        )}
        {league && (
          <button onClick={() => { onChoose(null); setFound(null) }} className="mt-5 text-sm font-semibold text-lane">
            Go back to {baseScoring?.name}
          </button>
        )}
      </div>
    </dialog>
  )
}
