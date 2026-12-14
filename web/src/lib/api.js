import { useQuery } from '@tanstack/react-query'

// Projections are static JSON written by pipeline/build.py (GitHub Action) into public/data.
async function getJSON(path, init) {
  const res = await fetch(path, init)
  if (!res.ok) {
    let detail
    try { detail = (await res.json()).detail } catch { /* not JSON */ }
    throw new Error(detail || `The server answered ${res.status}.`)
  }
  return res.json()
}

export const fetchMeta = () => getJSON('/data/meta.json', { cache: 'no-store' })

export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: fetchMeta, refetchInterval: 10 * 60_000 })

export const useSlate = (date, version) =>
  useQuery({
    queryKey: ['slate', date, version],
    queryFn: () => getJSON(`/data/slate-${date}.json?v=${version}`),
    enabled: !!date,
    staleTime: Infinity,
  })

export const usePlayers = (version) =>
  useQuery({
    queryKey: ['players', version],
    queryFn: () => getJSON(`/data/players.json?v=${version}`),
    enabled: !!version,
    staleTime: Infinity,
  })

export const startRefresh = () => getJSON('/api/refresh', { method: 'POST' })
export const refreshStatus = () => getJSON('/api/refresh', { cache: 'no-store' })

export const headshot = (id) => `https://sleepercdn.com/content/nba/players/thumb/${id}.jpg`

export const useWeeks = (version) =>
  useQuery({
    queryKey: ['weeks', version],
    queryFn: () => getJSON(`/data/weeks.json?v=${version}`),
    enabled: !!version,
    staleTime: Infinity,
  })
