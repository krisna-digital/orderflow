import { describe, it, expect } from 'vitest'
import { compareFifo } from '../src/lib/queue'
import { canTransition, buildPublicTimeline, TRANSITIONS } from '../src/lib/status'
import { computeTotals, parseRupiah } from '../src/lib/money'
import { normalizePhone, waLink } from '../src/lib/whatsapp'
import { sanitizeSearch, safeFileName, deadlineInfo } from '../src/lib/format'
import { rangeBounds, reportMatrix, formMatrix, formTxt, FORM_HEAD } from '../src/services/reports'
import type { OrderRow } from '../src/types/db'

const o = (priority: 'normal' | 'urgent' | 'very_urgent', t: string, seq: number) => ({ priority, received_at: t, seq })

describe('FIFO comparator (cermin DB)', () => {
  it('urut received_at, lalu seq, prioritas lebih dulu; deadline tidak berpengaruh', () => {
    const list = [o('normal', '2026-01-02T00:00:00Z', 2), o('normal', '2026-01-01T00:00:00Z', 5), o('normal', '2026-01-01T00:00:00Z', 3), o('urgent', '2026-01-03T00:00:00Z', 9)]
    expect([...list].sort(compareFifo).map((x) => x.seq)).toEqual([9, 3, 5, 2])
  })
})
describe('status', () => {
  it('transisi valid/invalid', () => {
    expect(canTransition('waiting', 'processing')).toBe(true)
    expect(canTransition('waiting', 'completed')).toBe(false)
    expect(canTransition('on_hold', 'waiting')).toBe(true)
    expect(TRANSITIONS.completed).toEqual([])
    expect(TRANSITIONS.cancelled).toEqual([])
  })
  it('timeline publik: processing -> 2 langkah done, current processing', () => {
    const t = buildPublicTimeline({ status: 'processing', received_at: 'a', history: [{ status: 'waiting', at: 'a' }, { status: 'processing', at: 'b' }] })
    expect(t.map((s) => s.state)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming'])
  })
  it('timeline publik: completed semua done; on_hold tetap di langkah terakhir', () => {
    const done = buildPublicTimeline({ status: 'completed', received_at: 'a', history: [] })
    expect(done.every((s) => s.state === 'done')).toBe(true)
    const hold = buildPublicTimeline({ status: 'on_hold', received_at: 'a', history: [{ status: 'processing', at: 'b' }, { status: 'on_hold', at: 'c' }] })
    expect(hold.find((s) => s.state === 'current')?.key).toBe('processing')
  })
})
describe('uang', () => {
  it('hitung total, sisa, status', () => {
    expect(computeTotals(200000, 20000, 50000)).toMatchObject({ total: 180000, balance: 130000, status: 'partial', valid: true })
    expect(computeTotals(100, 0, 100).status).toBe('paid')
    expect(computeTotals(100, 200, 0).valid).toBe(false)
    expect(computeTotals(100, 0, 150).valid).toBe(false)
    expect(computeTotals(0, 0, 0).status).toBe('unpaid')
  })
  it('parse rupiah', () => { expect(parseRupiah('Rp 1.250.000')).toBe(1250000); expect(parseRupiah('')).toBe(0) })
})
describe('whatsapp & util', () => {
  it('normalisasi nomor & link', () => {
    expect(normalizePhone('0812-3456-7890')).toBe('6281234567890')
    expect(normalizePhone('+62 812 3456 7890')).toBe('6281234567890')
    expect(waLink('0812', 'Halo & hai')).toBe('https://wa.me/62812?text=Halo%20%26%20hai')
  })
  it('sanitasi pencarian & nama file', () => {
    expect(sanitizeSearch("a,b)or(x%'")).not.toMatch(/[,()%']/)
    expect(safeFileName('../../etc/pass wd?.PNG')).toMatch(/^[\w.-]+$/)
  })
  it('info deadline', () => {
    const now = Date.parse('2026-01-01T12:00:00Z')
    expect(deadlineInfo('2026-01-01T10:00:00Z', now)?.late).toBe(true)
    expect(deadlineInfo('2026-01-03T12:00:00Z', now)?.late).toBe(false)
    expect(deadlineInfo(null, now)).toBeNull()
  })
  it('rentang laporan: minggu dimulai Senin', () => {
    const b = rangeBounds('week', undefined, undefined, new Date(2026, 11, 17)) // Kamis
    expect(b.from.getDay()).toBe(1)
    expect((b.to.getTime() - b.from.getTime()) / 86400000).toBe(7)
  })
  it('ekspor laporan memuat Nomor WhatsApp dan seluruh isian formulir PKL', () => {
    const row = {
      order_code: 'KD-260101-001', received_at: '2026-01-01T01:00:00Z', customer_name: 'Siti',
      customer_phone: '081234567890', job_name: 'Hotel X', pkl_place: 'Hotel X', class_no: 'XII PH 1',
      competency: 'Perhotelan', nis_nisn: '1234567890', pkl_period: 'Juli–September',
      mentor_teacher: 'Bu Rina', head_of_program: 'Pak Andi', principal: 'Bu Sari',
      vice_principal_curriculum: 'Pak Budi', vice_principal_humas: 'Bu Dewi', hrd_name: 'Pak Joko',
      training_activity: 'Shift', morning_shift_tasks: 'Pagi', evening_shift_tasks: 'Sore',
      status: 'waiting', priority: 'normal', deadline: null, completed_at: null,
      total: 0, down_payment: 0, balance: 0, payment_status: 'unpaid',
    } as OrderRow
    expect(reportMatrix([row])[0][3]).toBe('081234567890')
    const full = formMatrix([row])[0]
    expect(full).toHaveLength(FORM_HEAD.length)
    expect(full[FORM_HEAD.indexOf('Nomor WhatsApp')]).toBe('081234567890')
    expect(full[FORM_HEAD.indexOf('Kompetensi Keahlian')]).toBe('Perhotelan')
    expect(full[FORM_HEAD.indexOf('Tugas Shift Sore')]).toBe('Sore')
  })
  it('ekspor TXT berisi blok rapi tiap siswa dan membungkus teks panjang', () => {
    const row = {
      order_code: 'KD-260101-001', received_at: '2026-01-01T01:00:00Z', customer_name: 'Siti',
      customer_phone: '081234567890', job_name: 'Hotel X', pkl_place: 'Hotel X', class_no: 'XII PH 1',
      competency: 'Perhotelan', nis_nisn: '1234567890', pkl_period: 'Juli–September',
      mentor_teacher: 'Bu Rina', head_of_program: 'Pak Andi', principal: 'Bu Sari',
      vice_principal_curriculum: 'Pak Budi', vice_principal_humas: 'Bu Dewi', hrd_name: 'Pak Joko',
      training_activity: 'Kegiatan pagi '.repeat(20).trim(), morning_shift_tasks: 'Pagi', evening_shift_tasks: 'Sore',
      status: 'waiting', priority: 'normal', deadline: null, completed_at: null,
      total: 150000, down_payment: 50000, balance: 100000, payment_status: 'partial',
    } as OrderRow
    const txt = formTxt([row], 'Rentang uji', new Date('2026-01-02T03:04:00Z'))
    expect(txt).toContain('[1/1]  KD-260101-001')
    expect(txt).toContain('Nomor WhatsApp')
    expect(txt).toContain('081234567890')
    expect(txt).toContain('Perhotelan')
    expect(txt).toContain('Rp 150.000')
    expect(txt).toContain('DP / sebagian')
    expect(txt).toContain('1 data siswa')
    expect(txt).toMatch(/\r\n/)
    // teks panjang dibungkus sehingga baris tidak melebihi lebar tampilan
    const maxLine = Math.max(...txt.split('\r\n').map((l) => l.length))
    expect(maxLine).toBeLessThanOrEqual(100)
    expect(formTxt([], 'Kosong')).toContain('Tidak ada data siswa')
  })
})
