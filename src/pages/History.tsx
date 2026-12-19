import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, History as HistoryIcon, Search } from 'lucide-react'
import { Button, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton } from '../components/ui'
import { PayBadge, StatusBadge } from '../components/badges'
import { useAsync } from '../hooks/useAsync'
import { useAppData } from '../hooks/useAppData'
import { formatDateTime } from '../lib/format'
import { formatRupiah } from '../lib/money'
import { fetchHistory, type HistoryFilter } from '../services/orders'

const PAGE = 20

export default function History() {
  const { categories } = useAppData()
  const [f, setF] = useState<HistoryFilter>({ q: '', categoryId: '', status: '', from: '', to: '', page: 1, pageSize: PAGE })
  const [qInput, setQInput] = useState('')
  useEffect(() => { const t = setTimeout(() => setF((p) => ({ ...p, q: qInput, page: 1 })), 350); return () => clearTimeout(t) }, [qInput])
  const { data, loading, error, reload } = useAsync(() => fetchHistory(f), [JSON.stringify(f)])
  const upd = (p: Partial<HistoryFilter>) => setF((x) => ({ ...x, ...p, page: 1 }))
  const pages = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE))

  return (
    <div>
      <PageHeader title="Riwayat pesanan" subtitle="Pesanan selesai dan dibatalkan. Data tidak dihapus otomatis." />
      <div className="card mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input type="search" className="pl-9" placeholder="Cari nomor order, pelanggan, pekerjaan" value={qInput} onChange={(e) => setQInput(e.target.value)} aria-label="Cari" />
        </div>
        <Select value={f.categoryId} onChange={(e) => upd({ categoryId: e.target.value })} aria-label="Kategori">
          <option value="">Semua kategori</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select value={f.status} onChange={(e) => upd({ status: e.target.value as HistoryFilter['status'] })} aria-label="Status">
          <option value="">Selesai &amp; batal</option><option value="completed">Selesai</option><option value="cancelled">Dibatalkan</option>
        </Select>
        <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-1">
          <Input type="date" value={f.from} onChange={(e) => upd({ from: e.target.value })} aria-label="Dari tanggal" />
          <Input type="date" value={f.to} onChange={(e) => upd({ to: e.target.value })} aria-label="Sampai tanggal" />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      {loading && !data ? <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
        : data && data.rows.length === 0 ? <div className="card"><EmptyState icon={HistoryIcon} title="Tidak ada pesanan" text="Ubah kata kunci atau filter pencarian." /></div>
        : data && (
          <>
            {/* Desktop: tabel */}
            <div className="card hidden overflow-hidden md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-subtle text-xs uppercase text-muted"><tr>
                  <th className="px-4 py-3">No. Order</th><th className="px-4 py-3">Pelanggan</th><th className="px-4 py-3">Pekerjaan</th>
                  <th className="px-4 py-3">Diterima</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Total</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {data.rows.map((o) => (
                    <tr key={o.id} className="hover:bg-subtle">
                      <td className="px-4 py-3 font-mono font-semibold"><Link to={`/orders/${o.id}`} className="text-brand">{o.order_code}</Link></td>
                      <td className="max-w-[12rem] truncate px-4 py-3">{o.customer_name}</td>
                      <td className="max-w-[14rem] truncate px-4 py-3">{o.job_name}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatDateTime(o.received_at)}</td>
                      <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatRupiah(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile: daftar kartu */}
            <ul className="space-y-3 md:hidden">
              {data.rows.map((o) => (
                <li key={o.id}><Link to={`/orders/${o.id}`} className="card block p-3.5 active:scale-[0.99]">
                  <div className="flex items-start justify-between gap-2"><p className="font-mono text-xs font-semibold text-brand">{o.order_code}</p><StatusBadge status={o.status} short /></div>
                  <p className="mt-1 truncate font-semibold">{o.customer_name}</p>
                  <p className="truncate text-sm text-muted">{o.job_name}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted"><span>{formatDateTime(o.received_at)}</span><span className="flex items-center gap-2"><PayBadge status={o.payment_status} /><b className="text-ink">{formatRupiah(o.total)}</b></span></div>
                </Link></li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span className="order-first w-full text-center text-sm text-muted sm:order-none sm:w-auto">{f.page} / {pages} · {data.count} pesanan</span>
              <Button variant="secondary" className="flex-1 sm:flex-none" icon={ChevronLeft} disabled={f.page <= 1} onClick={() => setF((p) => ({ ...p, page: p.page - 1 }))}>Sebelumnya</Button>
              <Button variant="secondary" className="flex-1 sm:flex-none sm:order-last" disabled={f.page >= pages} onClick={() => setF((p) => ({ ...p, page: p.page + 1 }))}>Berikutnya<ChevronRight className="h-4 w-4" /></Button>
            </div>
          </>
        )}
    </div>
  )
}
