import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS, fetchCategories, fetchSettings } from '../services/settings'
import { useAuth } from './useAuth'
import type { AppSettingsMap, Category } from '../types/db'

interface AppData {
  settings: AppSettingsMap
  categories: Category[]
  ready: boolean
  refresh: () => Promise<void>
}

const Ctx = createContext<AppData | null>(null)

/** Pengaturan + kategori, dimuat sekali setelah admin login. */
export function AppDataProvider({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth()
  const [settings, setSettings] = useState<AppSettingsMap>(DEFAULT_SETTINGS)
  const [categories, setCategories] = useState<Category[]>([])
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    const [s, c] = await Promise.all([fetchSettings(), fetchCategories()])
    setSettings(s); setCategories(c); setReady(true)
  }, [])

  useEffect(() => {
    if (isAdmin) void refresh().catch(() => setReady(true))
  }, [isAdmin, refresh])

  return <Ctx.Provider value={{ settings, categories, ready, refresh }}>{children}</Ctx.Provider>
}

export function useAppData(): AppData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAppData harus di dalam AppDataProvider')
  return v
}
