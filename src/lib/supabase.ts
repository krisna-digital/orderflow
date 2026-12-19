import { createClient } from '@supabase/supabase-js'
import { env } from './env'

// Hanya anon key di browser. Service role key TIDAK PERNAH dipakai di frontend.
// Sesi auth disimpan oleh supabase-js (token sesi saja); data pesanan tidak disimpan di localStorage.
export const supabase = createClient(
  env.supabaseUrl || 'https://not-configured.invalid',
  env.supabaseAnonKey || 'not-configured',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } },
)

export function errMsg(e: unknown): string {
  if (!e) return 'Terjadi kesalahan'
  if (typeof e === 'string') return e
  const x = e as { message?: string; details?: string }
  const m = x.message ?? 'Terjadi kesalahan'
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
  if (/JWT expired/i.test(m)) return 'Sesi berakhir. Silakan login kembali.'
  return m
}
