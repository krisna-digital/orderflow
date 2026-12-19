import { useMemo, useState } from 'react'
import { Inbox, Search } from 'lucide-react'
import { EmptyState, ErrorState, Input, PageHeader, Select, Skeleton, Tabs } from '../components/ui'
import { OrderCard, QuickView, useOrderActions } from '../components/OrderActions'
import { useToast } from '../components/Toast'
import { useAsync } from '../hooks/useAsync'
import { useOrdersRealtime } from '../hooks/useRealtime'
import { useAppData } from '../hooks/useAppData'
import { compareFifo } from '../lib/queue'
import { BOARD_COLUMNS, STATUS_META, canTransition } from '../lib/status'
import { cn } from '../lib/cn'
import { fetchBoard } from '../services/orders'
import type { OrderRow, OrderStatus } from '../types/db'

const COL_TONE: Record<OrderStatus, string> = {
  waiting: 'bg-st-waiting', processing: 'bg-st-processing', on_hold: 'bg-st-hold',
  quality_check: 'bg-st-check', ready: 'bg-st-ready', completed: 'bg-st-done', cancelled: 'bg-st-cancel',
}

export default function Board() {
  const { categories } = useAppData()
  const { toast } = useToast()
  const { data, loading, error, reload } = useAsync(fetchBoard, [])
  const actions = useOrderActions(() => { void reload() })
  useOrdersRealtime(() => { void reload() })
  const [cat, setCat] = useState('')
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<OrderStatus>('waiting')
  const [quick, setQuick] = useState<OrderRow | null>(null)
  const [drag, setDrag] = useState<OrderRow | null>(null)
  const [over, setOver] = useState<OrderStatus | null>(null)

  const cols = useMemo(() => {
    const term = q.trim().toLowerCase()
    const rows = (data ?? []).filter((r) =>
      (!cat || r.category_id === cat) &&
      (!term || r.order_code.toLowerCase().includes(term) || r.customer_name.toLowerCase().includes(term)))
    const by: Record<string, OrderRow[]> = {}
    for (const s of BOARD_COLUMNS) {
      by[s] = rows.filter((r) => r.status === s).sort(s === 'waiting'
        ? (a, b) => (a.queue_position ?? 9999) - (b.queue_position ?? 9999) // urutan dari server
        : compareFifo)
    }
    return by
  }, [data, cat, q])

  function drop(target: OrderStatus) {
    const o = drag
    setDrag(null); setOver(null)
    if (!o || o.status === target) return
    if (!canTransition(o.status, target)) {
      toast(`Tidak dapat memindahkan dari ${STATUS_META[o.status].label} ke ${STATUS_META[target].label}`, 'error')
      return
    }
    actions.requestStatus(o, target) // selalu lewat konfirmasi (+ alasan bila perlu)
  }

  const renderCards = (s: OrderStatus, draggable: boolean) => {
    const list = cols[s] ?? []
    if (list.length === 0) return <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">Kosong</p>
    return list.map((o) => (
      <OrderCard key={o.id} order={o} actions={actions} onOpen={setQuick} draggable={draggable} onDragStart={setDrag} showPosition={s === 'waiting'} />
    ))
  }

  return (
    <div>
      {actions.dialogs}
      <PageHeader title="Production Board" subtitle="Pindahkan kartu antar kolom (desktop) atau gunakan tombol aksi cepat." />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input className="pl-9" type="search" placeholder="Cari nomor order / pelanggan" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari" />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter kategori">
          <option value="">Semua kategori</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>

      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      {loading ? <div className="grid gap-3 md:grid-cols-3"><Skeleton className="h-48" /><Skeleton className="h-48" /><Skeleton className="h-48" /></div> : (
        <>
          {/* Mobile: tab status + daftar kartu */}
          <div className="md:hidden">
            <Tabs value={tab} onChange={setTab} items={BOARD_COLUMNS.map((s) => ({ value: s, label: STATUS_META[s].short, count: cols[s]?.length ?? 0 }))} />
            <div className="mt-3 space-y-3">
              {(cols[tab]?.length ?? 0) === 0 && <EmptyState icon={Inbox} title="Tidak ada pesanan" text={`Belum ada pesanan berstatus ${STATUS_META[tab].label}.`} />}
              {(cols[tab]?.length ?? 0) > 0 && renderCards(tab, false)}
            </div>
          </div>

          {/* Tablet/desktop: kolom Kanban (scroll horizontal terkontrol di bawah xl) */}
          <div className="scroll-x hidden snap-x snap-mandatory gap-3 overflow-x-auto pb-3 md:flex xl:grid xl:grid-cols-5 xl:overflow-visible" data-lenis-prevent>
            {BOARD_COLUMNS.map((s) => {
              const ok = drag ? canTransition(drag.status, s) && drag.status !== s : false
              return (
                <section
                  key={s} aria-label={STATUS_META[s].label}
                  onDragOver={(e) => { if (ok) { e.preventDefault(); setOver(s) } }}
                  onDragLeave={() => setOver((x) => (x === s ? null : x))}
                  onDrop={(e) => { e.preventDefault(); drop(s) }}
                  className={cn('w-[19rem] shrink-0 snap-start rounded-2xl bg-subtle p-2.5 transition xl:w-auto xl:min-w-0',
                    over === s && ok && 'ring-2 ring-brand', drag && !ok && drag.status !== s && 'opacity-50')}
                >
                  <h2 className="mb-2.5 flex items-center gap-2 px-1 text-sm font-semibold">
                    <span className={cn('h-2.5 w-2.5 rounded-full', COL_TONE[s])} />{STATUS_META[s].label}
                    <span className="ml-auto rounded-full bg-surface px-2 py-0.5 text-xs text-muted">{cols[s]?.length ?? 0}</span>
                  </h2>
                  <div className="space-y-2.5">{renderCards(s, true)}</div>
                </section>
              )
            })}
          </div>
        </>
      )}
      <QuickView order={quick} onClose={() => setQuick(null)} actions={actions} />
    </div>
  )
}
