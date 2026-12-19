import { useCallback, useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'
const KEY = 'kof-theme' // hanya preferensi tema; bukan data sensitif

function current(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#111418' : '#2563eb')
  }, [theme])
  const set = useCallback((t: Theme) => {
    try { localStorage.setItem(KEY, t) } catch { /* abaikan */ }
    setTheme(t)
  }, [])
  const toggle = useCallback(() => set(theme === 'dark' ? 'light' : 'dark'), [set, theme])
  return { theme, setTheme: set, toggle }
}
