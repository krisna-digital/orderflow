export type OrderStatus =
  | 'waiting' | 'processing' | 'on_hold' | 'quality_check' | 'ready' | 'completed' | 'cancelled'
export type Priority = 'normal' | 'urgent' | 'very_urgent'
export type PaymentStatus = 'unpaid' | 'partial' | 'paid'

export interface Category {
  id: string
  name: string
  sort_order: number
  is_active: boolean
}

export interface Order {
  id: string
  seq: number
  order_code: string
  customer_name: string
  customer_phone: string | null
  category_id: string | null
  job_name: string
  specification: string | null
  size: string | null
  material: string | null
  quantity: number
  color: string | null
  notes: string | null
  admin_notes: string | null
  received_at: string
  deadline: string | null
  estimated_completion: string | null
  status: OrderStatus
  priority: Priority
  hold_reason: string | null
  held_at: string | null
  started_at: string | null
  completed_at: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  price: number
  discount: number
  down_payment: number
  total: number
  balance: number
  payment_status: PaymentStatus
  is_draft: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

/** Order + nama kategori (hasil join) */
export interface OrderRow extends Order {
  category?: { name: string } | null
  queue_position?: number | null
}

export interface StatusLog {
  id: number
  order_id: string
  from_status: OrderStatus | null
  to_status: OrderStatus
  reason: string | null
  note: string | null
  created_at: string
}

export interface PriorityLog {
  id: number
  order_id: string
  kind: 'priority_change' | 'queue_skip'
  previous_priority: Priority
  new_priority: Priority
  reason: string
  original_queue_position: number | null
  new_queue_position: number | null
  original_received_at: string
  created_at: string
}

export interface Attachment {
  id: string
  order_id: string
  storage_path: string
  file_name: string
  mime_type: string | null
  size_bytes: number | null
  created_at: string
  deleted_at: string | null
}

export interface OrderInput {
  customer_name: string
  customer_phone: string
  category_id: string
  job_name: string
  specification: string
  size: string
  material: string
  quantity: number
  color: string
  notes: string
  admin_notes: string
  deadline: string
  estimated_completion: string
  price: number
  discount: number
  down_payment: number
}

export interface QueueItem {
  id: string
  order_code: string
  customer_name: string
  job_name: string
  priority: Priority
  deadline: string | null
  received_at: string
  position: number
}

export interface DashboardStats {
  active: number
  waiting: number
  processing: number
  on_hold: number
  quality_check: number
  ready: number
  completed_today: number
  late: number
  next_queue: QueueItem[]
  due_soon: { id: string; order_code: string; customer_name: string; job_name: string; status: OrderStatus; deadline: string }[]
  recent_activity: {
    order_id: string; order_code: string; customer_name: string
    from_status: OrderStatus | null; to_status: OrderStatus; at: string
  }[]
  chart: { day: string; incoming: number; completed: number }[]
}

export interface ReportSummary {
  incoming: number
  completed: number
  cancelled: number
  late: number
  on_hold: number
  avg_production_seconds: number | null
  total_transaction: number
  total_paid: number
  total_balance: number
}

export interface PublicOrder {
  order_code: string
  job_name: string
  received_at: string
  status: OrderStatus
  estimated_completion: string | null
  completed_at: string | null
  cancelled_at: string | null
  history: { status: OrderStatus; at: string }[]
  shop: { name: string; whatsapp: string }
}

export interface AppSettingsMap {
  business: { name: string; address: string; whatsapp: string; logo_path: string }
  general: { timezone: string; default_eta_days: number }
  order_number: { prefix: string }
  receipt: { default_format: '80mm' | '58mm' | 'a4'; footer: string }
}
