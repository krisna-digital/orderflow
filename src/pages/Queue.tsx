import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownToLine, FileEdit, Inbox, ListOrdered, PauseCircle, Play, Trash2 } from 'lucide-react'
import { Button, EmptyState, ErrorState, PageHeader, Section, Skeleton } from '../components/ui'
import { OrderCard, QuickView, useOrderActions } from '../components/OrderActions'
import { ConfirmDialog } from '../components/Modal'
import { useToast } from '../components/Toast'
import { useAsync } from '../hooks/useAsync'
import { useOrdersRealtime } from '../hooks/useRealtime'
import { errMsg } from '../lib/supabase'
import { compareFifo } from '../lib/queue'
import { formatDateTime } from '../lib/format'
import { fetchBoard, fetchDrafts, publishDraft, softDelete, takeNext } from '../services/orders'
import type { OrderRow } from '../types/db'

export default function Queue() {
  const { toast } = useToast()
  const board = useAsync(fetchBoard, [])
  const drafts = useAsync(fetchDrafts, [])
  const reloadAll = () => { void board.reload(); void drafts.reload() }
  const actions = useOrderActions(reloadAll)
  useOrdersRealtime(reloadAll)
  const [quick, setQuick] = useState<OrderRow | null>(null)
  const [takeOpen, setTakeOpen] = useState(false)
  const [delDraft, setDelDraft] = useState<OrderRow | null>(null)

  const rows = board.data ?? []
  const waiting = rows.filter((r) => r.status === 'waiting').sort((a, b) => (a.queue_position ?? 9999) - (b.queue_position ?? 9999))
  const processing = rows.filter((r) => r.status === 'processing').sort(compareFifo)
  const hold = rows.filter((r) => r.status === 'on_hold').sort(compareFifo)
  const head = waiting[0]

  return (
    <div className="mx-auto max-w-5xl">
      {actions.dialogs}
      <PageHeader title="Antrean Laporan PKL" subtitle="Urutan ditentukan database: prioritas, lalu waktu masuk (yang pertama masuk dikerjakan lebih dulu)."
        actions={<Button size="lg" icon={Play} disabled={!head} onClick={() => setTakeOpen(true)}>Ambil pekerjaan berikutnya</Button>} />

      {board.error && <ErrorState message={board.error} onRetry={() => void board.reload()} />}

      <div className="space-y-4">
        <Section title={`Antrean menunggu (${waiting.length})`} icon={ListOrdered}>
          {board.loading ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
            : waiting.length === 0 ? <EmptyState icon={Inbox} title="Antrean kosong" text="Semua data sudah diproses atau belum ada pendaftaran baru."
              action={<Link to="/orders/new" className="btn-primary">Tambah data</Link>} />
              : <div className="grid gap-3 md:grid-cols-2">{waiting.map((o) => <OrderCard key={o.id} order={o} actions={actions} onOpen={setQuick} showPosition />)}</div>}
        </Section>

        <Section title={`Sedang dikerjakan (${processing.length})`} icon={Play}>
          {processing.length === 0 ? <p className="text-sm text-muted">Tidak ada pekerjaan yang sedang dikerjakan.</p>
            : <div className="grid gap-3 md:grid-cols-2">{processing.map((o) => <OrderCard key={o.id} order={o} actions={actions} onOpen={setQuick} />)}</div>}
        </Section>

        <Section title={`Tertunda (${hold.length})`} icon={PauseCircle}>
          {hold.length === 0 ? <p className="text-sm text-muted">Tidak ada pesanan tertunda. Pesanan yang dilanjutkan kembali ke antrean sesuai waktu masuk aslinya.</p>
            : <div className="grid gap-3 md:grid-cols-2">{hold.map((o) => <OrderCard key={o.id} order={o} actions={actions} onOpen={setQuick} />)}</div>}
        </Section>

        {(drafts.data?.length ?? 0) > 0 && (
          <Section title={`Draft (${drafts.data!.length})`} icon={FileEdit}>
            <p className="mb-3 text-sm text-muted">Draft belum masuk antrean. Saat dipublikasikan, pesanan masuk paling belakang.</p>
            <ul className="space-y-2">
              {drafts.data!.map((d) => (
                <li key={d.id} className="flex flex-col gap-2 rounded-xl border border-line p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1"><p className="font-mono text-xs font-semibold text-brand">{d.order_code}</p>
                    <p className="truncate font-semibold">{d.customer_name || 'Tanpa nama'} — {d.job_name || d.pkl_place || 'Tanpa nama pesanan'}</p><p className="text-xs text-muted">Dibuat {formatDateTime(d.created_at)}</p></div>
                  <div className="flex gap-2">
                    <Link to={`/orders/${d.id}/edit`} className="btn-secondary btn-sm">Ubah</Link>
                    <Button size="sm" icon={ArrowDownToLine} onClick={async () => { try { await publishDraft(d.id); toast('Draft dipublikasikan ke antrean'); reloadAll() } catch (e) { toast(errMsg(e), 'error') } }}>Publikasikan</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} className="text-danger" onClick={() => setDelDraft(d)} aria-label={`Hapus ${d.order_code}`} />
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>

      <QuickView order={quick} onClose={() => setQuick(null)} actions={actions} />

      <ConfirmDialog open={takeOpen} title="Ambil pekerjaan berikutnya?" confirmLabel="Ya, kerjakan"
        message={head && <span>Antrean teratas: <b>{head.order_code}</b> · {head.customer_name || 'Tanpa nama'} — {head.job_name || head.pkl_place || 'Tanpa nama pesanan'}. Status berubah menjadi Sedang dikerjakan.</span>}
        onConfirm={async () => {
          const o = await takeNext()
          setTakeOpen(false)
          toast(o ? `${o.order_code} mulai dikerjakan` : 'Antrean kosong', o ? 'success' : 'info')
          reloadAll()
        }}
        onClose={() => setTakeOpen(false)} />
      <ConfirmDialog open={Boolean(delDraft)} danger title="Hapus draft?" confirmLabel="Ya, hapus"
        message={delDraft?.order_code}
        onConfirm={async () => { if (delDraft) { await softDelete(delDraft.id); setDelDraft(null); toast('Draft dihapus'); reloadAll() } }}
        onClose={() => setDelDraft(null)} />
    </div>
  )
}
