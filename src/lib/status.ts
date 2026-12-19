import type { OrderStatus, Priority, PublicOrder } from '../types/db'

export interface StatusMeta {
  label: string
  short: string
  /** kelas Tailwind token warna (bg/teks) */
  tone: 'waiting' | 'processing' | 'hold' | 'check' | 'ready' | 'done' | 'cancel'
}

export const STATUS_META: Record<OrderStatus, StatusMeta> = {
  waiting: { label: 'Menunggu antrean', short: 'Menunggu', tone: 'waiting' },
  processing: { label: 'Sedang dikerjakan', short: 'Dikerjakan', tone: 'processing' },
  on_hold: { label: 'Tertunda', short: 'Tertunda', tone: 'hold' },
  quality_check: { label: 'Pemeriksaan hasil', short: 'Pemeriksaan', tone: 'check' },
  ready: { label: 'Siap diambil', short: 'Siap', tone: 'ready' },
  completed: { label: 'Selesai', short: 'Selesai', tone: 'done' },
  cancelled: { label: 'Dibatalkan', short: 'Batal', tone: 'cancel' },
}

/** Cermin dari fungsi SQL _valid_transition. Database tetap menjadi sumber kebenaran. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  waiting: ['processing', 'on_hold', 'cancelled'],
  processing: ['quality_check', 'on_hold', 'cancelled'],
  quality_check: ['ready', 'processing', 'on_hold', 'cancelled'],
  ready: ['completed', 'cancelled'],
  on_hold: ['waiting', 'cancelled'],
  completed: [],
  cancelled: [],
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export const ACTIVE_STATUSES: OrderStatus[] = ['waiting', 'processing', 'on_hold', 'quality_check', 'ready']
export const BOARD_COLUMNS: OrderStatus[] = ['waiting', 'processing', 'on_hold', 'quality_check', 'ready']

/** Kata kerja tombol aksi cepat per transisi */
export const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  processing: 'Kerjakan',
  quality_check: 'Ke pemeriksaan',
  ready: 'Siap diambil',
  completed: 'Serahkan / selesai',
  on_hold: 'Tunda',
  waiting: 'Lanjutkan',
  cancelled: 'Batalkan',
}

/** Transisi "maju" utama untuk tombol cepat */
export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  waiting: 'processing',
  processing: 'quality_check',
  quality_check: 'ready',
  ready: 'completed',
  on_hold: 'waiting',
}

export const PRIORITY_META: Record<Priority, { label: string; rank: number }> = {
  normal: { label: 'Normal', rank: 0 },
  urgent: { label: 'Mendesak', rank: 1 },
  very_urgent: { label: 'Sangat mendesak', rank: 2 },
}

/** Timeline publik */
export const PUBLIC_STEPS = [
  { key: 'received', label: 'Pesanan diterima' },
  { key: 'waiting', label: 'Menunggu antrean' },
  { key: 'processing', label: 'Sedang dikerjakan' },
  { key: 'quality_check', label: 'Pemeriksaan hasil' },
  { key: 'ready', label: 'Siap diambil' },
  { key: 'completed', label: 'Selesai' },
] as const

export type StepState = 'done' | 'current' | 'upcoming'
export interface PublicStep { key: string; label: string; state: StepState; at: string | null }

/**
 * Susun timeline publik dari riwayat status. Pure function (diuji).
 * on_hold: langkah terakhir yang tercapai tetap "done", tampil sebagai current dengan label Tertunda.
 */
export function buildPublicTimeline(o: Pick<PublicOrder, 'status' | 'received_at' | 'history'>): PublicStep[] {
  const firstAt = (s: OrderStatus): string | null => o.history.find((h) => h.status === s)?.at ?? null
  const reached: Record<string, string | null> = {
    received: o.received_at,
    waiting: o.received_at,
    processing: firstAt('processing'),
    quality_check: firstAt('quality_check'),
    ready: firstAt('ready'),
    completed: firstAt('completed'),
  }
  const order = PUBLIC_STEPS.map((s) => s.key as string)
  let currentKey: string
  switch (o.status) {
    case 'on_hold': {
      // langkah terakhir yang pernah tercapai
      const lastReached = [...order].reverse().find((k) => reached[k] && k !== 'completed') ?? 'waiting'
      currentKey = lastReached
      break
    }
    case 'cancelled': currentKey = 'cancelled'; break
    case 'completed': currentKey = 'completed'; break
    default: currentKey = o.status
  }
  const curIdx = currentKey === 'cancelled'
    ? Math.max(0, order.reduce((acc, k, i) => (reached[k] ? i : acc), 0))
    : order.indexOf(currentKey)

  return PUBLIC_STEPS.map((s, i) => {
    let state: StepState = i < curIdx ? 'done' : i === curIdx ? 'current' : 'upcoming'
    if (o.status === 'completed') state = 'done'
    if (o.status === 'cancelled' && i <= curIdx) state = 'done'
    if (o.status === 'cancelled' && i > curIdx) state = 'upcoming'
    return { key: s.key, label: s.label, state, at: reached[s.key] ?? null }
  })
}
