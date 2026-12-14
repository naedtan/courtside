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

// Sleeper injury codes, spelled out.
export const INJURY = { Out: 'Out', DTD: 'Day-to-day', Questionable: 'Questionable', Doubtful: 'Doubtful', GTD: 'Game-time decision', Probable: 'Probable', IR: 'IR', Sus: 'Suspended' }
