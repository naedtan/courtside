import { useQuery } from '@tanstack/react-query'

async function getJSON(path, init) {
  const res = await fetch(path, init)
  if (!res.ok) {
    let detail
    try { detail = (await res.json()).detail } catch { /* not JSON */ }
    throw new Error(detail || `The server answered ${res.status}.`)
  }
  return res.json()
}

const enc = (weights) => encodeURIComponent(JSON.stringify(weights))

export const useAppState = () =>
  useQuery({
    queryKey: ['state'],
    queryFn: () => getJSON('/api/state'),
    // While data downloads, check back often; otherwise every few minutes.
    refetchInterval: (q) => (q.state.data && (!q.state.data.has_data || q.state.data.refreshing) ? 5000 : 5 * 60_000),
  })

export const useSlate = (date, weights, dataVersion) =>
  useQuery({
    queryKey: ['slate', date, weights, dataVersion],
    queryFn: () => getJSON(`/api/slate?date=${date}&scoring=${enc(weights)}`),
    enabled: !!date,
    placeholderData: (prev) => (prev?.date === date ? prev : undefined),
    // The model takes ~15 s. Poll until the result is ready and current.
    refetchInterval: (q) => {
      const d = q.state.data
      return d && (d.status === 'computing' || d.updating) ? 2500 : false
    },
  })

export const usePlayer = (id, weights) =>
  useQuery({
    queryKey: ['player', id, weights],
    queryFn: () => getJSON(`/api/players/${id}?scoring=${enc(weights)}&n=10`),
    enabled: !!id,
  })

export const fetchLeague = (id) => getJSON(`/api/sleeper/league/${encodeURIComponent(id.trim())}`)
export const startRefresh = () => getJSON('/api/refresh', { method: 'POST' })

export const headshot = (id) => `https://sleepercdn.com/content/nba/players/thumb/${id}.jpg`
