import { useEffect } from 'react'
import Lenis from 'lenis'

/** Smooth scrolling (Lenis) untuk halaman panjang. Nonaktif bila pengguna memilih reduced motion. */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const lenis = new Lenis({ duration: 1.0, smoothWheel: true, autoRaf: true })
    return () => lenis.destroy()
  }, [])
  return null
}
