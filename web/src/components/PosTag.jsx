import { POS_COLOR } from '../lib/format'

export default function PosTag({ pos, className = '' }) {
  if (!pos) return null
  return <span className={`inline-block rounded px-1 text-[10px] font-bold leading-4 ${POS_COLOR[pos] || 'bg-paper text-muted'} ${className}`}>{pos}</span>
}
