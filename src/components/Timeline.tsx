import { Check } from 'lucide-react'
import { cn } from '../lib/cn'
import { formatDateTime } from '../lib/format'
import type { PublicStep } from '../lib/status'

/** Timeline vertikal (nyaman di smartphone). Dipakai untuk tracking publik. */
export function StepTimeline({ steps, holdLabel }: { steps: PublicStep[]; holdLabel?: string }) {
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const last = i === steps.length - 1
        return (
          <li key={s.key} className="relative flex gap-4 pb-6 last:pb-0" aria-current={s.state === 'current' ? 'step' : undefined}>
            {!last && (
              <span className={cn('absolute left-[17px] top-9 h-[calc(100%-2.25rem)] w-0.5', s.state === 'done' ? 'bg-st-done' : 'bg-line')} />
            )}
            <span
              className={cn(
                'z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold',
                s.state === 'done' && 'border-st-done bg-st-done text-white',
                s.state === 'current' && (holdLabel ? 'border-st-hold bg-st-hold/15 text-st-hold' : 'border-brand bg-brand-soft text-brand'),
                s.state === 'upcoming' && 'border-line bg-surface text-muted',
              )}
            >
              {s.state === 'done' ? <Check className="h-5 w-5" /> : i + 1}
            </span>
            <div className="min-w-0 pt-1">
              <p className={cn('font-semibold', s.state === 'upcoming' && 'text-muted')}>{s.label}</p>
              {s.state === 'current' && holdLabel && <p className="text-sm font-medium text-st-hold">{holdLabel}</p>}
              {s.at && s.state !== 'upcoming' && <p className="text-xs text-muted">{formatDateTime(s.at)}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Daftar riwayat sederhana untuk admin. */
export function LogList({ items }: { items: { id: string | number; title: string; sub?: string | null; at: string }[] }) {
  if (items.length === 0) return <p className="text-sm text-muted">Belum ada riwayat.</p>
  return (
    <ol className="space-y-3">
      {items.map((it) => (
        <li key={it.id} className="flex gap-3">
          <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" />
          <div className="min-w-0">
            <p className="break-words text-sm font-medium">{it.title}</p>
            {it.sub && <p className="break-words text-sm text-muted">{it.sub}</p>}
            <p className="text-xs text-muted">{formatDateTime(it.at)}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
