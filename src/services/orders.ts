import { supabase } from '../lib/supabase'
import { sanitizeSearch } from '../lib/format'
import { normalizeWhatsApp } from '../lib/pkl'
import { ACTIVE_STATUSES } from '../lib/status'
import type {
  Attachment, Order, OrderInput, OrderRow, OrderStatus, Priority, PriorityLog, StatusLog,
} from '../types/db'

const SELECT = '*'

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

/** Nomor WhatsApp admin juga selalu disimpan diawali 0 (bukan 62/+62). */
function normalizePhoneInput(raw: string): string {
  if (!raw.trim()) return ''
  const wa = normalizeWhatsApp(raw)
  if (!wa.ok) throw new Error(wa.error)
  return wa.value
}

/** Payload ke RPC create_order: string kosong dipertahankan, database yang menormalkan. */
function toPayload(i: Partial<OrderInput>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...i }
  if (typeof out.customer_phone === 'string') out.customer_phone = normalizePhoneInput(out.customer_phone)
  return out
}

export async function createOrder(input: OrderInput, draft = false): Promise<Order> {
  const res = await supabase.rpc('create_order', { p: toPayload(input), p_draft: draft })
  return unwrap(res) as unknown as Order
}

export async function updateOrder(id: string, patch: Partial<OrderInput>): Promise<void> {
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'customer_phone' && typeof v === 'string') {
      clean[k] = normalizePhoneInput(v) || null
    } else {
      clean[k] = typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v
    }
  }
  const res = await supabase.from('orders').update(clean).eq('id', id)
  if (res.error) throw new Error(res.error.message)
}

export async function changeStatus(id: string, to: OrderStatus, reason?: string, note?: string): Promise<Order> {
  const res = await supabase.rpc('change_status', {
    p_order_id: id, p_to: to, p_reason: reason?.trim() || null, p_note: note?.trim() || null,
  })
  return unwrap(res) as unknown as Order
}

export async function setPriority(id: string, priority: Priority, reason: string): Promise<Order> {
  const res = await supabase.rpc('set_priority', { p_order_id: id, p_priority: priority, p_reason: reason })
  return unwrap(res) as unknown as Order
}

export async function takeNext(): Promise<Order | null> {
  const res = await supabase.rpc('take_next_order')
  const o = unwrap(res) as unknown as Order | null
  return o && o.id ? o : null
}

export async function publishDraft(id: string): Promise<Order> {
  return unwrap(await supabase.rpc('publish_draft', { p_order_id: id })) as unknown as Order
}

export async function softDelete(id: string): Promise<void> {
  const res = await supabase.rpc('soft_delete_order', { p_order_id: id })
  if (res.error) throw new Error(res.error.message)
}

export async function regenerateToken(orderId: string): Promise<string> {
  return unwrap(await supabase.rpc('regenerate_tracking_token', { p_order_id: orderId })) as string
}

export async function getActiveToken(orderId: string): Promise<string | null> {
  const res = await supabase.from('tracking_tokens').select('token')
    .eq('order_id', orderId).eq('is_active', true).order('created_at', { ascending: false }).limit(1)
  return unwrap(res)?.[0]?.token ?? null
}

/** Semua pesanan aktif (non-draft) + posisi antrean dari view v_queue (urutan dari SERVER). */
export async function fetchBoard(): Promise<OrderRow[]> {
  const [orders, queue] = await Promise.all([
    supabase.from('orders').select(SELECT).in('status', ACTIVE_STATUSES)
      .eq('is_draft', false).is('deleted_at', null),
    supabase.from('v_queue').select('id, queue_position'),
  ])
  const rows = unwrap(orders) as unknown as OrderRow[]
  const pos = new Map((unwrap(queue) as { id: string; queue_position: number }[]).map((q) => [q.id, q.queue_position]))
  return rows.map((r) => ({ ...r, queue_position: pos.get(r.id) ?? null }))
}

export async function fetchDrafts(): Promise<OrderRow[]> {
  const res = await supabase.from('orders').select(SELECT).eq('is_draft', true)
    .is('deleted_at', null).order('created_at', { ascending: false })
  return unwrap(res) as unknown as OrderRow[]
}

export interface DetailBundle {
  order: OrderRow
  statusLogs: StatusLog[]
  priorityLogs: PriorityLog[]
  attachments: Attachment[]
}

export async function fetchDetail(id: string): Promise<DetailBundle> {
  const [o, s, p, a, qp] = await Promise.all([
    supabase.from('orders').select(SELECT).eq('id', id).maybeSingle(),
    supabase.from('order_status_logs').select('*').eq('order_id', id).order('created_at').order('id'),
    supabase.from('order_priority_logs').select('*').eq('order_id', id).order('created_at').order('id'),
    supabase.from('order_attachments').select('*').eq('order_id', id).is('deleted_at', null).order('created_at'),
    supabase.from('v_queue').select('queue_position').eq('id', id).maybeSingle(),
  ])
  const order = unwrap(o) as unknown as OrderRow | null
  if (!order || order.deleted_at) throw new Error('Pendaftaran tidak ditemukan')
  order.queue_position = (qp.data as { queue_position: number } | null)?.queue_position ?? null
  return {
    order,
    statusLogs: unwrap(s) as StatusLog[],
    priorityLogs: unwrap(p) as PriorityLog[],
    attachments: unwrap(a) as Attachment[],
  }
}

export interface HistoryFilter {
  q: string
  status: '' | 'completed' | 'cancelled'
  from: string // yyyy-mm-dd
  to: string
  page: number
  pageSize: number
}

export async function fetchHistory(f: HistoryFilter): Promise<{ rows: OrderRow[]; count: number }> {
  let q = supabase.from('orders').select(SELECT, { count: 'exact' })
    .in('status', f.status ? [f.status] : ['completed', 'cancelled']).is('deleted_at', null)
  const term = sanitizeSearch(f.q)
  if (term) q = q.or(`order_code.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%,job_name.ilike.%${term}%,pkl_place.ilike.%${term}%`)
  if (f.from) q = q.gte('received_at', new Date(`${f.from}T00:00:00`).toISOString())
  if (f.to) q = q.lt('received_at', new Date(new Date(`${f.to}T00:00:00`).getTime() + 86_400_000).toISOString())
  const from = (f.page - 1) * f.pageSize
  const res = await q.order('received_at', { ascending: false }).range(from, from + f.pageSize - 1)
  if (res.error) throw new Error(res.error.message)
  return { rows: (res.data ?? []) as unknown as OrderRow[], count: res.count ?? 0 }
}
