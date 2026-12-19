import { AlertTriangle, ChevronsUp, ChevronUp } from 'lucide-react'
import { STATUS_META, PRIORITY_META } from '../lib/status'
import { PAYMENT_LABEL } from '../lib/money'
import { cn } from '../lib/cn'
import type { OrderStatus, PaymentStatus, Priority } from '../types/db'

const TONE: Record<string, string> = {
  waiting: 'bg-st-waiting/15 text-st-waiting',
  processing: 'bg-st-processing/15 text-st-processing',
  hold: 'bg-st-hold/15 text-st-hold',
  check: 'bg-st-check/15 text-st-check',
  ready: 'bg-st-ready/15 text-st-ready',
  done: 'bg-st-done/15 text-st-done',
  cancel: 'bg-st-cancel/15 text-st-cancel',
}

const base = 'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold'

export function StatusBadge({ status, short, className }: { status: OrderStatus; short?: boolean; className?: string }) {
  const m = STATUS_META[status]
  return <span className={cn(base, TONE[m.tone], className)}>{short ? m.short : m.label}</span>
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === 'normal') return null
  const very = priority === 'very_urgent'
  const Icon = very ? ChevronsUp : ChevronUp
  return (
    <span className={cn(base, very ? 'bg-danger/15 text-danger' : 'bg-st-hold/15 text-st-hold')}>
      <Icon className="h-3.5 w-3.5" />{PRIORITY_META[priority].label}
    </span>
  )
}

export function PayBadge({ status }: { status: PaymentStatus }) {
  const cls = status === 'paid' ? TONE.done : status === 'partial' ? TONE.hold : TONE.waiting
  return <span className={cn(base, cls)}>{PAYMENT_LABEL[status]}</span>
}

export function LateBadge() {
  return <span className={cn(base, 'bg-danger/15 text-danger')}><AlertTriangle className="h-3.5 w-3.5" />Terlambat</span>
}
