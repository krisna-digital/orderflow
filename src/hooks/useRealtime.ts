import { useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'

/**
 * Berlangganan perubahan tabel orders (Supabase Realtime, tunduk pada RLS admin).
 * Ditambah polling ringan sebagai cadangan bila koneksi realtime terputus.
 */
export function useOrdersRealtime(onChange: () => void, pollMs = 45_000): void {
  const cb = useRef(onChange)
  cb.current = onChange
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const fire = () => { clearTimeout(timer); timer = setTimeout(() => cb.current(), 350) }
    const name = `orders-${Math.random().toString(36).slice(2)}`
    const channel = supabase.channel(name)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fire)
      .subscribe()
    const poll = setInterval(() => { if (document.visibilityState === 'visible') cb.current() }, pollMs)
    const onVis = () => { if (document.visibilityState === 'visible') cb.current() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearTimeout(timer); clearInterval(poll)
      document.removeEventListener('visibilitychange', onVis)
      void supabase.removeChannel(channel)
    }
  }, [pollMs])
}
