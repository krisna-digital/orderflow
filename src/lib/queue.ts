import type { Order } from '../types/db'
import { PRIORITY_META } from './status'

/**
 * Cermin urutan FIFO di database: prioritas (tinggi dulu) -> received_at -> seq.
 * Dipakai hanya untuk menyusun tampilan kolom non-antrean; urutan antrean "menunggu"
 * SELALU diambil dari view v_queue (queue_position) di server.
 */
export function compareFifo(
  a: Pick<Order, 'priority' | 'received_at' | 'seq'>,
  b: Pick<Order, 'priority' | 'received_at' | 'seq'>,
): number {
  const pr = PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank
  if (pr !== 0) return pr
  const t = new Date(a.received_at).getTime() - new Date(b.received_at).getTime()
  if (t !== 0) return t
  return a.seq - b.seq
}
