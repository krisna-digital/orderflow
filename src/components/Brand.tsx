import { Layers } from 'lucide-react'
import { env } from '../lib/env'

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand text-white"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Layers style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  )
}

export function BrandName({ compact }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate text-sm font-bold tracking-wide">{env.appName}</span>
      {!compact && <span className="truncate text-xs text-muted">{env.brandName}</span>}
    </span>
  )
}
