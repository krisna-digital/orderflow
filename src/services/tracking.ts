import { env } from '../lib/env'
import type { PublicOrder } from '../types/db'

export type TrackResult =
  | { kind: 'found'; order: PublicOrder }
  | { kind: 'not_found'; message: string }
  | { kind: 'rate_limited'; message: string }
  | { kind: 'error'; message: string }

/** Satu-satunya akses publik: Edge Function track-order (tanpa akses tabel). */
export async function trackOrder(code: string, signal?: AbortSignal): Promise<TrackResult> {
  try {
    const res = await fetch(`${env.supabaseUrl}/functions/v1/track-order`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        apikey: env.supabaseAnonKey,
        Authorization: `Bearer ${env.supabaseAnonKey}`,
      },
      body: JSON.stringify({ code }),
    })
    const body = (await res.json().catch(() => ({}))) as { found?: boolean; order?: PublicOrder; message?: string }
    if (res.status === 429) return { kind: 'rate_limited', message: body.message ?? 'Terlalu banyak permintaan.' }
    if (res.ok && body.found && body.order) return { kind: 'found', order: body.order }
    if (res.status === 404 || res.status === 400) return { kind: 'not_found', message: body.message ?? 'Pesanan tidak ditemukan.' }
    return { kind: 'error', message: body.message ?? 'Terjadi kesalahan. Coba lagi nanti.' }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return { kind: 'error', message: '' }
    return { kind: 'error', message: 'Tidak dapat terhubung. Periksa koneksi internet Anda.' }
  }
}
