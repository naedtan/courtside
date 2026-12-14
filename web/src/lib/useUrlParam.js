import { useCallback, useEffect, useState } from 'react'

/** One query-string value, synced with history so links and the back button work. */
export function useUrlParam(name) {
  const read = useCallback(() => new URLSearchParams(window.location.search).get(name), [name])
  const [value, setValue] = useState(read)
  useEffect(() => {
    const onPop = () => setValue(read())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [read])
  const update = useCallback((next) => {
    const params = new URLSearchParams(window.location.search)
    if (next == null) params.delete(name)
    else params.set(name, next)
    const qs = params.toString()
    window.history.pushState(null, '', qs ? `?${qs}` : window.location.pathname)
    setValue(next == null ? null : String(next))
  }, [name])
  return [value, update]
}
