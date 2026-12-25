export const dayName = (iso, today) => {
  const diff = Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  const d = new Date(iso + 'T12:00:00')
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`
}

export const usToday = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

export const shortDate = (iso) =>
  new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const tipTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  .replace(/\s?([AP])M/i, (_, x) => x.toLowerCase())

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
  PG: 'bg-[#C9605F] text-white',
  G: 'bg-[linear-gradient(90deg,#C9605F_50%,#D08A4E_50%)] text-white',
  SG: 'bg-[#D08A4E] text-white',
  SF: 'bg-[#4E9A6A] text-white',
  F: 'bg-[linear-gradient(90deg,#5A80B8_50%,#4E9A6A_50%)] text-white',
  PF: 'bg-[#5A80B8] text-white',
  C: 'bg-[#C46D9C] text-white',
  UTIL: 'bg-[#8670B0] text-white',
}

export const positionsOf = (r) => (r.positions?.length ? r.positions : r.pos ? [r.pos] : [])

export const POSITIONS = [['G', 'Guards'], ['F', 'Forwards'], ['C', 'Centers']]

export const playsPosition = (r, pos) => positionsOf(r).some((p) => p.includes(pos))

export const searchable = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
