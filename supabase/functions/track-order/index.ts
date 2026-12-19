// Edge Function: track-order (PUBLIK, tanpa JWT)
// Satu-satunya jalan bagi pelanggan membaca status pesanan. Menggunakan service role
// SECARA SERVER-SIDE saja, memanggil fungsi SQL yang hanya mengembalikan field publik.
//
// Deploy: supabase functions deploy track-order --no-verify-jwt
// Env opsional: ALLOWED_ORIGINS="https://USER.github.io,https://domain-anda.com"

// @ts-nocheck — file ini berjalan di runtime Deno (Supabase), bukan di build Vite.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { clientIp, corsHeaders, normalizeToken, pickPublic, rateKey } from '../_shared/token.ts'

const NOT_FOUND = { found: false, message: 'Pesanan tidak ditemukan. Periksa kembali kode lacak Anda.' }

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS') ?? '*')
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
    })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ found: false, message: 'Metode tidak diizinkan' }, 405)

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    )
    const ip = clientIp(req.headers)

    // 1) Rate limit umum: 20 permintaan / menit / IP
    const { data: allowed, error: rlErr } = await supabase.rpc('check_rate_limit', {
      p_key: await rateKey('req', ip), p_max: 20, p_window_seconds: 60,
    })
    if (rlErr) throw rlErr
    if (!allowed) {
      return json({ found: false, message: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' }, 429, { 'Retry-After': '60' })
    }

    // 2) Validasi server-side
    let body: { code?: unknown } = {}
    try { body = await req.json() } catch { /* body kosong */ }
    const token = normalizeToken(body.code)

    let row: Record<string, unknown> | null = null
    if (token) {
      const { data, error } = await supabase.rpc('public_track_lookup', { p_token: token })
      if (error) throw error
      row = data
    }

    if (!row) {
      // 3) Penalti tebakan salah: 10 kali / 15 menit / IP
      const { data: ok } = await supabase.rpc('check_rate_limit', {
        p_key: await rateKey('miss', ip), p_max: 10, p_window_seconds: 900,
      })
      if (!ok) return json({ found: false, message: 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.' }, 429, { 'Retry-After': '900' })
      return json(NOT_FOUND, 404)
    }

    return json({ found: true, order: pickPublic(row) })
  } catch (e) {
    console.error('track-order error', e)
    return json({ found: false, message: 'Terjadi kesalahan server. Coba lagi nanti.' }, 500)
  }
})
