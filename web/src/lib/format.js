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
  PG: 'bg-[#F8D4D4] text-[#8F2626]',
  G: 'bg-[linear-gradient(90deg,#F8D4D4_50%,#FBE0C8_50%)] text-[#83381C]',
  SG: 'bg-[#FBE0C8] text-[#8A4512]',
  SF: 'bg-[#D2EDD9] text-[#22653A]',
  F: 'bg-[linear-gradient(90deg,#D5E3F7_50%,#D2EDD9_50%)] text-[#24525F]',
  PF: 'bg-[#D5E3F7] text-[#24508F]',
  C: 'bg-[#F7D6E8] text-[#8C2D63]',
  UTIL: 'bg-[#E4DAF3] text-[#553A85]',
}

export const positionsOf = (r) => (r.positions?.length ? r.positions : r.pos ? [r.pos] : [])
