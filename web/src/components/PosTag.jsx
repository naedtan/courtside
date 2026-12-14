import { POS_COLOR, positionsOf } from '../lib/format'

export default function PosTag({ pos, className = '' }) {
  if (!pos) return null
  return <span className={`inline-block rounded px-1 text-[10px] font-bold leading-4 ${POS_COLOR[pos] || 'bg-paper text-muted'} ${className}`}>{pos}</span>
}

export function PosTags({ player, className = '' }) {
  return (
    <span className={`inline-flex gap-0.5 ${className}`}>
      {positionsOf(player).map((p) => <PosTag key={p} pos={p} />)}
    </span>
  )
}
