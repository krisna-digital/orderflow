import { useEffect, useState } from 'react'
import { qrDataUrl } from '../lib/qr'
import { Skeleton } from './ui'

export function QrCode({ value, size = 180, className }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void qrDataUrl(value, size * 2).then((u) => alive && setSrc(u))
    return () => { alive = false }
  }, [value, size])
  if (!src) return <Skeleton className={className} />
  return <img src={src} width={size} height={size} alt="QR Code tracking pesanan" className={className} style={{ imageRendering: 'pixelated' }} />
}
