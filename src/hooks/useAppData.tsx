import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS, fetchSettings } from '../services/settings'
import { useAuth } from './useAuth'
import type { AppSettingsMap } from '../types/db'

interface AppData {
  settings: AppSettingsMap
  ready: boolean
  refresh: () => Promise<void>
}

const Ctx = createContext<AppData | null>(null)

/** Pengaturan aplikasi, dimuat setelah admin login. */
export function AppDataProvider({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth()
  const [settings, setSettings] = useState<AppSettingsMap>(DEFAULT_SETTINGS)
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    const s = await fetchSettings()
    setSettings(s); setReady(true)
  }, [])

  useEffect(() => {
    if (isAdmin) void refresh().catch(() => setReady(true))
  }, [isAdmin, refresh])

  return <Ctx.Provider value={{ settings, ready, refresh }}>{children}</Ctx.Provider>
}

export function useAppData(): AppData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAppData harus di dalam AppDataProvider')
  return v
}
