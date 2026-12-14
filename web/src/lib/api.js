import { useQueries, useQuery } from '@tanstack/react-query'

async function getJSON(path, init) {
  const res = await fetch(path, init)
  if (!res.ok) {
    const detail = await res.json().then((body) => body?.detail, () => null)
    throw new Error(detail || `The server answered ${res.status}.`)
  }
  return res.json()
}

export const fetchMeta = () => getJSON(`${__DATA_URL__}/meta.json`, { cache: 'no-store' })

export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: fetchMeta, refetchInterval: 10 * 60_000 })

const dataQuery = (file, version, enabled = true) => ({
  queryKey: ['data', file, version],
  queryFn: () => getJSON(`${__DATA_URL__}/${file}?v=${version}`),
  enabled: !!version && enabled,
  staleTime: Infinity,
})

export const useSlate = (date, version) => useQuery(dataQuery(`slate-${date}.json`, version, !!date))

export const useSlates = (dates, version) => useQueries({ queries: dates.map((d) => dataQuery(`slate-${d}.json`, version)) })

export const usePlayers = (version, enabled = true) => useQuery(dataQuery('players.json', version, enabled))

export const useWeeks = (version, enabled = true) => useQuery(dataQuery('weeks.json', version, enabled))

export const startRefresh = () => getJSON('/api/refresh', { method: 'POST' })
export const refreshStatus = () => getJSON('/api/refresh', { cache: 'no-store' })

export const headshot = (id) => `https://sleepercdn.com/content/nba/players/thumb/${id}.jpg`
