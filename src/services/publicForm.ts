import { env } from '../lib/env'
import { safeFileName } from '../lib/format'
import type { PklTextFields, UploadKind } from '../lib/pkl'

export interface SubmitUpload {
  file: File
  kind: UploadKind
}

export interface SubmitResult {
  order_code: string
  tracking_token: string
  attachments: number
}

export class SubmitError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Urai pesan kesalahan dari respons Edge Function (JSON atau teks gateway). */
function errorMessage(bodyText: string, json: { message?: string } | null): string | null {
  if (json && typeof json.message === 'string' && json.message.trim()) return json.message
  const text = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

/** Kirim formulir PKL ke Edge Function publik (payload teks + lampiran multipart). */
export async function submitPublicOrder(payload: PklTextFields, uploads: SubmitUpload[]): Promise<SubmitResult> {
  const form = new FormData()
  form.append('payload', JSON.stringify(payload))
  for (const { file, kind } of uploads) {
    // Nama berkas aman: karakter non-ASCII/aneh diganti agar tidak ditolak storage
    form.append(kind, file, safeFileName(file.name) || 'lampiran')
  }

  let res: Response
  try {
    res = await fetch(`${env.supabaseUrl}/functions/v1/submit-order`, {
      method: 'POST',
      headers: { apikey: env.supabaseAnonKey, Authorization: `Bearer ${env.supabaseAnonKey}` },
      body: form,
    })
  } catch {
    throw new SubmitError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.', 0)
  }

  const text = await res.text().catch(() => '')
  type Body = Partial<SubmitResult> & { ok?: boolean; message?: string }
  let body: Body | null = null
  try { body = text ? (JSON.parse(text) as Body) : null } catch { body = null }

  if (!res.ok || !body?.ok || !body.order_code || !body.tracking_token) {
    const serverMsg = errorMessage(text, body)
    const status = res.status
    let message: string
    if (status === 413) message = 'Lampiran terlalu besar untuk dikirim sekaligus. Kurangi ukuran/jumlah lampiran lalu coba lagi.'
    else if (status === 404) message = 'Layanan formulir belum tersedia di server (Edge Function submit-order belum di-deploy). Hubungi pengelola.'
    else if (status === 401 || status === 403) message = serverMsg ?? 'Server menolak pengiriman. Hubungi pengelola formulir.'
    else message = serverMsg ?? `Gagal mengirim formulir (kode ${status}). Coba lagi nanti.`
    throw new SubmitError(message, status)
  }
  return {
    order_code: body.order_code,
    tracking_token: body.tracking_token,
    attachments: Number(body.attachments ?? 0),
  }
}
