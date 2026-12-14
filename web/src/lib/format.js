export const dayName = (iso, today) => {
  const diff = Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  const d = new Date(iso + 'T12:00:00')
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`
}

export const shortDate = (iso) =>
  new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const one = (x) => (x == null ? '' : Number.isInteger(x) ? String(x) : x.toFixed(1))

export const ago = (ts) => {
  if (!ts) return 'never'
  const min = Math.round((Date.now() / 1000 - ts) / 60)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return `${Math.round(min / 60)} h ago`
}

export const INJURY = { Out: 'OUT', DTD: 'DTD', GTD: 'GTD', Questionable: 'Q', Doubtful: 'D', Probable: 'P', IR: 'IR', Sus: 'SUS', Suspended: 'SUS' }

export const POS_COLOR = {
  PG: 'bg-sky-100 text-sky-800',
  SG: 'bg-indigo-100 text-indigo-800',
  G: 'bg-blue-100 text-blue-800',
  SF: 'bg-emerald-100 text-emerald-800',
  PF: 'bg-lime-100 text-lime-800',
  F: 'bg-teal-100 text-teal-800',
  C: 'bg-rose-100 text-rose-800',
  UTIL: 'bg-slate-200 text-slate-700',
}
