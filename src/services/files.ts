import { supabase } from '../lib/supabase'
import { safeFileName } from '../lib/format'
import { checkUpload } from '../../supabase/functions/_shared/submission'
import type { Attachment, AttachmentKind } from '../types/db'

const BUCKET = 'order-files'
/** Batas mengikuti aturan lampiran bersama (gambar/PDF, tanpa video). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

export interface UploadFile {
  file: File
  kind: AttachmentKind
}

export async function uploadAttachments(orderId: string, items: UploadFile[]): Promise<{ ok: number; failed: string[] }> {
  let ok = 0
  const failed: string[] = []
  for (const { file, kind } of items) {
    const invalid = checkUpload(file.name, file.type, file.size, kind)
    if (invalid) { failed.push(invalid); continue }
    const path = `${orderId}/${kind}/${crypto.randomUUID()}-${safeFileName(file.name)}`
    const up = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || 'application/octet-stream', upsert: false,
    })
    if (up.error) { failed.push(`${file.name} (${up.error.message})`); continue }
    const ins = await supabase.from('order_attachments').insert({
      order_id: orderId, kind, storage_path: path, file_name: file.name,
      mime_type: file.type || null, size_bytes: file.size,
    })
    if (ins.error) {
      await supabase.storage.from(BUCKET).remove([path])
      failed.push(`${file.name} (${ins.error.message})`)
      continue
    }
    ok++
  }
  return { ok, failed }
}

/** URL bertanda tangan berumur pendek (bucket privat). Tidak dibagikan kepada publik. */
export async function signedUrl(a: Attachment, seconds = 300, download = false): Promise<string> {
  const res = await supabase.storage.from(BUCKET).createSignedUrl(a.storage_path, seconds,
    download ? { download: a.file_name } : undefined)
  if (res.error || !res.data) throw new Error(res.error?.message ?? 'Gagal membuat tautan berkas')
  return res.data.signedUrl
}

export async function deleteAttachment(a: Attachment): Promise<void> {
  const res = await supabase.from('order_attachments').update({ deleted_at: new Date().toISOString() }).eq('id', a.id)
  if (res.error) throw new Error(res.error.message)
}

export const isImage = (a: { mime_type: string | null; file_name: string }): boolean =>
  Boolean(a.mime_type?.startsWith('image/')) || /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif)$/i.test(a.file_name)
