import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileSpreadsheet, FileText, FileType } from 'lucide-react'
import { Button, ErrorState, Input, PageHeader, Skeleton, Tabs } from '../components/ui'
import { StatusBadge } from '../components/badges'
import { SmoothScroll } from '../components/SmoothScroll'
import { useToast } from '../components/Toast'
import { useAsync } from '../hooks/useAsync'
import { formatDateTime, formatDuration } from '../lib/format'
import { formatRupiah } from '../lib/money'
import { errMsg } from '../lib/supabase'
import {
  RANGE_LABEL, exportCsv, exportPdf, exportTxt, exportXlsx, fetchReportRows, fetchSummary, rangeBounds, type RangeKey,
} from '../services/reports'

export default function Reports() {
  const { toast } = useToast()
  const [range, setRange] = useState<RangeKey>('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [show, setShow] = useState(25)
  const [busy, setBusy] = useState<string | null>(null)
  const b = useMemo(() => rangeBounds(range, from, to), [range, from, to])
  const key = `${b.from.getTime()}-${b.to.getTime()}`
  const summary = useAsync(() => fetchSummary(b.from, b.to), [key])
  const rows = useAsync(() => fetchReportRows(b.from, b.to), [key])
  const s = summary.data

  const title = `${RANGE_LABEL[range]} (${formatDateTime(b.from).slice(0, 11)} – ${formatDateTime(new Date(b.to.getTime() - 1)).slice(0, 11)})`
  const fileName = `laporan-krisna-${b.from.toISOString().slice(0, 10)}`

  async function doExport(kind: 'xlsx' | 'csv' | 'txt' | 'pdf') {
    if (!rows.data) return
    setBusy(kind)
    try {
      if (kind === 'csv') exportCsv(rows.data, fileName)
      else if (kind === 'txt') exportTxt(rows.data, title, fileName)
      else if (kind === 'xlsx') await exportXlsx(rows.data, s, fileName)
      else await exportPdf(rows.data, s, title, fileName)
      toast(`Laporan ${kind.toUpperCase()} diunduh`)
    } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(null) }
  }

  const cards: [string, string][] = s ? [
    ['Antrean masuk', String(s.incoming)], ['Selesai', String(s.completed)], ['Tertunda', String(s.on_hold)],
    ['Terlambat', String(s.late)], ['Dibatalkan', String(s.cancelled)], ['Rata-rata pengerjaan', formatDuration(s.avg_production_seconds)],
    ['Total transaksi', formatRupiah(s.total_transaction)], ['Total pembayaran', formatRupiah(s.total_paid)], ['Sisa pembayaran', formatRupiah(s.total_balance)],
  ] : []

  return (
    <div>
      <SmoothScroll />
      <PageHeader title="Laporan" subtitle={title}
        actions={<>
          <Button variant="secondary" icon={FileSpreadsheet} loading={busy === 'xlsx'} disabled={!rows.data} onClick={() => void doExport('xlsx')}>Excel</Button>
          <Button variant="secondary" icon={Download} loading={busy === 'csv'} disabled={!rows.data} onClick={() => void doExport('csv')}>CSV</Button>
          <Button variant="secondary" icon={FileType} loading={busy === 'txt'} disabled={!rows.data} onClick={() => void doExport('txt')}>TXT</Button>
          <Button variant="secondary" icon={FileText} loading={busy === 'pdf'} disabled={!rows.data} onClick={() => void doExport('pdf')}>PDF</Button>
        </>} />

      <Tabs value={range} onChange={(r) => { setRange(r); setShow(25) }}
        items={(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => ({ value: k, label: RANGE_LABEL[k] }))} />
      {range === 'custom' && (
        <div className="mt-3 grid max-w-md grid-cols-2 gap-2">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Dari tanggal" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Sampai tanggal" />
        </div>
      )}

      {summary.error && <div className="mt-4"><ErrorState message={summary.error} onRetry={() => void summary.reload()} /></div>}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {summary.loading ? Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-20" />)
          : cards.map(([l, v]) => (
            <div key={l} className="card p-4"><p className="text-xs text-muted sm:text-sm">{l}</p><p className="mt-1 break-words text-lg font-bold tabular-nums sm:text-2xl">{v}</p></div>
          ))}
      </div>

      <h2 className="mb-3 mt-6 font-semibold">Daftar antrean {rows.data ? `(${rows.data.length})` : ''}</h2>
      {rows.error && <ErrorState message={rows.error} onRetry={() => void rows.reload()} />}
      {rows.loading ? <Skeleton className="h-40" /> : rows.data && rows.data.length === 0 ? <p className="card p-6 text-center text-sm text-muted">Tidak ada pesanan pada rentang ini.</p> : rows.data && (
        <>
          <div className="card hidden overflow-x-auto md:block" data-lenis-prevent>
            <table className="w-full min-w-[62rem] text-left text-sm">
              <thead className="bg-subtle text-xs uppercase text-muted"><tr>
                {['No. Antrean', 'Diterima', 'Nama', 'WhatsApp', 'Nama Pesanan', 'Status', 'Total', 'DP', 'Sisa'].map((h, i) => <th key={h} className={`px-3 py-3 ${i > 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {rows.data.slice(0, show).map((o) => (
                  <tr key={o.id}><td className="px-3 py-2.5 font-mono font-semibold"><Link to={`/orders/${o.id}`} className="text-brand">{o.order_code}</Link></td>
                    <td className="whitespace-nowrap px-3 py-2.5">{formatDateTime(o.received_at)}</td><td className="max-w-[10rem] truncate px-3 py-2.5">{o.customer_name || 'Tanpa nama'}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{o.customer_phone || '-'}</td>
                    <td className="max-w-[12rem] truncate px-3 py-2.5">{o.job_name || o.pkl_place || '—'}</td><td className="px-3 py-2.5"><StatusBadge status={o.status} short /></td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatRupiah(o.total)}</td><td className="px-3 py-2.5 text-right tabular-nums">{formatRupiah(o.down_payment)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatRupiah(o.balance)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {rows.data.slice(0, show).map((o) => (
              <li key={o.id}><Link to={`/orders/${o.id}`} className="card block p-3.5">
                <div className="flex items-start justify-between gap-2"><span className="font-mono text-xs font-semibold text-brand">{o.order_code}</span><StatusBadge status={o.status} short /></div>
                <p className="truncate font-semibold">{o.customer_name || 'Tanpa nama'}</p>
                {o.customer_phone && <p className="truncate text-xs text-muted">WA {o.customer_phone}</p>}
                <p className="truncate text-sm text-muted">{o.job_name || o.pkl_place || 'Tanpa nama pesanan'}</p>
                <p className="mt-1 text-xs text-muted">Total {formatRupiah(o.total)} · Sisa {formatRupiah(o.balance)}</p>
              </Link></li>
            ))}
          </ul>
          {rows.data.length > show && <Button variant="secondary" block className="mt-3" onClick={() => setShow((n) => n + 50)}>Tampilkan lebih banyak ({rows.data.length - show})</Button>}
          <p className="hint mt-2">Ekspor selalu memuat seluruh {rows.data.length} baris pada rentang ini. CSV &amp; lembar Excel “Data Formulir” berisi semua isian formulir PKL termasuk Nomor WhatsApp; TXT berisi tiap siswa dalam blok teks rapi yang mudah dibaca; PDF berisi ringkasan pesanan.</p>
        </>
      )}
    </div>
  )
}
