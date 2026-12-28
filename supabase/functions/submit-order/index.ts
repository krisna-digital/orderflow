// Edge Function: submit-order (PUBLIK, tanpa JWT)
// Satu-satunya jalan bagi siswa mengirim formulir Laporan PKL + lampiran.
// Service role hanya dipakai di server; validasi teks, jenis berkas (gambar/PDF,
// video ditolak), ukuran, dan rate limit dilakukan sebelum menyentuh database.
//
// Deploy: supabase functions deploy submit-order --no-verify-jwt
// Env opsional: ALLOWED_ORIGINS="https://USER.github.io,https://domain-anda.com"

// @ts-nocheck — berjalan di runtime Deno (Supabase), bukan di build Vite.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { clientIp, corsHeaders, rateKey } from '../_shared/token.ts'
import {
  UPLOAD_RULES, checkUpload, cleanSubmission, fileExt, formatSize, sniffFileKind, sniffMatchesKind,
} from '../_shared/submission.ts'

const BUCKET = 'order-files'

/** Content-Type untuk storage: browser kadang mengirim MIME generik/kosong. */
function contentTypeFor(file: File): string {
  const t = (file.type || '').toLowerCase().trim()
  if (t && t !== 'application/octet-stream' && !t.includes('octet-stream') && t !== 'application/unknown') return t
  const ext = fileExt(file.name)
  if (ext === 'pdf') return 'application/pdf'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'gif') return 'image/gif'
  if (ext === 'bmp') return 'image/bmp'
  if (ext === 'heic') return 'image/heic'
  if (ext === 'heif') return 'image/heif'
  if (ext === 'avif') return 'image/avif'
  return t || 'application/octet-stream'
}

function safeFileName(name: string): string {
  const dot = name.lastIndexOf('.')
  const base = (dot > 0 ? name.slice(0, dot) : name).normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'file'
  const ext = dot > 0 ? name.slice(dot + 1).replace(/[^\w]/g, '').slice(0, 8) : ''
  return ext ? `${base}.${ext}` : base
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS') ?? '*')
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
    })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ ok: false, message: 'Metode tidak diizinkan' }, 405)

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    )
    const ip = clientIp(req.headers)

    // 1) Rate limit: 6 pengiriman / 10 menit / IP (IP di-hash)
    const { data: allowed, error: rlErr } = await supabase.rpc('check_rate_limit', {
      p_key: await rateKey('submit', ip), p_max: 6, p_window_seconds: 600,
    })
    if (rlErr) throw rlErr
    if (!allowed) {
      return json({ ok: false, message: 'Terlalu banyak pengiriman. Coba lagi beberapa menit lagi.' }, 429, { 'Retry-After': '600' })
    }

    // 2) Ambil payload multipart
    let form: FormData
    try { form = await req.formData() } catch { return json({ ok: false, message: 'Format data tidak valid.' }, 400) }
    const rawPayload = form.get('payload')
    let parsed: unknown = {}
    try { parsed = JSON.parse(typeof rawPayload === 'string' && rawPayload ? rawPayload : '{}') } catch {
      return json({ ok: false, message: 'Data formulir tidak valid.' }, 400)
    }
    const clean = cleanSubmission(parsed)
    if (!clean.ok) return json({ ok: false, message: clean.error }, 400)

    // 3) Validasi lampiran (jenis, ukuran, jumlah, dan isi byte pertama)
    const pending: { kind: string; file: File }[] = []
    for (const kind of Object.keys(UPLOAD_RULES) as (keyof typeof UPLOAD_RULES)[]) {
      const rule = UPLOAD_RULES[kind]
      const entries = form.getAll(kind)
      if (entries.length > rule.maxFiles) {
        return json({ ok: false, message: `${rule.label} maksimal ${rule.maxFiles} berkas.` }, 400)
      }
      for (const entry of entries) {
        if (typeof entry === 'string') {
          return json({ ok: false, message: `Lampiran ${rule.label} tidak valid.` }, 400)
        }
        const file = entry as File
        // Nama berkas: sebagian browser mengirim path lengkap atau nama kosong
        const fileName = (file.name || '').split(/[\\/]/).pop() || ''
        if (!fileName) return json({ ok: false, message: `Lampiran ${rule.label} tidak valid.` }, 400)
        const err = checkUpload(fileName, file.type, file.size, kind)
        if (err) return json({ ok: false, message: err }, 400)
        const head = new Uint8Array(await file.slice(0, 32).arrayBuffer())
        const sniff = sniffFileKind(head)
        if (!sniffMatchesKind(kind, sniff)) {
          console.error('submit-order sniff', fileName, file.type, kind, sniff)
          return json({
            ok: false,
            message: kind === 'foto_magang'
              ? `"${fileName}" bukan gambar yang valid. Video dan format lain tidak diizinkan.`
              : `"${fileName}" bukan gambar atau PDF yang valid. Video tidak diizinkan.`,
          }, 400)
        }
        pending.push({ kind, file: new File([file], fileName, { type: file.type || '' }) })
      }
    }

    const totalBytes = pending.reduce((n, f) => n + f.file.size, 0)
    if (totalBytes > 40 * 1024 * 1024) {
      return json({ ok: false, message: `Total ukuran lampiran melebihi ${formatSize(40 * 1024 * 1024)}.` }, 400)
    }

    // 4) Buat antrean (nomor order & token lacak)
    const { data: created, error: cErr } = await supabase.rpc('create_public_order', { p: clean.data })
    if (cErr) throw cErr
    const order = created as { id?: string; order_code?: string; tracking_token?: string } | null
    if (!order?.id || !order.order_code || !order.tracking_token) throw new Error('Respons pembuatan antrean tidak lengkap')

    // 5) Unggah lampiran; bila gagal, batalkan antrean agar tidak ada data yatim
    const uploaded: string[] = []
    try {
      for (const { kind, file } of pending) {
        const path = `${order.id}/${kind}/${crypto.randomUUID()}-${safeFileName(file.name)}`
        const body = await file.arrayBuffer()
        const up = await supabase.storage.from(BUCKET).upload(path, body, {
          contentType: contentTypeFor(file), upsert: false,
        })
        if (up.error) {
          console.error('submit-order upload storage', file.name, up.error)
          throw up.error
        }
        uploaded.push(path)
        const ins = await supabase.from('order_attachments').insert({
          order_id: order.id, kind, storage_path: path, file_name: file.name,
          mime_type: contentTypeFor(file), size_bytes: file.size,
        })
        if (ins.error) {
          console.error('submit-order insert attachment', file.name, ins.error)
          throw ins.error
        }
      }
    } catch (e) {
      if (uploaded.length) {
        try { await supabase.storage.from(BUCKET).remove(uploaded) } catch { /* upaya terbaik */ }
      }
      try { await supabase.rpc('discard_public_order', { p_order_id: order.id }) } catch { /* upaya terbaik */ }
      console.error('submit-order upload', e)
      const detail = (e as { message?: string } | null)?.message
      return json({
        ok: false,
        message: detail ? `Gagal mengunggah lampiran: ${detail}` : 'Gagal mengunggah lampiran. Silakan coba lagi.',
      }, 500)
    }

    return json({
      ok: true,
      order_code: order.order_code,
      tracking_token: order.tracking_token,
      attachments: pending.length,
    })
  } catch (e) {
    console.error('submit-order error', e)
    return json({ ok: false, message: 'Terjadi kesalahan server. Coba lagi nanti.' }, 500)
  }
})
