import { useCallback, useEffect, useRef, useState } from 'react'
import { errMsg } from '../lib/supabase'

export interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

/** Pemuat data sederhana dengan loading/error. `reload` tidak memunculkan skeleton lagi (stale-while-revalidate). */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const run = useCallback(async (initial: boolean) => {
    const id = ++seq.current
    if (initial) setLoading(true)
    try {
      const r = await fnRef.current()
      if (id === seq.current) { setData(r); setError(null) }
    } catch (e) {
      if (id === seq.current) setError(errMsg(e))
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void run(true) }, deps)
  const reload = useCallback(() => run(false), [run])
  return { data, loading, error, reload }
}
