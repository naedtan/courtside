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
  PG: 'bg-[#E5484D] text-white',
  G: 'bg-[linear-gradient(90deg,#E5484D_50%,#F58A2E_50%)] text-white',
  SG: 'bg-[#F58A2E] text-white',
  SF: 'bg-[#2FA35A] text-white',
  F: 'bg-[linear-gradient(90deg,#3B7DD8_50%,#2FA35A_50%)] text-white',
  PF: 'bg-[#3B7DD8] text-white',
  C: 'bg-[#E25BA8] text-white',
  UTIL: 'bg-[#8B5CC7] text-white',
}

export const positionsOf = (r) => (r.positions?.length ? r.positions : r.pos ? [r.pos] : [])
