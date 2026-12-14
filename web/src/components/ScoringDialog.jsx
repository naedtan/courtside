import { useEffect, useRef, useState } from 'react'
import { fetchLeague } from '../lib/api'
import { FIELDS } from '../lib/scoring'

export default function ScoringDialog({ open, onClose, scoring, onChange, onReset }) {
  const ref = useRef(null)
  const [leagueId, setLeagueId] = useState('')
  const [status, setStatus] = useState({})

  useEffect(() => {
    const d = ref.current
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const importLeague = async (e) => {
    e.preventDefault()
    if (!leagueId.trim()) return
    setStatus({ loading: true })
    try {
      const league = await fetchLeague(leagueId)
      onChange({ name: league.name, leagueId: league.id, weights: league.scoring })
      setStatus({ text: `Using ${league.name}'s scoring.` + (league.ignored.length ? ` The model can't score ${league.ignored.join(', ')} yet, so those are left out.` : '') })
    } catch (err) {
      setStatus({ error: true, text: err.message })
    }
  }

  const setWeight = (key, raw) => {
    const v = Number(raw)
    if (raw !== '' && Number.isNaN(v)) return
    const weights = { ...scoring.weights, [key]: v || 0 }
    if (!v) delete weights[key]
    onChange({ name: scoring.name.endsWith('(edited)') ? scoring.name : `${scoring.name} (edited)`, weights })
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="w-[min(600px,94vw)] rounded-md bg-chalk p-0 text-ink backdrop:bg-ink/40"
    >
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-3xl font-bold">Scoring</h2>
          <button onClick={onClose} className="text-sm font-semibold text-lane">Done</button>
        </div>
        <p className="mt-1 text-muted">Projections and past games are scored with these values. Changing them re-runs the model for your scoring.</p>

        <form onSubmit={importLeague} className="mt-5">
          <label htmlFor="league" className="font-semibold">Use my Sleeper league</label>
          <p className="text-sm text-muted">Paste the number from your league&apos;s URL: sleeper.com/leagues/<em>this number</em>.</p>
          <div className="mt-2 flex gap-2">
            <input id="league" value={leagueId} onChange={(e) => setLeagueId(e.target.value)} inputMode="numeric" placeholder="League ID"
              className="min-w-0 flex-1 rounded border border-rule bg-paper px-3 py-1.5 focus:border-lane focus:outline-none" />
            <button disabled={status.loading} className="rounded bg-lane px-4 py-1.5 font-semibold text-paper disabled:opacity-60">
              {status.loading ? 'Importing' : 'Import scoring'}
            </button>
          </div>
          {status.text && <p role="status" className={`mt-2 text-sm ${status.error ? 'text-leather' : 'text-muted'}`}>{status.text}</p>}
        </form>

        <div className="mt-6 grid gap-x-8 sm:grid-cols-2">
          {FIELDS.map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 border-b border-rule py-1.5">
              <span>{label}</span>
              <input type="number" step="0.25" inputMode="decimal" value={scoring.weights[key] ?? 0}
                onChange={(e) => setWeight(key, e.target.value)}
                className="w-20 rounded border border-rule bg-paper px-2 py-1 text-right tabular focus:border-lane focus:outline-none" />
            </label>
          ))}
        </div>
        <button onClick={() => { onReset(); setStatus({}) }} className="mt-6 text-sm font-semibold text-lane">Reset to Sleeper default</button>
      </div>
    </dialog>
  )
}
