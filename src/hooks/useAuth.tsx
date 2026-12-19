import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { isConfigured } from '../lib/env'

interface AuthCtx {
  session: Session | null
  isAdmin: boolean
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(isConfigured)

  async function checkAdmin(s: Session | null): Promise<boolean> {
    if (!s) return false
    const { data, error } = await supabase.rpc('is_admin')
    return !error && data === true
  }

  useEffect(() => {
    if (!isConfigured) return
    let alive = true
    void supabase.auth.getSession().then(async ({ data }) => {
      const ok = await checkAdmin(data.session)
      if (!alive) return
      setSession(data.session); setIsAdmin(ok); setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      // jangan memanggil supabase di dalam callback secara sinkron: tunda satu tick
      setTimeout(() => {
        void checkAdmin(s).then((ok) => { if (alive) { setSession(s); setIsAdmin(ok); setLoading(false) } })
      }, 0)
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [])

  const value: AuthCtx = {
    session, isAdmin, loading,
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email atau password salah' : error.message)
    },
    async signOut() { await supabase.auth.signOut() },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth harus di dalam AuthProvider')
  return v
}
