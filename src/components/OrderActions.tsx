import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Calendar, ChevronUp, ExternalLink, Hash, PauseCircle, Tag, User } from 'lucide-react'
import { Button, InfoRow } from './ui'
import { ConfirmDialog, Modal } from './Modal'
import { LateBadge, PayBadge, PriorityBadge, StatusBadge } from './badges'
import { useToast } from './Toast'
import { ACTION_LABEL, NEXT_STATUS, PRIORITY_META, STATUS_META, TRANSITIONS } from '../lib/status'
import { deadlineInfo, formatDateTime } from '../lib/format'
import { formatRupiah } from '../lib/money'
import { cn } from '../lib/cn'
import { errMsg } from '../lib/supabase'
import { changeStatus, setPriority } from '../services/orders'
import type { OrderRow, OrderStatus, Priority } from '../types/db'

/** Satu tempat untuk konfirmasi + alasan pada perubahan status dan prioritas. */
export function useOrderActions(onDone: () => void) {
  const { toast } = useToast()
  const [req, setReq] = useState<{ order: OrderRow; to: OrderStatus } | null>(null)
  const [prio, setPrio] = useState<OrderRow | null>(null)
  const [prioChoice, setPrioChoice] = useState<Priority>('urgent')
  const [prioReason, setPrioReason] = useState('')
  const [prioBusy, setPrioBusy] = useState(false)
  const [prioErr, setPrioErr] = useState<string | null>(null)

  const isSkip = (o: OrderRow, to: OrderStatus) =>
    o.status === 'waiting' && to === 'processing' && o.queue_position != null && o.queue_position > 1

  const reasonFor = (o: OrderRow, to: OrderStatus) => {
    if (to === 'on_hold') return { label: 'Alasan penundaan', required: true, placeholder: 'mis. menunggu file revisi dari pelanggan' }
    if (to === 'cancelled') return { label: 'Alasan pembatalan', required: true, placeholder: 'mis. dibatalkan oleh pelanggan' }
    if (isSkip(o, to)) return { label: 'Alasan mendahului antrean', required: true, placeholder: 'Pesanan ini bukan antrean teratas' }
    return undefined
  }

  async function run(reason: string) {
    if (!req) return
    try {
      await changeStatus(req.order.id, req.to, reason)
      toast(`${req.order.order_code} → ${STATUS_META[req.to].label}`)
      setReq(null); onDone()
    } catch (e) { throw new Error(errMsg(e)) }
  }

  async function savePriority() {
    if (!prio) return
    if (prioReason.trim().length < 3) { setPrioErr('Alasan wajib diisi (minimal 3 karakter)'); return }
    setPrioBusy(true); setPrioErr(null)
    try {
      await setPriority(prio.id, prioChoice, prioReason.trim())
      toast(`Prioritas ${prio.order_code} diubah ke ${PRIORITY_META[prioChoice].label}`)
      setPrio(null); onDone()
    } catch (e) { setPrioErr(errMsg(e)) } finally { setPrioBusy(false) }
  }

  const to = req?.to
  const o = req?.order
  const warnBalance = to === 'completed' && o && o.balance > 0

  const dialogs: ReactNode = (
    <>
      <ConfirmDialog
        open={Boolean(req)}
        title={to ? `${ACTION_LABEL[to] ?? 'Ubah status'}?` : ''}
        danger={to === 'cancelled'}
        confirmLabel={to === 'cancelled' ? 'Ya, batalkan' : 'Ya, ubah status'}
        reason={o && to ? reasonFor(o, to) : undefined}
        message={o && to && (
          <div className="space-y-2">
            <p><b>{o.order_code}</b> · {o.customer_name}</p>
            <p>{STATUS_META[o.status].label} <ArrowRight className="mx-1 inline h-4 w-4" /> <b>{STATUS_META[to].label}</b></p>
            {isSkip(o, to) && <p className="rounded-xl bg-st-hold/10 p-3 text-st-hold">Pesanan ini berada di posisi {o.queue_position} dalam antrean. Mendahului antrean akan dicatat.</p>}
            {warnBalance && <p className="rounded-xl bg-st-hold/10 p-3 text-st-hold">Sisa pembayaran {formatRupiah(o.balance)} belum lunas.</p>}
            {to === 'on_hold' && <p>Pesanan akan keluar dari antrean siap dikerjakan. Saat dilanjutkan, pesanan kembali ke posisi sesuai waktu masuk aslinya.</p>}
          </div>
        )}
        onConfirm={run}
        onClose={() => setReq(null)}
      />
      <Modal
        open={Boolean(prio)} onClose={() => !prioBusy && setPrio(null)} title="Ubah prioritas"
        footer={<>
          <Button variant="secondary" size="lg" onClick={() => setPrio(null)} disabled={prioBusy}>Batal</Button>
          <Button size="lg" loading={prioBusy} onClick={savePriority}>Simpan prioritas</Button>
        </>}
      >
        {prio && (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              <b className="text-ink">{prio.order_code}</b> · {prio.customer_name}. Prioritas hanya memengaruhi urutan pengerjaan;
              waktu masuk asli tidak berubah dan perubahan dicatat.
            </p>
            <div className="grid gap-2" role="radiogroup" aria-label="Prioritas">
              {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                <label key={p} className={cn('flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-4', prioChoice === p ? 'border-brand bg-brand-soft' : 'border-line')}>
                  <input type="radio" name="prio" className="h-4 w-4 accent-[rgb(var(--c-brand))]" checked={prioChoice === p} onChange={() => setPrioChoice(p)} />
                  <span className="font-medium">{PRIORITY_META[p].label}</span>
                  {prio.priority === p && <span className="ml-auto text-xs text-muted">saat ini</span>}
                </label>
              ))}
            </div>
            <label className="block">
              <span className="label">Alasan <span className="text-danger">*</span></span>
              <textarea className="input min-h-[88px]" value={prioReason} onChange={(e) => { setPrioReason(e.target.value); setPrioErr(null) }} placeholder="mis. acara pelanggan besok pagi" />
            </label>
            {prioErr && <p className="err" role="alert">{prioErr}</p>}
          </div>
        )}
      </Modal>
    </>
  )

  return {
    dialogs,
    requestStatus: (order: OrderRow, next: OrderStatus) => setReq({ order, to: next }),
    requestPriority: (order: OrderRow) => {
      setPrio(order); setPrioChoice(order.priority === 'normal' ? 'urgent' : 'normal'); setPrioReason(''); setPrioErr(null)
    },
  }
}

export type Actions = ReturnType<typeof useOrderActions>

/** Kartu pesanan: dipakai di Production Board dan Antrean FIFO. */
export function OrderCard({ order, actions, onOpen, draggable, onDragStart, showPosition }: {
  order: OrderRow
  actions: Actions
  onOpen: (o: OrderRow) => void
  draggable?: boolean
  onDragStart?: (o: OrderRow) => void
  showPosition?: boolean
}) {
  const dl = deadlineInfo(order.deadline)
  const next = NEXT_STATUS[order.status]
  const canHold = TRANSITIONS[order.status].includes('on_hold')
  const late = dl?.late && !['ready', 'completed', 'cancelled'].includes(order.status)
  return (
    <article
      draggable={draggable}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', order.id); e.dataTransfer.effectAllowed = 'move'; onDragStart?.(order) }}
      className={cn('card relative p-3.5 transition hover:shadow-md', draggable && 'cursor-grab active:cursor-grabbing', late && 'border-danger/50')}
    >
      <button className="block w-full text-left" onClick={() => onOpen(order)} aria-label={`Buka detail ${order.order_code}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-mono text-xs font-semibold text-brand">
              {showPosition && order.queue_position != null && (
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-brand px-1.5 text-xs text-white">{order.queue_position}</span>
              )}
              {order.order_code}
            </p>
            <p className="mt-1 truncate font-semibold">{order.customer_name}</p>
            <p className="truncate text-sm text-muted">{order.job_name}{order.category?.name ? ` · ${order.category.name}` : ''}</p>
          </div>
          <PriorityBadge priority={order.priority} />
        </div>
        <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted">
          <div><dt className="sr-only">Masuk</dt><dd>Masuk {formatDateTime(order.received_at)}</dd></div>
          <div className={cn(late && 'font-semibold text-danger')}>
            <dt className="sr-only">Deadline</dt><dd>{order.deadline ? `Deadline ${formatDateTime(order.deadline)}` : 'Tanpa deadline'}</dd>
          </div>
        </dl>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <PayBadge status={order.payment_status} />
          {late && <LateBadge />}
          {order.status === 'on_hold' && order.hold_reason && <span className="min-w-0 truncate text-xs text-st-hold">{order.hold_reason}</span>}
        </div>
      </button>
      <div className="mt-3 flex gap-2">
        {next && (
          <Button size="sm" className="flex-1" onClick={() => actions.requestStatus(order, next)}>
            {ACTION_LABEL[next]}
          </Button>
        )}
        {canHold && (
          <Button size="sm" variant="secondary" icon={PauseCircle} onClick={() => actions.requestStatus(order, 'on_hold')} aria-label={`Tunda ${order.order_code}`}>
            <span className="hidden min-[400px]:inline">Tunda</span>
          </Button>
        )}
      </div>
    </article>
  )
}

/** Detail cepat (modal / bottom sheet). */
export function QuickView({ order, onClose, actions }: { order: OrderRow | null; onClose: () => void; actions: Actions }) {
  const o = order
  return (
    <Modal open={Boolean(o)} onClose={onClose} title={o?.order_code ?? ''} wide
      footer={o && <Link to={`/orders/${o.id}`} className="btn-primary btn-lg w-full sm:w-auto"><ExternalLink className="h-4 w-4" />Buka halaman detail</Link>}
    >
      {o && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><StatusBadge status={o.status} /><PriorityBadge priority={o.priority} /><PayBadge status={o.payment_status} /></div>
          <dl className="divide-y divide-line">
            <InfoRow label="Pelanggan"><span className="inline-flex items-center gap-1.5"><User className="h-4 w-4 text-muted" />{o.customer_name}</span></InfoRow>
            <InfoRow label="Pekerjaan"><span className="inline-flex items-center gap-1.5"><Tag className="h-4 w-4 text-muted" />{o.job_name}</span></InfoRow>
            <InfoRow label="Kategori">{o.category?.name}</InfoRow>
            <InfoRow label="Spesifikasi">{[o.size, o.material, o.color, `${o.quantity} pcs`].filter(Boolean).join(' · ')}</InfoRow>
            <InfoRow label="Masuk"><span className="inline-flex items-center gap-1.5"><Hash className="h-4 w-4 text-muted" />{formatDateTime(o.received_at)}</span></InfoRow>
            <InfoRow label="Deadline"><span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4 text-muted" />{formatDateTime(o.deadline)}</span></InfoRow>
            <InfoRow label="Total / sisa">{formatRupiah(o.total)} / {formatRupiah(o.balance)}</InfoRow>
            {o.status === 'on_hold' && <InfoRow label="Alasan tunda">{o.hold_reason}</InfoRow>}
          </dl>
          <div className="grid gap-2 sm:grid-cols-2">
            {TRANSITIONS[o.status].map((t) => (
              <Button key={t} variant={t === 'cancelled' ? 'danger' : t === NEXT_STATUS[o.status] ? 'primary' : 'secondary'} size="lg"
                onClick={() => { onClose(); actions.requestStatus(o, t) }}>
                {ACTION_LABEL[t]}
              </Button>
            ))}
            {!['completed', 'cancelled'].includes(o.status) && (
              <Button variant="secondary" size="lg" icon={ChevronUp} onClick={() => { onClose(); actions.requestPriority(o) }}>Ubah prioritas</Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
