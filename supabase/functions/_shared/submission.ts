// Aturan formulir PKL & lampiran — fungsi murni (tanpa Deno/DOM) agar dipakai
// bersama oleh Edge Function submit-order dan frontend, serta mudah diuji.

export interface PklFieldDef {
  key: string
  label: string
  max: number
}

/** Field teks formulir customer. Semua opsional (boleh kosong). */
export const PKL_FIELDS = [
  { key: 'customer_name', label: 'Nama', max: 120 },
  { key: 'customer_phone', label: 'Nomor WhatsApp', max: 20 },
  { key: 'class_no', label: 'Kelas / No. Absen', max: 40 },
  { key: 'competency', label: 'Kompetensi Keahlian', max: 80 },
  { key: 'nis_nisn', label: 'NIS / NISN', max: 40 },
  { key: 'pkl_place', label: 'Tempat PKL', max: 160 },
  { key: 'pkl_period', label: 'Tanggal PKL (mulai–selesai)', max: 100 },
  { key: 'mentor_teacher', label: 'Guru Pembimbing', max: 120 },
  { key: 'head_of_program', label: 'Kepala Program Keahlian Perhotelan/Kuliner', max: 120 },
  { key: 'principal', label: 'Kepala Sekolah', max: 120 },
  { key: 'vice_principal_curriculum', label: 'Waka Kurikulum', max: 120 },
  { key: 'vice_principal_humas', label: 'Waka Humas', max: 120 },
  { key: 'hrd_name', label: 'Nama HRD Tempat PKL', max: 120 },
  { key: 'training_activity', label: 'Jam dan Kegiatan Selama Training', max: 2000 },
  { key: 'morning_shift_tasks', label: 'Tugas Shift Pagi', max: 1000 },
  { key: 'evening_shift_tasks', label: 'Tugas Shift Sore', max: 1000 },
] as const satisfies readonly PklFieldDef[]

export type PklFieldKey = (typeof PKL_FIELDS)[number]['key']
export type PklTextFields = Record<PklFieldKey, string | null>

export type UploadKind = 'foto_magang' | 'struktur_organisasi'

export const UPLOAD_RULES: Record<UploadKind, {
  label: string
  maxFiles: number
  maxBytes: number
  accept: string
  note: string
}> = {
  foto_magang: {
    label: 'Foto Magang',
    maxFiles: 10,
    maxBytes: 10 * 1024 * 1024,
    accept: 'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/heic,image/heif,image/avif',
    note: 'Hanya gambar (JPG, JPEG, PNG, WEBP, GIF, BMP, HEIC, AVIF). Video tidak diizinkan. Maks. 10 MB per foto, hingga 10 foto.',
  },
  struktur_organisasi: {
    label: 'Struktur Organisasi Hotel',
    maxFiles: 3,
    maxBytes: 10 * 1024 * 1024,
    accept: 'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/heic,image/heif,image/avif,application/pdf',
    note: 'Hanya gambar atau PDF. Video tidak diizinkan. Maks. 10 MB per berkas, hingga 3 berkas.',
  },
}

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif', 'avif'] as const
// Alias MIME yang dikirim sebagian browser/Android untuk gambar & PDF
const IMAGE_MIME = [
  'image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/x-png', 'image/webp', 'image/gif',
  'image/bmp', 'image/x-ms-bmp', 'image/heic', 'image/heif', 'image/avif',
  'image/heic-sequence', 'image/heif-sequence', 'image/avif-sequence',
] as const
const PDF_EXT = ['pdf'] as const
const PDF_MIME = ['application/pdf', 'application/x-pdf', 'application/acrobat', 'application/x-acrobat'] as const
/** Tipe generik yang tidak memberi informasi (MIME kosong/tak dikenal): lolos bila ekstensi dikenal. */
const GENERIC_MIME = ['application/octet-stream', 'binary/octet-stream', 'application/unknown', 'application/zip'] as const
const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'avi', 'mkv', 'webm', '3gp', 'flv', 'wmv', 'mpeg', 'mpg', 'ts'] as const

export function fileExt(name: string): string {
  const base = name.toLowerCase().trim()
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(dot + 1) : ''
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

/**
 * Validasi nama, tipe MIME, dan ukuran berkas.
 * Mengembalikan pesan kesalahan (string) bila tidak valid, atau null bila lolos.
 */
export function checkUpload(name: string, mime: string, size: number, kind: UploadKind): string | null {
  const rule = UPLOAD_RULES[kind]
  const ext = fileExt(name ?? '')
  const type = (mime ?? '').toLowerCase().trim()

  if (!name || !ext) return `Nama berkas tidak valid. Gunakan ekstensi yang sesuai.`
  if (type.startsWith('video/') || type.includes('video') || (VIDEO_EXT as readonly string[]).includes(ext)) {
    return 'Video tidak diizinkan. Gunakan foto/gambar.'
  }
  if (!Number.isFinite(size) || size <= 0) return 'Berkas kosong atau tidak valid.'
  if (size > rule.maxBytes) return `${rule.label} "${name}" melebihi batas ${formatSize(rule.maxBytes)}.`

  const isImage = (IMAGE_EXT as readonly string[]).includes(ext) || (IMAGE_MIME as readonly string[]).includes(type)
  if (!isImage) {
    if (kind === 'foto_magang') {
      return `Foto magang "${name}" harus berupa gambar (JPG, JPEG, PNG, WEBP, dll). PDF dan video tidak diizinkan.`
    }
    if (!(PDF_EXT as readonly string[]).includes(ext) && !(PDF_MIME as readonly string[]).includes(type)) {
      return `Struktur organisasi "${name}" harus berupa gambar atau PDF. Video tidak diizinkan.`
    }
  }

  const allowedExt: readonly string[] = kind === 'foto_magang' ? IMAGE_EXT : [...IMAGE_EXT, ...PDF_EXT]
  const allowedMime: readonly string[] = kind === 'foto_magang' ? IMAGE_MIME : [...IMAGE_MIME, ...PDF_MIME]
  if (!allowedExt.includes(ext)) return `Format berkas "${name}" tidak didukung.`
  // MIME kosong/generik diperbolehkan: jenis asli tetap diperiksa dari byte pertama di server.
  const generic = !type || (GENERIC_MIME as readonly string[]).includes(type) || type === 'application/zip'
  if (!generic && !allowedMime.includes(type)) {
    return `Tipe berkas "${name}" tidak didukung.`
  }
  return null
}

/**
 * Rapikan Nomor WhatsApp Indonesia: simpan selalu diawali 0 (bukan 62 / +62).
 * Prefix 62, +62, atau 8 diubah menjadi 0; simbol spasi/titik/strip dibuang.
 */
export function normalizeWhatsApp(input: string): { ok: true; value: string } | { ok: false; error: string } {
  let digits = input.trim().replace(/[\s().-]/g, '')
  if (digits.startsWith('+')) digits = digits.slice(1)
  if (!/^\d+$/.test(digits)) {
    return { ok: false, error: 'Nomor WhatsApp hanya boleh berisi angka dan diawali 0 (bukan 62 atau +62).' }
  }
  if (digits.startsWith('62')) digits = '0' + digits.slice(2)
  else if (digits.startsWith('8')) digits = '0' + digits
  if (!/^08\d{8,13}$/.test(digits)) {
    return { ok: false, error: 'Nomor WhatsApp harus diawali 0, bukan 62 atau +62 (contoh 081234567890).' }
  }
  return { ok: true, value: digits }
}

/** Filter input Nomor WhatsApp saat diketik/di-paste: hanya angka, prefix 62/+62/8 → 0. */
export function sanitizeWhatsAppInput(input: string): string {
  let digits = input.replace(/\D/g, '')
  // "+62" (plus ikut terbuang menjadi "62") dan "62" diubah menjadi 0
  if (digits.startsWith('62')) digits = '0' + digits.slice(2)
  else if (digits.startsWith('8')) digits = '0' + digits
  return digits
}

/** Validasi payload teks publik. Field tak dikenal diabaikan; kosong menjadi null. */
export function cleanSubmission(input: unknown): { ok: true; data: PklTextFields } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Data formulir tidak valid.' }
  }
  const src = input as Record<string, unknown>
  const out = {} as PklTextFields
  for (const f of PKL_FIELDS) {
    const raw = src[f.key]
    if (raw === null || raw === undefined) { out[f.key as PklFieldKey] = null; continue }
    if (typeof raw !== 'string' && typeof raw !== 'number') {
      return { ok: false, error: `${f.label} tidak valid.` }
    }
    let s = String(raw).trim()
    if (f.key === 'customer_phone' && s) {
      const wa = normalizeWhatsApp(s)
      if (!wa.ok) return wa
      s = wa.value
    }
    if (s.length > f.max) return { ok: false, error: `${f.label} maksimal ${f.max} karakter.` }
    out[f.key as PklFieldKey] = s ? s : null
  }
  return { ok: true, data: out }
}

export type SniffKind = 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'pdf' | 'heic' | 'avif'

/** Deteksi jenis berkas dari beberapa byte pertama (mencegah video yang diberi nama .jpg). */
export function sniffFileKind(bytes: Uint8Array): SniffKind | null {
  const ascii = (start: number, len: number) => {
    if (bytes.length < start + len) return ''
    let s = ''
    for (let i = start; i < start + len; i++) s += String.fromCharCode(bytes[i])
    return s
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png'
  if (bytes.length >= 6) {
    const sig = ascii(0, 6)
    if (sig === 'GIF87a' || sig === 'GIF89a') return 'gif'
  }
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp'
  if (bytes.length >= 2 && ascii(0, 2) === 'BM') return 'bmp'
  if (bytes.length >= 5 && ascii(0, 5) === '%PDF-') return 'pdf'
  // Toleransi BOM (EF BB BF) / spasi di awal berkas yang diunggah sebagai PDF
  if (bytes.length >= 5) {
    let i = 0
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3
    while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++
    if (i + 5 <= bytes.length && ascii(i, 5) === '%PDF-') return 'pdf'
  }
  if (bytes.length >= 12 && ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4).toLowerCase()
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'heic'
    if (['avif', 'avis'].includes(brand)) return 'avif'
  }
  // Tanda tangan lain (mis. MP4/MOV video, TIFF) sengaja tidak dikenali
  return null
}

/** Apakah hasil deteksi byte pertama cocok dengan jenis lampiran yang diminta. */
export function sniffMatchesKind(kind: UploadKind, sniff: SniffKind | null): boolean {
  if (!sniff) return false
  if (sniff === 'pdf') return kind === 'struktur_organisasi'
  return true
}

/** Ringkasan isian yang dihitung di klien (opsional, untuk pesan konfirmasi). */
export function filledCount(data: PklTextFields): number {
  return PKL_FIELDS.reduce((n, f) => n + (data[f.key] ? 1 : 0), 0)
}
