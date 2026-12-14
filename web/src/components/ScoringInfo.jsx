import { useEffect, useRef } from 'react'

const LABELS = {
  pts: 'Point', reb: 'Rebound', ast: 'Assist', stl: 'Steal', blk: 'Block', to: 'Turnover', tpm: '3-pointer made',
  oreb: 'Offensive rebound', fga: 'Field goal attempt', fta: 'Free throw attempt', dd: 'Double-double',
  td: 'Triple-double', bonus_pt_40p: '40+ point game', bonus_pt_50p: '50+ point game',
}

export default function ScoringInfo({ open, onClose, scoring }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}
      className="w-[min(520px,94vw)] rounded-md bg-chalk p-0 text-ink backdrop:bg-ink/40">
      {scoring && (
        <div className="max-h-[85vh] overflow-y-auto p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-3xl font-bold">Scoring</h2>
            <button onClick={onClose} className="text-sm font-semibold text-lane">Done</button>
          </div>
          <p className="mt-1 text-muted">
            Projections are scored for <span className="font-semibold text-ink">{scoring.name}</span>
            {scoring.league_id ? ', imported from Sleeper.' : '.'}
          </p>
          <table className="mt-4 w-full text-sm tabular">
            <tbody>
              {Object.entries(scoring.weights).map(([k, v]) => (
                <tr key={k} className="border-b border-rule">
                  <td className="py-1.5">{LABELS[k] || k}</td>
                  <td className="text-right font-semibold">{v > 0 ? `+${v}` : v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {scoring.ignored?.length > 0 && (
            <p className="mt-3 text-sm text-muted">Your league also scores {scoring.ignored.join(', ')}, which the model doesn&apos;t project yet.</p>
          )}
          <p className="mt-4 text-sm text-muted">
            To use a different league, set the <code>SLEEPER_LEAGUE_ID</code> variable in the GitHub repo&apos;s Actions settings, then press Refresh.
          </p>
        </div>
      )}
    </dialog>
  )
}
