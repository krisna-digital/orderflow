import { supabase } from '../lib/supabase'
import { formatDateTime, formatDuration } from '../lib/format'
import { PKL_FIELDS } from '../lib/pkl'
import { STATUS_META, PRIORITY_META } from '../lib/status'
import { PAYMENT_LABEL } from '../lib/money'
import type { DashboardStats, OrderRow, ReportSummary } from '../types/db'

export type RangeKey = 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom'

export const RANGE_LABEL: Record<RangeKey, string> = {
  today: 'Hari ini', yesterday: 'Kemarin', week: 'Minggu ini', month: 'Bulan ini', year: 'Tahun ini', custom: 'Rentang khusus',
}

/** [from, to) dalam waktu lokal perangkat. Minggu dimulai hari Senin. */
export function rangeBounds(key: RangeKey, customFrom?: string, customTo?: string, now = new Date()): { from: Date; to: Date } {
  const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
  const today = sod(now)
  switch (key) {
    case 'today': return { from: today, to: addDays(today, 1) }
    case 'yesterday': return { from: addDays(today, -1), to: today }
    case 'week': {
      const dow = (today.getDay() + 6) % 7
      const start = addDays(today, -dow)
      return { from: start, to: addDays(start, 7) }
    }
    case 'month': return { from: new Date(today.getFullYear(), today.getMonth(), 1), to: new Date(today.getFullYear(), today.getMonth() + 1, 1) }
    case 'year': return { from: new Date(today.getFullYear(), 0, 1), to: new Date(today.getFullYear() + 1, 0, 1) }
    default: {
      const f = customFrom ? new Date(`${customFrom}T00:00:00`) : today
      const t = customTo ? addDays(new Date(`${customTo}T00:00:00`), 1) : addDays(today, 1)
      return { from: f, to: t }
    }
  }
}

export async function fetchDashboard(): Promise<DashboardStats> {
  const res = await supabase.rpc('dashboard_stats')
  if (res.error) throw new Error(res.error.message)
  return res.data as DashboardStats
}

export async function fetchSummary(from: Date, to: Date): Promise<ReportSummary> {
  const res = await supabase.rpc('report_summary', { p_from: from.toISOString(), p_to: to.toISOString() })
  if (res.error) throw new Error(res.error.message)
  return res.data as ReportSummary
}

export async function fetchReportRows(from: Date, to: Date): Promise<OrderRow[]> {
  const rows: OrderRow[] = []
  for (let start = 0; ; start += 1000) {
    const res = await supabase.from('orders').select('*')
      .eq('is_draft', false).is('deleted_at', null)
      .gte('received_at', from.toISOString()).lt('received_at', to.toISOString())
      .order('received_at').order('seq').range(start, start + 999)
    if (res.error) throw new Error(res.error.message)
    rows.push(...((res.data ?? []) as unknown as OrderRow[]))
    if (!res.data || res.data.length < 1000) break
  }
  return rows
}

const HEAD = ['No. Antrean', 'Diterima', 'Nama', 'Nomor WhatsApp', 'Nama Pesanan', 'Tempat PKL', 'Status', 'Prioritas',
  'Deadline', 'Selesai', 'Total', 'DP', 'Sisa', 'Status Bayar']

/** Kolom lengkap data formulir PKL untuk diambil/diekspor admin. */
export const FORM_HEAD = ['No. Antrean', 'Diterima', 'Status', 'Prioritas', 'Nama Pesanan', 'Deadline', 'Selesai',
  ...PKL_FIELDS.map((f) => f.label), 'Total', 'DP', 'Sisa', 'Status Bayar']

export function reportMatrix(rows: OrderRow[]): (string | number)[][] {
  return rows.map((o) => [
    o.order_code, formatDateTime(o.received_at), o.customer_name ?? '-', o.customer_phone ?? '-',
    o.job_name ?? '-', o.pkl_place ?? '-',
    STATUS_META[o.status].label, PRIORITY_META[o.priority].label, formatDateTime(o.deadline),
    formatDateTime(o.completed_at), Number(o.total), Number(o.down_payment), Number(o.balance), PAYMENT_LABEL[o.payment_status],
  ])
}

/** Matriks seluruh isian formulir (termasuk Nomor WhatsApp) untuk ekspor data admin. */
export function formMatrix(rows: OrderRow[]): (string | number)[][] {
  return rows.map((o) => [
    o.order_code, formatDateTime(o.received_at), STATUS_META[o.status].label, PRIORITY_META[o.priority].label,
    o.job_name ?? '-', formatDateTime(o.deadline), formatDateTime(o.completed_at),
    ...PKL_FIELDS.map((f) => {
      const v = o[f.key]
      return typeof v === 'string' && v.trim() ? v : '-'
    }),
    Number(o.total), Number(o.down_payment), Number(o.balance), PAYMENT_LABEL[o.payment_status],
  ])
}

const TXT_WIDTH = 100

/** Bungkus teks per kata agar rapi di Notepad / editor teks tanpa mengubah isi. */
function wrapTxt(value: string, width: number): string[] {
  const out: string[] = []
  for (const raw of value.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) { out.push(''); continue }
    let cur = ''
    for (const word of line.split(/\s+/)) {
      let w = word
      if (!cur && w.length > width) {
        while (w.length > width) { out.push(w.slice(0, width)); w = w.slice(width) }
        cur = w
      } else if (!cur) cur = w
      else if (cur.length + 1 + w.length <= width) cur += ` ${w}`
      else {
        out.push(cur)
        while (w.length > width) { out.push(w.slice(0, width)); w = w.slice(width) }
        cur = w
      }
    }
    out.push(cur)
  }
  return out.length ? out : ['']
}

function txtLine(label: string, value: string, labelWidth: number): string {
  const pad = ' '.repeat(Math.max(1, labelWidth - label.length))
  const wrapped = wrapTxt(value || '-', TXT_WIDTH - labelWidth - 2)
  const indent = ' '.repeat(labelWidth + 2)
  const [first, ...rest] = wrapped
  return [`${label}${pad}: ${first}`, ...rest.map((l) => `${indent}${l}`)].join('\r\n')
}

const txtRupiah = (n: number): string => `Rp ${Number(n).toLocaleString('id-ID')}`

/**
 * Teks rapi berisi seluruh isian formulir PKL siswa (satu blok per siswa).
 * Murni sinkron & deterministik (kecuali `now`) agar mudah diuji.
 */
export function formTxt(rows: OrderRow[], title: string, now = new Date()): string {
  const metaLabels = ['No. Antrean', 'Diterima', 'Status', 'Prioritas', 'Deadline', 'Selesai', 'Total', 'DP', 'Sisa', 'Status Bayar']
  const labelWidth = Math.max(14, ...metaLabels.map((s) => s.length), ...PKL_FIELDS.map((f) => f.label.length))
  const rule = '='.repeat(TXT_WIDTH)
  const thin = '-'.repeat(TXT_WIDTH)
  const center = (s: string) => ' '.repeat(Math.max(0, Math.floor((TXT_WIDTH - s.length) / 2))) + s
  const section = (name: string) => {
    const head = `-- ${name} `
    return head + '-'.repeat(Math.max(0, TXT_WIDTH - head.length))
  }
  const lines: string[] = [
    rule,
    center('DATA FORMULIR PKL SISWA - KRISNA DIGITAL'),
    rule,
    txtLine('Rentang', title, labelWidth),
    txtLine('Dicetak', formatDateTime(now), labelWidth),
    txtLine('Jumlah', `${rows.length} data siswa`, labelWidth),
    rule,
  ]

  if (rows.length === 0) {
    lines.push('', 'Tidak ada data siswa pada rentang ini.', '')
  }

  rows.forEach((o, i) => {
    lines.push('', thin, `[${i + 1}/${rows.length}]  ${o.order_code}`, thin)
    lines.push('', section('DATA SISWA'))
    lines.push(txtLine('No. Antrean', o.order_code, labelWidth))
    lines.push(txtLine('Diterima', formatDateTime(o.received_at), labelWidth))
    lines.push(txtLine('Status', STATUS_META[o.status].label, labelWidth))
    lines.push(txtLine('Prioritas', PRIORITY_META[o.priority].label, labelWidth))
    lines.push(txtLine('Deadline', formatDateTime(o.deadline), labelWidth))
    lines.push(txtLine('Selesai', formatDateTime(o.completed_at), labelWidth))
    for (const f of PKL_FIELDS) {
      const v = o[f.key]
      lines.push(txtLine(f.label, typeof v === 'string' && v.trim() ? v.trim() : '-', labelWidth))
    }
    lines.push('', section('PEMBAYARAN'))
    lines.push(txtLine('Total', txtRupiah(Number(o.total)), labelWidth))
    lines.push(txtLine('DP', txtRupiah(Number(o.down_payment)), labelWidth))
    lines.push(txtLine('Sisa', txtRupiah(Number(o.balance)), labelWidth))
    lines.push(txtLine('Status Bayar', PAYMENT_LABEL[o.payment_status], labelWidth))
  })

  lines.push('', rule, center(`Akhir laporan - ${rows.length} data siswa`), rule)
  return lines.join('\r\n') + '\r\n'
}

export function exportTxt(rows: OrderRow[], title: string, name: string): void {
  download(new Blob(['\uFEFF' + formTxt(rows, title)], { type: 'text/plain;charset=utf-8' }), `${name}.txt`)
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const csvCell = (v: string | number): string => {
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}` // cegah formula injection di Excel
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function exportCsv(rows: OrderRow[], name: string): void {
  const lines = [FORM_HEAD, ...formMatrix(rows)].map((r) => r.map(csvCell).join(','))
  download(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${name}.csv`)
}

export async function exportXlsx(rows: OrderRow[], summary: ReportSummary | null, name: string): Promise<void> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([HEAD, ...reportMatrix(rows)])
  ws['!cols'] = HEAD.map((h) => ({ wch: Math.max(12, h.length + 2) }))
  XLSX.utils.book_append_sheet(wb, ws, 'Pesanan')
  const form = XLSX.utils.aoa_to_sheet([FORM_HEAD, ...formMatrix(rows)])
  form['!cols'] = FORM_HEAD.map((h) => ({ wch: Math.max(14, h.length + 2) }))
  XLSX.utils.book_append_sheet(wb, form, 'Data Formulir')
  if (summary) {
    const s = XLSX.utils.aoa_to_sheet([
      ['Ringkasan', 'Nilai'],
      ['Antrean masuk', summary.incoming], ['Selesai', summary.completed],
      ['Tertunda', summary.on_hold], ['Terlambat', summary.late], ['Dibatalkan', summary.cancelled],
      ['Rata-rata waktu pengerjaan', formatDuration(summary.avg_production_seconds)],
      ['Total transaksi', Number(summary.total_transaction)], ['Total pembayaran', Number(summary.total_paid)],
      ['Sisa pembayaran', Number(summary.total_balance)],
    ])
    s['!cols'] = [{ wch: 30 }, { wch: 22 }]
    XLSX.utils.book_append_sheet(wb, s, 'Ringkasan')
  }
  XLSX.writeFile(wb, `${name}.xlsx`)
}

export async function exportPdf(rows: OrderRow[], summary: ReportSummary | null, title: string, name: string): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  doc.setFontSize(14); doc.text('KRISNA ORDER FLOW - Laporan Antrean Laporan PKL', 40, 40)
  doc.setFontSize(10); doc.text(title, 40, 58)
  let y = 74
  if (summary) {
    const line = `Masuk ${summary.incoming} | Selesai ${summary.completed} | Tertunda ${summary.on_hold} | Terlambat ${summary.late} | Batal ${summary.cancelled} | ` +
      `Transaksi Rp ${Number(summary.total_transaction).toLocaleString('id-ID')} | Dibayar Rp ${Number(summary.total_paid).toLocaleString('id-ID')} | Sisa Rp ${Number(summary.total_balance).toLocaleString('id-ID')}`
    doc.text(line, 40, y, { maxWidth: 760 }); y += 22
  }
  autoTable(doc, {
    startY: y, head: [HEAD], body: reportMatrix(rows).map((r) => r.map(String)),
    styles: { fontSize: 7, cellPadding: 3 }, headStyles: { fillColor: [37, 99, 235] },
  })
  doc.save(`${name}.pdf`)
}

export function exportJson(data: unknown, name: string): void {
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${name}.json`)
}
