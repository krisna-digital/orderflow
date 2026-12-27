import { supabase } from '../lib/supabase'
import { safeFileName } from '../lib/format'
import type { AppSettingsMap } from '../types/db'

export const DEFAULT_SETTINGS: AppSettingsMap = {
  business: { name: 'KRISNA DIGITAL', address: '', whatsapp: '', logo_path: '' },
  general: { timezone: 'Asia/Makassar', default_eta_days: 2 },
  order_number: { prefix: 'KD' },
  receipt: { default_format: '80mm', footer: 'Simpan nomor antrean ini untuk mengecek status laporan PKL Anda.' },
}

export async function fetchSettings(): Promise<AppSettingsMap> {
  const res = await supabase.from('app_settings').select('key, value')
  if (res.error) throw new Error(res.error.message)
  const out: AppSettingsMap = structuredClone(DEFAULT_SETTINGS)
  for (const r of res.data ?? []) {
    const k = r.key as keyof AppSettingsMap
    if (k in out) (out as unknown as Record<string, unknown>)[k] = { ...out[k], ...(r.value as object) }
  }
  return out
}

export async function saveSetting<K extends keyof AppSettingsMap>(key: K, value: AppSettingsMap[K]): Promise<void> {
  const res = await supabase.from('app_settings').upsert({ key, value }, { onConflict: 'key' })
  if (res.error) throw new Error(res.error.message)
}

export async function uploadLogo(file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) throw new Error('Ukuran logo maksimal 2 MB')
  if (!file.type.startsWith('image/')) throw new Error('Berkas logo harus berupa gambar')
  const path = `logo/${Date.now()}-${safeFileName(file.name)}`
  const up = await supabase.storage.from('branding').upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) throw new Error(up.error.message)
  return path
}

export const logoUrl = (path: string | undefined): string =>
  path ? supabase.storage.from('branding').getPublicUrl(path).data.publicUrl : ''

/** Ekspor cadangan seluruh data (JSON). Dijalankan dengan sesi admin sehingga RLS tetap berlaku. */
export async function exportBackup(): Promise<Record<string, unknown[]>> {
  const tables = ['app_settings', 'orders', 'order_status_logs',
    'order_priority_logs', 'order_attachments', 'tracking_tokens'] as const
  const out: Record<string, unknown[]> = {}
  for (const t of tables) {
    const rows: unknown[] = []
    for (let from = 0; ; from += 1000) {
      const res = await supabase.from(t).select('*').range(from, from + 999)
      if (res.error) throw new Error(`${t}: ${res.error.message}`)
      rows.push(...(res.data ?? []))
      if (!res.data || res.data.length < 1000) break
    }
    out[t] = rows
  }
  return out
}
