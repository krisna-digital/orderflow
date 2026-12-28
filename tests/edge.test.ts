import { describe, it, expect } from 'vitest'
import { normalizeToken, pickPublic, corsHeaders, rateKey, clientIp } from '../supabase/functions/_shared/token'
import {
  UPLOAD_RULES, checkUpload, cleanSubmission, filledCount, normalizeWhatsApp, sniffFileKind, sniffMatchesKind,
} from '../supabase/functions/_shared/submission'

describe('track-order: validasi token server-side', () => {
  it('menormalkan huruf kecil, spasi, dan tanpa tanda hubung', () => {
    expect(normalizeToken('ab12-cd34-ef56-0a1b')).toBe('AB12-CD34-EF56-0A1B')
    expect(normalizeToken(' ab12 cd34 ef56 0a1b ')).toBe('AB12-CD34-EF56-0A1B')
    expect(normalizeToken('AB12CD34EF560A1B')).toBe('AB12-CD34-EF56-0A1B')
  })
  it('menolak input tidak valid (termasuk nomor order yang mudah ditebak & injeksi)', () => {
    for (const bad of ['', 'KD-261218-001', 'ZZZZ-ZZZZ-ZZZZ-ZZZZ', "' or 1=1 --", 'AB12-CD34', 'A'.repeat(500), null, undefined, 123, {}]) {
      expect(normalizeToken(bad as unknown)).toBeNull()
    }
  })
})

describe('track-order: payload publik', () => {
  it('membuang semua field non-publik walaupun ikut terkirim', () => {
    const out = pickPublic({
      order_code: 'KD-1', job_name: 'J', received_at: 'x', status: 'waiting', estimated_completion: null,
      completed_at: null, cancelled_at: null,
      history: [{ status: 'waiting', at: 't', reason: 'RAHASIA' }],
      shop: { name: 'S', whatsapp: '62', secret: 'x' },
      customer_phone: '0812', price: 1000, down_payment: 1, admin_notes: 'n', hold_reason: 'r', storage_path: 'p',
    })
    const s = JSON.stringify(out)
    for (const leak of ['0812', 'price', 'down_payment', 'admin_notes', 'hold_reason', 'storage_path', 'RAHASIA', 'secret']) {
      expect(s).not.toContain(leak)
    }
    expect(out.order_code).toBe('KD-1')
  })
})

describe('track-order: utilitas', () => {
  it('rate key stabil, ter-hash, dan tidak memuat IP mentah', async () => {
    const a = await rateKey('req', '203.0.113.9')
    expect(a).toBe(await rateKey('req', '203.0.113.9'))
    expect(a).not.toBe(await rateKey('req', '203.0.113.10'))
    expect(a).not.toContain('203.0.113.9')
  })
  it('mengambil IP dari x-forwarded-for pertama', () => {
    const h = new Headers({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' })
    expect(clientIp(h)).toBe('1.2.3.4')
  })
  it('CORS hanya mengizinkan origin terdaftar', () => {
    const c = corsHeaders('https://evil.com', 'https://krisna.github.io')
    expect(c['Access-Control-Allow-Origin']).toBe('https://krisna.github.io')
    expect(corsHeaders('https://krisna.github.io', 'https://krisna.github.io')['Access-Control-Allow-Origin']).toBe('https://krisna.github.io')
    expect(corsHeaders('https://x.com', '*')['Access-Control-Allow-Origin']).toBe('*')
  })
})

const asciiBytes = (s: string) => new TextEncoder().encode(s)
const concat = (...parts: (Uint8Array | number[])[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}

describe('submit-order: validasi lampiran (gambar/PDF, video ditolak)', () => {
  it('menerima semua format gambar yang diumumkan untuk foto magang', () => {
    const cases = [
      ['foto.jpg', 'image/jpeg'], ['foto.jpeg', 'image/jpeg'], ['foto.png', 'image/png'],
      ['foto.webp', 'image/webp'], ['foto.gif', 'image/gif'], ['foto.bmp', 'image/bmp'],
      ['foto.heic', 'image/heic'], ['foto.heif', 'image/heif'], ['foto.avif', 'image/avif'],
      ['FOTO.JPG', ''], // MIME kosong dari sebagian browser tetap lolos berdasarkan ekstensi
    ] as const
    for (const [name, mime] of cases) expect(checkUpload(name, mime, 1024, 'foto_magang')).toBeNull()
  })

  it('foto magang menolak PDF; struktur organisasi menerima gambar atau PDF', () => {
    expect(checkUpload('dok.pdf', 'application/pdf', 1024, 'foto_magang')).toMatch(/gambar/i)
    expect(checkUpload('dok.pdf', 'application/pdf', 1024, 'struktur_organisasi')).toBeNull()
    expect(checkUpload('foto.png', 'image/png', 1024, 'struktur_organisasi')).toBeNull()
  })

  it('menolak video lewat MIME maupun ekstensi (termasuk yang menyamar sebagai gambar)', () => {
    for (const [name, mime] of [
      ['klip.mp4', 'video/mp4'], ['klip.mov', 'video/quicktime'], ['klip.webm', 'video/webm'],
      ['klip.jpg', 'video/mp4'], ['klip.mp4', 'image/jpeg'], ['klip.mkv', 'application/octet-stream'],
      ['klip.jpg', 'video/quicktime'],
    ] as const) {
      expect(checkUpload(name, mime, 1024, 'foto_magang')).toMatch(/Video tidak diizinkan/)
      expect(checkUpload(name, mime, 1024, 'struktur_organisasi')).toMatch(/Video tidak diizinkan/)
    }
  })

  it('menolak ukuran berlebih, berkas kosong, tanpa ekstensi, dan format tak didukung', () => {
    const max = UPLOAD_RULES.foto_magang.maxBytes
    expect(checkUpload('besar.jpg', 'image/jpeg', max + 1, 'foto_magang')).toMatch(/melebihi batas/)
    expect(checkUpload('kosong.jpg', 'image/jpeg', 0, 'foto_magang')).toMatch(/kosong/)
    expect(checkUpload('tanpaext', 'image/jpeg', 10, 'foto_magang')).toMatch(/tidak valid/)
    expect(checkUpload('dokumen.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10, 'struktur_organisasi')).toMatch(/gambar atau PDF/)
    expect(checkUpload('aneh.jpg', 'application/x-msdownload', 10, 'foto_magang')).toMatch(/tidak didukung/)
  })

  it('menerima PDF/gambar dengan MIME generik dari browser HP (octet-stream, MIME kosong)', () => {
    // Sebagian browser Android mengirim "application/octet-stream" untuk PDF/gambar
    for (const [name, mime] of [
      ['struktur.pdf', 'application/octet-stream'], ['struktur.pdf', ''], ['struktur.pdf', 'application/zip'],
      ['foto.jpg', 'application/octet-stream'], ['foto.png', ''], ['foto.jpeg', 'binary/octet-stream'],
      ['struktur.pdf', 'application/x-pdf'],
    ] as const) {
      expect(checkUpload(name, mime, 1024, name.startsWith('struktur') ? 'struktur_organisasi' : 'foto_magang')).toBeNull()
    }
    // Ekstensi berbahaya tetap ditolak walau MIME-nya generik
    expect(checkUpload('klip.mp4', 'application/octet-stream', 1024, 'foto_magang')).toMatch(/Video tidak diizinkan/)
    expect(checkUpload('skrip.exe', 'application/octet-stream', 1024, 'struktur_organisasi')).toMatch(/gambar atau PDF/)
    // PDF tetap tidak boleh masuk Foto Magang
    expect(checkUpload('dok.pdf', 'application/octet-stream', 1024, 'foto_magang')).toMatch(/gambar/i)
  })
})

describe('submit-order: deteksi isi berkas (magic bytes)', () => {
  const head = (s: string) => asciiBytes(s)
  it('mengenali tanda tangan gambar dan PDF umum', () => {
    expect(sniffFileKind(concat([0xff, 0xd8, 0xff, 0xe0], [0, 0]))).toBe('jpeg')
    expect(sniffFileKind(concat([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a], [0, 0]))).toBe('png')
    expect(sniffFileKind(head('GIF89a1234'))).toBe('gif')
    expect(sniffFileKind(head('RIFF\x00\x00\x00\x00WEBP'))).toBe('webp')
    expect(sniffFileKind(head('BM123456'))).toBe('bmp')
    expect(sniffFileKind(head('%PDF-1.7'))).toBe('pdf')
    expect(sniffFileKind(concat([0xef, 0xbb, 0xbf], head('%PDF-1.4')))).toBe('pdf')
    expect(sniffFileKind(head('  \r\n%PDF-1.5'))).toBe('pdf')
    expect(sniffFileKind(concat([0, 0, 0, 0x18], head('ftypheic')))).toBe('heic')
    expect(sniffFileKind(concat([0, 0, 0, 0x1c], head('ftypavif')))).toBe('avif')
  })

  it('tidak menganggap video MP4/MOV sebagai gambar', () => {
    expect(sniffFileKind(concat([0, 0, 0, 0x18], head('ftypisom')))).toBeNull()
    expect(sniffFileKind(concat([0, 0, 0, 0x14], head('ftypqt  ')))).toBeNull()
    expect(sniffFileKind(head('bukan berkas gambar'))).toBeNull()
    expect(sniffFileKind(new Uint8Array())).toBeNull()
  })

  it('PDF hanya cocok untuk struktur organisasi, gambar cocok untuk keduanya', () => {
    expect(sniffMatchesKind('struktur_organisasi', 'pdf')).toBe(true)
    expect(sniffMatchesKind('foto_magang', 'pdf')).toBe(false)
    expect(sniffMatchesKind('foto_magang', 'jpeg')).toBe(true)
    expect(sniffMatchesKind('struktur_organisasi', 'png')).toBe(true)
    expect(sniffMatchesKind('foto_magang', null)).toBe(false)
    expect(sniffMatchesKind('struktur_organisasi', null)).toBe(false)
  })
})

describe('submit-order: payload teks formulir PKL (semua opsional)', () => {
  it('mengosongkan field kosong menjadi null, memangkas spasi, dan mengabaikan field asing', () => {
    const r = cleanSubmission({
      customer_name: '  Siti  ', class_no: '', pkl_place: '   ', training_activity: 'Shift pagi\nShift sore',
      nis_nisn: 12345, job_name: 'Diabaikan', price: 999, __proto__: 'x',
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.customer_name).toBe('Siti')
    expect(r.data.class_no).toBeNull()
    expect(r.data.pkl_place).toBeNull()
    expect(r.data.training_activity).toBe('Shift pagi\nShift sore')
    expect(r.data.nis_nisn).toBe('12345')
    expect(Object.keys(r.data)).toHaveLength(16)
    expect('job_name' in r.data).toBe(false)
    expect('price' in r.data).toBe(false)
  })

  it('Nomor WhatsApp dinormalkan selalu diawali 0 (bukan 62 atau +62)', () => {
    expect(normalizeWhatsApp('081234567890')).toEqual({ ok: true, value: '081234567890' })
    expect(normalizeWhatsApp('+62 812-3456-7890')).toEqual({ ok: true, value: '081234567890' })
    expect(normalizeWhatsApp('6281234567890')).toEqual({ ok: true, value: '081234567890' })
    expect(normalizeWhatsApp('0812.3456.7890')).toEqual({ ok: true, value: '081234567890' })
    expect(normalizeWhatsApp('81234567890')).toEqual({ ok: true, value: '081234567890' })

    for (const bad of ['', '+62', '12345', '0812abc', '0812', '0212345678', '0812345678901234567890']) {
      expect(normalizeWhatsApp(bad).ok).toBe(false)
    }

    const r = cleanSubmission({ customer_phone: ' +62 812-3456-7890 ' })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.customer_phone).toBe('081234567890')

    const empty = cleanSubmission({ customer_phone: '   ' })
    expect(empty.ok).toBe(true)
    if (empty.ok) expect(empty.data.customer_phone).toBeNull()

    const invalid = cleanSubmission({ customer_phone: '62812' })
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.error).toMatch(/diawali 0/)
  })

  it('menerima objek kosong tanpa isian dan menolak null/array/primitif', () => {
    const a = cleanSubmission({})
    expect(a.ok).toBe(true)
    if (a.ok) expect(filledCount(a.data)).toBe(0)
    expect(cleanSubmission(null).ok).toBe(false)
    expect(cleanSubmission([]).ok).toBe(false)
    expect(cleanSubmission('x').ok).toBe(false)
    expect(cleanSubmission(12).ok).toBe(false)
  })

  it('menolak tipe salah, nilai terlalu panjang, array, dan input non-objek', () => {
    expect(cleanSubmission([]).ok).toBe(false)
    expect(cleanSubmission('x').ok).toBe(false)
    expect(cleanSubmission(12).ok).toBe(false)
    expect(cleanSubmission({ customer_name: { a: 1 } }).ok).toBe(false)
    expect(cleanSubmission({ customer_name: ['Siti'] }).ok).toBe(false)
    const tooLong = cleanSubmission({ customer_name: 'a'.repeat(121) })
    expect(tooLong.ok).toBe(false)
    if (!tooLong.ok) expect(tooLong.error).toMatch(/Nama maksimal 120/)
  })
})
