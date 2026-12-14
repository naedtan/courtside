import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fetchMeta, refreshStatus, startRefresh } from './api'

const POLL_MS = 10_000
const GIVE_UP_MS = 20 * 60_000

export function useRefresh(generatedAt) {
  const qc = useQueryClient()
  const [state, setState] = useState({ phase: 'idle' })
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const poll = (since, deadline) => {
    timer.current = setTimeout(async () => {
      if (Date.now() > deadline) {
        setState({ phase: 'error', text: 'The refresh is taking longer than usual. Check the Action on GitHub.' })
        return
      }
      const [meta, status] = await Promise.all([fetchMeta(), refreshStatus()].map((p) => p.catch(() => null)))
      if (meta && meta.generated_at > since) {
        await qc.invalidateQueries()
        setState({ phase: 'done' })
        return
      }
      const run = status?.run
      if (run?.status === 'completed' && run.conclusion !== 'success') {
        setState({ phase: 'error', text: 'The refresh failed. Open the Action on GitHub to see why.', url: run.url })
        return
      }
      poll(since, deadline)
    }, POLL_MS)
  }

  const start = async () => {
    setState({ phase: 'running' })
    try {
      await startRefresh()
      poll(generatedAt || 0, Date.now() + GIVE_UP_MS)
    } catch (err) {
      setState({ phase: 'error', text: err.message })
    }
  }

  return [state, start]
}
