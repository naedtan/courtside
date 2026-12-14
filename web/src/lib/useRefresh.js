import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fetchMeta, refreshStatus, startRefresh } from './api'

/**
 * Runs the GitHub Action, waits for it, then waits for Vercel to publish the
 * new data (meta.json's generated_at changes) and reloads the page's queries.
 */
export function useRefresh(generatedAt) {
  const qc = useQueryClient()
  const [state, setState] = useState({ phase: 'idle' })
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const poll = (since) => {
    timer.current = setTimeout(async () => {
      try {
        const meta = await fetchMeta()
        if (meta.generated_at > since) {
          await qc.invalidateQueries()
          setState({ phase: 'done' })
          return
        }
        const { run } = await refreshStatus()
        if (run?.status === 'completed' && run.conclusion !== 'success') {
          setState({ phase: 'error', text: 'The update failed. Open the Action on GitHub to see why.', url: run.url })
          return
        }
      } catch { /* keep waiting */ }
      poll(since)
    }, 10_000)
  }

  const start = async () => {
    setState({ phase: 'running' })
    try {
      await startRefresh()
      poll(generatedAt || 0)
    } catch (err) {
      // "Already running" still means new data is coming.
      if (/already running/i.test(err.message)) poll(generatedAt || 0)
      else setState({ phase: 'error', text: err.message })
    }
  }

  return [state, start]
}
