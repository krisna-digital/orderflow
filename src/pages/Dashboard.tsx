import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { Activity, AlertTriangle, BarChart3, CalendarClock, ListOrdered, PlusCircle } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, Section, Skeleton } from '../components/ui'
import { PriorityBadge, StatusBadge } from '../components/badges'
import { InOutChart } from '../components/Charts'
import { SmoothScroll } from '../components/SmoothScroll'
import { useAsync } from '../hooks/useAsync'
import { useOrdersRealtime } from '../hooks/useRealtime'
import { deadlineInfo, formatDateTime } from '../lib/format'
import { STATUS_META } from '../lib/status'
import { cn } from '../lib/cn'
import { fetchDashboard } from '../services/reports'
import type { DashboardStats } from '../types/db'

const CARDS: { key: keyof DashboardStats; label: string; tone: string; to: string }[] = [
  { key: 'active', label: 'Antrean aktif', tone: 'text-brand', to: '/board' },
  { key: 'waiting', label: 'Menunggu antrean', tone: 'text-st-waiting', to: '/queue' },
  { key: 'processing', label: 'Sedang dikerjakan', tone: 'text-st-processing', to: '/board' },
  { key: 'on_hold', label: 'Tertunda', tone: 'text-st-hold', to: '/board' },
  { key: 'quality_check', label: 'Pemeriksaan', tone: 'text-st-check', to: '/board' },
  { key: 'ready', label: 'Siap diambil', tone: 'text-st-ready', to: '/board' },
  { key: 'completed_today', label: 'Selesai hari ini', tone: 'text-st-done', to: '/history' },
  { key: 'late', label: 'Terlambat', tone: 'text-danger', to: '/board' },
]

function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = String(value); prev.current = value; return }
    const o = { v: prev.current }
    const tw = gsap.to(o, { v: value, duration: 0.7, ease: 'power2.out', onUpdate: () => { el.textContent = String(Math.round(o.v)) } })
    prev.current = value
    return () => { tw.kill() }
  }, [value])
  return <span ref={ref}>{value}</span>
}

export default function Dashboard() {
  const { data, loading, error, reload } = useAsync(fetchDashboard, [])
  useOrdersRealtime(() => { void reload() })
  const grid = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!data || !grid.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.from('[data-stat]', { opacity: 0, y: 10, duration: 0.35, stagger: 0.04, ease: 'power2.out', clearProps: 'all' })
    }, grid)
    return () => ctx.revert()
    // animasi masuk hanya saat data pertama kali tersedia
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(data)])

  return (
    <div>
      <SmoothScroll />
      <PageHeader title="Dashboard" subtitle="Ringkasan antrean pembuatan laporan PKL langsung dari database."
        actions={<>
          <Link to="/orders/new" className="btn-primary btn-lg"><PlusCircle className="h-4 w-4" />Tambah data</Link>
          <Link to="/queue" className="btn-secondary btn-lg"><ListOrdered className="h-4 w-4" />Antrean FIFO</Link>
        </>} />

      {error && <ErrorState message={error} onRetry={() => void reload()} />}

      <div ref={grid} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)
          : data && CARDS.map((c) => (
            <Link key={c.key} to={c.to} data-stat className="card block p-4 transition hover:shadow-md active:scale-[0.98]">
              <p className="text-xs font-medium text-muted sm:text-sm">{c.label}</p>
              <p className={cn('mt-1 text-3xl font-bold tabular-nums', c.tone)}><CountUp value={Number(data[c.key])} /></p>
            </Link>
          ))}
      </div>

      {data && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Section title="Antrean berikutnya" icon={ListOrdered} action={<Link to="/queue" className="text-sm font-medium text-brand">Lihat semua</Link>}>
            {data.next_queue.length === 0 ? <EmptyState icon={ListOrdered} title="Antrean kosong" /> : (
              <ol className="divide-y divide-line">
                {data.next_queue.map((q) => (
                  <li key={q.id}><Link to={`/orders/${q.id}`} className="flex min-h-[56px] items-center gap-3 py-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">{q.position}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{q.customer_name || 'Tanpa nama'}</p>
                      <p className="truncate text-xs text-muted"><span className="font-mono">{q.order_code}</span> · {q.job_name || 'Tanpa nama pesanan'}</p></div>
                    <PriorityBadge priority={q.priority} />
                  </Link></li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="Deadline mendekat" icon={CalendarClock}>
            {data.due_soon.length === 0 ? <EmptyState icon={AlertTriangle} title="Tidak ada deadline dalam 3 hari" /> : (
              <ul className="divide-y divide-line">
                {data.due_soon.map((d) => {
                  const info = deadlineInfo(d.deadline)
                  return (
                    <li key={d.id}><Link to={`/orders/${d.id}`} className="flex min-h-[56px] items-center gap-3 py-2">
                      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{d.customer_name || 'Tanpa nama'}</p>
                        <p className="truncate text-xs text-muted"><span className="font-mono">{d.order_code}</span> · {d.job_name || 'Tanpa nama pesanan'}</p></div>
                      <div className="shrink-0 text-right"><p className={cn('text-xs font-semibold', info?.late ? 'text-danger' : 'text-st-hold')}>{info?.text}</p>
                        <StatusBadge status={d.status} short className="mt-1" /></div>
                    </Link></li>
                  )
                })}
              </ul>
            )}
          </Section>

          <Section title="Pendaftaran masuk & selesai (14 hari)" icon={BarChart3}>
            <InOutChart data={data.chart} />
          </Section>

          <Section title="Aktivitas terakhir" icon={Activity}>
            {data.recent_activity.length === 0 ? <EmptyState icon={Activity} title="Belum ada aktivitas" /> : (
              <ul className="divide-y divide-line">
                {data.recent_activity.map((a, i) => (
                  <li key={`${a.order_id}-${i}`}><Link to={`/orders/${a.order_id}`} className="block py-2.5">
                    <p className="text-sm"><span className="font-mono font-semibold text-brand">{a.order_code}</span> · {a.customer_name || 'Tanpa nama'}</p>
                    <p className="text-xs text-muted">{a.from_status ? `${STATUS_META[a.from_status].short} → ` : ''}{STATUS_META[a.to_status].label} · {formatDateTime(a.at)}</p>
                  </Link></li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </div>
  )
}
