export type OrderStatus =
  | 'waiting' | 'processing' | 'on_hold' | 'quality_check' | 'ready' | 'completed' | 'cancelled'
export type Priority = 'normal' | 'urgent' | 'very_urgent'
export type PaymentStatus = 'unpaid' | 'partial' | 'paid'
export type AttachmentKind = 'foto_magang' | 'struktur_organisasi'

export interface Order {
  id: string
  seq: number
  order_code: string
  customer_name: string | null
  customer_phone: string | null
  /** Nama pesanan (placeholder: nama hotel training). Untuk kiriman publik = Tempat PKL. */
  job_name: string | null
  class_no: string | null
  competency: string | null
  nis_nisn: string | null
  pkl_place: string | null
  pkl_period: string | null
  mentor_teacher: string | null
  head_of_program: string | null
  principal: string | null
  vice_principal_curriculum: string | null
  vice_principal_humas: string | null
  hrd_name: string | null
  training_activity: string | null
  morning_shift_tasks: string | null
  evening_shift_tasks: string | null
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

/** Order + posisi antrean dari view v_queue */
export interface OrderRow extends Order {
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
  kind: AttachmentKind
  storage_path: string
  file_name: string
  mime_type: string | null
  size_bytes: number | null
  created_at: string
  deleted_at: string | null
}

/** Field teks formulir PKL (semua opsional). */
export interface OrderInput {
  customer_name: string
  customer_phone: string
  job_name: string
  class_no: string
  competency: string
  nis_nisn: string
  pkl_place: string
  pkl_period: string
  mentor_teacher: string
  head_of_program: string
  principal: string
  vice_principal_curriculum: string
  vice_principal_humas: string
  hrd_name: string
  training_activity: string
  morning_shift_tasks: string
  evening_shift_tasks: string
  deadline: string
  estimated_completion: string
  price: number
  discount: number
  down_payment: number
}

export interface QueueItem {
  id: string
  order_code: string
  customer_name: string | null
  job_name: string | null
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
  due_soon: { id: string; order_code: string; customer_name: string | null; job_name: string | null; status: OrderStatus; deadline: string }[]
  recent_activity: {
    order_id: string; order_code: string; customer_name: string | null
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
  job_name: string | null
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
