import { PKL_FIELDS, checkUpload, type PklFieldKey, type PklTextFields, type UploadKind } from '../../supabase/functions/_shared/submission'

export { PKL_FIELDS, UPLOAD_RULES, checkUpload, cleanSubmission, filledCount, formatSize, normalizeWhatsApp, sanitizeWhatsAppInput, type PklFieldKey, type PklTextFields, type UploadKind } from '../../supabase/functions/_shared/submission'

export const FIELD_LABEL: Record<PklFieldKey, string> = Object.fromEntries(
  PKL_FIELDS.map((f) => [f.key, f.label]),
) as Record<PklFieldKey, string>

export const FIELD_MAX: Record<PklFieldKey, number> = Object.fromEntries(
  PKL_FIELDS.map((f) => [f.key, f.max]),
) as Record<PklFieldKey, number>

export const FIELD_PLACEHOLDER: Record<PklFieldKey, string> = {
  customer_name: 'Nama lengkap',
  customer_phone: '08xxxxxxxxxx',
  class_no: 'mis. XII PH 1 / 12',
  competency: 'mis. Perhotelan / Kuliner',
  nis_nisn: 'mis. 1234567890',
  pkl_place: 'Nama hotel / tempat PKL',
  pkl_period: 'mis. 1 Juli – 30 September 2026',
  mentor_teacher: 'Nama guru pembimbing',
  head_of_program: 'Nama kepala program keahlian',
  principal: 'Nama kepala sekolah',
  vice_principal_curriculum: 'Nama waka kurikulum',
  vice_principal_humas: 'Nama waka humas',
  hrd_name: 'Nama HRD tempat PKL',
  training_activity: 'mis. Senin–Sabtu, 07.00–15.00: membantu operasional restoran dan front office',
  morning_shift_tasks: 'Kegiatan singkat shift pagi, mis. menyiapkan breakfast & set meja',
  evening_shift_tasks: 'Kegiatan singkat shift sore, mis. menyiapkan dinner & membersihkan area',
}

/** URL publik formulir PKL (HashRouter aman untuk GitHub Pages). */
export function publicFormUrl(origin = window.location.origin): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${origin}${base}#/form`
}

/**
 * Kompres gambar besar di browser sebelum diunggah (khusus gambar yang bisa
 * didekode canvas). PDF, GIF, HEIC/HEIF, dan AVIF dibiarkan apa adanya.
 */
export async function prepareUpload(file: File): Promise<File> {
  const type = file.type.toLowerCase()
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/bmp'].includes(type)) return file
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return file
  try {
    const bmp = await createImageBitmap(file)
    const maxDim = 2000
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) { bmp.close?.(); return file }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84))
    if (!blob) return file
    if (blob.size >= file.size && file.size <= 8 * 1024 * 1024) return file
    const base = file.name.replace(/\.[^.]+$/, '') || 'foto'
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  }
}

/** Validasi satu berkas setelah persiapan kompresi. */
export async function prepareAndCheck(file: File, kind: UploadKind): Promise<{ file: File; error: string | null }> {
  const prepared = await prepareUpload(file)
  return { file: prepared, error: checkUpload(prepared.name, prepared.type, prepared.size, kind) }
}

export function emptyPklText(): PklTextFields {
  return Object.fromEntries(PKL_FIELDS.map((f) => [f.key, null])) as PklTextFields
}
