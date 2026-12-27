import { env } from '../lib/env'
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

/** Kirim formulir PKL ke Edge Function publik (payload teks + lampiran multipart). */
export async function submitPublicOrder(payload: PklTextFields, uploads: SubmitUpload[]): Promise<SubmitResult> {
  const form = new FormData()
  form.append('payload', JSON.stringify(payload))
  for (const { file, kind } of uploads) form.append(kind, file, file.name)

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

  const body = (await res.json().catch(() => ({}))) as Partial<SubmitResult> & { ok?: boolean; message?: string }
  if (!res.ok || !body.ok || !body.order_code || !body.tracking_token) {
    throw new SubmitError(body.message ?? 'Gagal mengirim formulir. Coba lagi nanti.', res.status)
  }
  return {
    order_code: body.order_code,
    tracking_token: body.tracking_token,
    attachments: Number(body.attachments ?? 0),
  }
}
