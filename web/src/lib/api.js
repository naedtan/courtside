import { useQueries, useQuery } from '@tanstack/react-query'

async function getJSON(path, init) {
  const res = await fetch(path, init)
  if (!res.ok) {
    const detail = await res.json().then((body) => body?.detail, () => null)
    throw Object.assign(new Error(detail || `The server answered ${res.status}.`), { status: res.status })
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

const playerQuery = (id, version) => ({
  queryKey: ['data', 'player', id, version],
  queryFn: () => getJSON(`${__DATA_URL__}/players/${id}.json?v=${version}`).catch((err) => {
    if (err.status === 404) return null
    throw err
  }),
  enabled: !!version && !!id,
  staleTime: Infinity,
})

export const usePlayer = (id, version) => useQuery(playerQuery(id, version))

export const usePlayers = (ids, version) => useQueries({
  queries: ids.map((id) => playerQuery(id, version)),
  combine: (results) => ({
    data: results.every((q) => q.isSuccess) ? Object.fromEntries(ids.map((id, i) => [id, results[i].data])) : undefined,
    error: results.find((q) => q.isError)?.error,
  }),
})

export const useWeeks = (version, enabled = true) => useQuery(dataQuery('weeks.json', version, enabled))

export const useRecord = (version) => useQuery(dataQuery('record.json', version))

export const useRecordNight = (date, version) => useQuery(dataQuery(`record/${date}.json`, version, !!date))

export const startRefresh = (key) => getJSON('/api/refresh', { method: 'POST', headers: { 'x-refresh-key': key } })
export const refreshStatus = (key) => getJSON('/api/refresh', { cache: 'no-store', headers: { 'x-refresh-key': key } })

export const headshot = (id) => `https://sleepercdn.com/content/nba/players/thumb/${id}.jpg`
