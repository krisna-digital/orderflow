// Fungsi murni (tanpa dependensi Deno) agar dapat diuji dengan Vitest.

const TOKEN_RE = /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/

/** Normalisasi input pelanggan: huruf besar, buang spasi/tanda hubung, susun ulang XXXX-XXXX-XXXX-XXXX. */
export function normalizeToken(input: unknown): string | null {
  if (typeof input !== 'string') return null
  if (input.length > 64) return null
  const raw = input.toUpperCase().replace(/[\s-]/g, '')
  if (!/^[0-9A-F]{16}$/.test(raw)) return null
  const t = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`
  return TOKEN_RE.test(t) ? t : null
}

/** Ambil IP klien dari header proxy standar. */
export function clientIp(headers: { get(name: string): string | null }): string {
  const xff = headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return headers.get('cf-connecting-ip') ?? headers.get('x-real-ip') ?? 'unknown'
}

/** Kunci rate limit: hash SHA-256 dari IP (IP mentah tidak disimpan). */
export async function rateKey(prefix: string, ip: string): Promise<string> {
  const data = new TextEncoder().encode(`krisna-order-flow:${ip}`)
  const buf = await crypto.subtle.digest('SHA-256', data)
  const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${prefix}:${hex.slice(0, 32)}`
}

/** Header CORS: hanya origin yang diizinkan (ALLOWED_ORIGINS dipisah koma; '*' = semua). */
export function corsHeaders(origin: string | null, allowed: string): Record<string, string> {
  const list = allowed.split(',').map((s) => s.trim()).filter(Boolean)
  const ok = list.includes('*') || (origin !== null && list.includes(origin))
  return {
    'Access-Control-Allow-Origin': ok ? (list.includes('*') ? '*' : (origin as string)) : (list[0] ?? 'null'),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

/** Pastikan payload publik hanya berisi field yang diizinkan (defense in depth di atas fungsi SQL). */
const PUBLIC_KEYS = [
  'order_code', 'job_name', 'received_at', 'status', 'estimated_completion',
  'completed_at', 'cancelled_at', 'history', 'shop',
] as const

export function pickPublic(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of PUBLIC_KEYS) out[k] = row[k] ?? null
  const history = Array.isArray(row.history) ? row.history : []
  out.history = history.map((h) => {
    const x = h as Record<string, unknown>
    return { status: x.status, at: x.at }
  })
  const shop = (row.shop ?? {}) as Record<string, unknown>
  out.shop = { name: shop.name ?? 'KRISNA DIGITAL', whatsapp: shop.whatsapp ?? '' }
  return out
}
