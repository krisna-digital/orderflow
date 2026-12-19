import { supabase } from '../lib/supabase'
import { formatDateTime, formatDuration } from '../lib/format'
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
    const res = await supabase.from('orders').select('*, category:order_categories(name)')
      .eq('is_draft', false).is('deleted_at', null)
      .gte('received_at', from.toISOString()).lt('received_at', to.toISOString())
      .order('received_at').order('seq').range(start, start + 999)
    if (res.error) throw new Error(res.error.message)
    rows.push(...((res.data ?? []) as unknown as OrderRow[]))
    if (!res.data || res.data.length < 1000) break
  }
  return rows
}

const HEAD = ['No. Order', 'Diterima', 'Pelanggan', 'Kategori', 'Pekerjaan', 'Jumlah', 'Status', 'Prioritas',
  'Deadline', 'Selesai', 'Total', 'DP', 'Sisa', 'Status Bayar']

export function reportMatrix(rows: OrderRow[]): (string | number)[][] {
  return rows.map((o) => [
    o.order_code, formatDateTime(o.received_at), o.customer_name, o.category?.name ?? '-', o.job_name, o.quantity,
    STATUS_META[o.status].label, PRIORITY_META[o.priority].label, formatDateTime(o.deadline),
    formatDateTime(o.completed_at), Number(o.total), Number(o.down_payment), Number(o.balance), PAYMENT_LABEL[o.payment_status],
  ])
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
  const lines = [HEAD, ...reportMatrix(rows)].map((r) => r.map(csvCell).join(','))
  download(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${name}.csv`)
}

export async function exportXlsx(rows: OrderRow[], summary: ReportSummary | null, name: string): Promise<void> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([HEAD, ...reportMatrix(rows)])
  ws['!cols'] = HEAD.map((h) => ({ wch: Math.max(12, h.length + 2) }))
  XLSX.utils.book_append_sheet(wb, ws, 'Pesanan')
  if (summary) {
    const s = XLSX.utils.aoa_to_sheet([
      ['Ringkasan', 'Nilai'],
      ['Pesanan masuk', summary.incoming], ['Pesanan selesai', summary.completed],
      ['Pesanan tertunda', summary.on_hold], ['Pesanan terlambat', summary.late], ['Pesanan dibatalkan', summary.cancelled],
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
  doc.setFontSize(14); doc.text('KRISNA DIGITAL — Laporan Pesanan', 40, 40)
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
