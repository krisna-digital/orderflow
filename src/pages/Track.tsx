import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, FilePlus2, MessageCircle, PauseCircle, Search, XCircle } from 'lucide-react'
import { BrandMark } from '../components/Brand'
import { Button, Input, Skeleton } from '../components/ui'
import { StatusBadge } from '../components/badges'
import { StepTimeline } from '../components/Timeline'
import { SmoothScroll } from '../components/SmoothScroll'
import { env } from '../lib/env'
import { formatDateTime } from '../lib/format'
import { buildPublicTimeline } from '../lib/status'
import { normalizePhone } from '../lib/whatsapp'
import { trackOrder } from '../services/tracking'
import type { PublicOrder } from '../types/db'

export default function Track() {
  const [params, setParams] = useSearchParams()
  const [code, setCode] = useState(params.get('k') ?? '')
  const [order, setOrder] = useState<PublicOrder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const active = useRef<string>('')
  const abort = useRef<AbortController | null>(null)

  const search = useCallback(async (value: string, silent = false) => {
    const v = value.trim()
    if (!v) { setError('Masukkan kode lacak Anda'); return }
    abort.current?.abort()
    const ctl = new AbortController(); abort.current = ctl
    if (!silent) { setLoading(true); setError(null) }
    const r = await trackOrder(v, ctl.signal)
    if (ctl.signal.aborted) return
    if (r.kind === 'found') { setOrder(r.order); setError(null); active.current = v }
    else if (!silent || r.kind === 'not_found') { setOrder(null); setError(r.message || 'Terjadi kesalahan'); active.current = '' }
    setLoading(false)
  }, [])

  useEffect(() => { const k = params.get('k'); if (k) void search(k) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Pembaruan ringan: polling 20 detik saat halaman terlihat
  useEffect(() => {
    if (!order) return
    const t = setInterval(() => { if (document.visibilityState === 'visible' && active.current) void search(active.current, true) }, 20_000)
    return () => clearInterval(t)
  }, [order, search])

  function submit(e: FormEvent) {
    e.preventDefault()
    setParams(code.trim() ? { k: code.trim() } : {}, { replace: true })
    void search(code)
  }

  const wa = normalizePhone(order?.shop.whatsapp || env.publicWhatsapp)
  const steps = order ? buildPublicTimeline(order) : []
  const onHold = order?.status === 'on_hold'

  return (
    <div className="min-h-dvh bg-app">
      <SmoothScroll />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark size={36} />
            <div className="min-w-0 leading-tight"><p className="truncate text-sm font-bold">{order?.shop.name || env.brandName}</p><p className="truncate text-xs text-muted">Lacak Laporan PKL</p></div>
          </div>
          <Link to="/form" className="btn-ghost btn-sm shrink-0"><FilePlus2 className="h-4 w-4" />Isi formulir</Link>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-4 px-4 py-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <form onSubmit={submit} className="card p-4">
          <label htmlFor="code" className="label">Kode lacak</label>
          <Input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX"
            autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={24} className="font-mono tracking-wider" />
          <p className="hint">Kode lacak tertera pada nota atau dikirim melalui WhatsApp.</p>
          <Button type="submit" size="lg" block icon={Search} loading={loading} className="mt-3">Lacak laporan</Button>
        </form>

        {error && (
          <div role="alert" className="card flex gap-3 border-danger/40 p-4">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" /><p className="text-sm">{error}</p>
          </div>
        )}
        {loading && !order && <Skeleton className="h-64" />}

        {order && (
          <section className="card space-y-5 p-4 sm:p-5" aria-live="polite">
            <div>
              <p className="text-xs text-muted">Nomor pesanan</p>
              <p className="break-all font-mono text-xl font-bold text-brand">{order.order_code}</p>
              <p className="mt-1 font-semibold">{order.job_name || 'Laporan PKL'}</p>
              <div className="mt-2"><StatusBadge status={order.status} className="!px-3 !py-1.5 !text-sm" /></div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-muted">Diterima</dt><dd className="font-medium">{formatDateTime(order.received_at)}</dd></div>
                {order.estimated_completion && !['completed', 'cancelled'].includes(order.status) &&
                  <div><dt className="text-muted">Estimasi selesai</dt><dd className="font-medium">{formatDateTime(order.estimated_completion)}</dd></div>}
              </dl>
            </div>

            {order.status === 'ready' && (
              <div className="flex gap-3 rounded-xl bg-st-ready/10 p-3 text-st-ready"><CheckCircle2 className="h-5 w-5 shrink-0" />
                <p className="text-sm font-medium">Laporan PKL Anda sudah siap diambil di {order.shop.name}.</p></div>
            )}
            {order.status === 'completed' && (
              <div className="flex gap-3 rounded-xl bg-st-done/10 p-3 text-st-done"><CheckCircle2 className="h-5 w-5 shrink-0" />
                <p className="text-sm font-medium">Laporan PKL telah selesai{order.completed_at ? ` pada ${formatDateTime(order.completed_at)}` : ''}. Terima kasih.</p></div>
            )}
            {onHold && (
              <div className="flex gap-3 rounded-xl bg-st-hold/10 p-3 text-st-hold"><PauseCircle className="h-5 w-5 shrink-0" />
                <p className="text-sm font-medium">Laporan PKL Anda sedang tertunda. Hubungi kami untuk informasi lebih lanjut.</p></div>
            )}
            {order.status === 'cancelled' && (
              <div className="flex gap-3 rounded-xl bg-st-cancel/10 p-3 text-st-cancel"><XCircle className="h-5 w-5 shrink-0" />
                <p className="text-sm font-medium">Laporan PKL ini telah dibatalkan{order.cancelled_at ? ` pada ${formatDateTime(order.cancelled_at)}` : ''}. Hubungi kami bila ada pertanyaan.</p></div>
            )}

            <div>
              <h2 className="mb-4 font-semibold">Progres laporan</h2>
              <StepTimeline steps={steps} holdLabel={onHold ? 'Tertunda' : undefined} />
            </div>

            {wa && (
              <a className="btn-primary btn-lg w-full" target="_blank" rel="noopener noreferrer"
                href={`https://wa.me/${wa}?text=${encodeURIComponent(`Halo ${order.shop.name}, saya ingin menanyakan laporan PKL ${order.order_code}.`)}`}>
                <MessageCircle className="h-5 w-5" />Hubungi via WhatsApp
              </a>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
