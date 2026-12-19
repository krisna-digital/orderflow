import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { Button, Textarea } from './ui'
import { useIsDesktop } from '../hooks/useMedia'

/** Modal: dialog tengah pada layar lebar, bottom sheet pada smartphone. */
export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean
}) {
  const desktop = useIsDesktop()
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    panel.current?.focus()
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey) }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <motion.div
            className="absolute inset-0 bg-black/50"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
          />
          <motion.div
            ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
            data-lenis-prevent
            className={`relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-surface shadow-xl outline-none sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
            initial={desktop ? { opacity: 0, scale: 0.96 } : { y: '100%' }}
            animate={desktop ? { opacity: 1, scale: 1 } : { y: 0 }}
            exit={desktop ? { opacity: 0, scale: 0.96 } : { y: '100%' }}
            transition={{ type: 'tween', duration: 0.2 }}
          >
            <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line sm:hidden" />
            <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3 sm:px-5">
              <h2 id={titleId} className="min-w-0 truncate font-bold">{title}</h2>
              <button onClick={onClose} aria-label="Tutup" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-subtle">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5">{children}</div>
            {footer && (
              <div className="flex flex-col-reverse gap-2 border-t border-line px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:flex-row sm:justify-end sm:px-5 sm:pb-4">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Dialog konfirmasi dengan alasan opsional/wajib. Tombol penuh lebar di mobile agar mudah ditekan satu tangan. */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Ya, lanjutkan', danger, reason, onConfirm, onClose }: {
  open: boolean; title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean
  reason?: { label: string; required: boolean; placeholder?: string }
  onConfirm: (reason: string) => Promise<void> | void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (open) { setText(''); setErr(null); setBusy(false) } }, [open])

  async function go() {
    if (reason?.required && text.trim().length < 3) { setErr('Alasan wajib diisi (minimal 3 karakter)'); return }
    setBusy(true); setErr(null)
    try { await onConfirm(text.trim()) } catch (e) { setErr((e as Error).message); setBusy(false); return }
    setBusy(false)
  }

  return (
    <Modal
      open={open} onClose={busy ? () => undefined : onClose} title={title}
      footer={<>
        <Button variant="secondary" size="lg" onClick={onClose} disabled={busy}>Batal</Button>
        <Button variant={danger ? 'danger' : 'primary'} size="lg" loading={busy} onClick={go}>{confirmLabel}</Button>
      </>}
    >
      {message && <div className="mb-3 text-sm text-muted">{message}</div>}
      {reason && (
        <label className="block">
          <span className="label">{reason.label}{reason.required && <span className="text-danger"> *</span>}</span>
          <Textarea value={text} onChange={(e) => { setText(e.target.value); setErr(null) }} placeholder={reason.placeholder} autoFocus />
        </label>
      )}
      {err && <p className="err mt-2" role="alert">{err}</p>}
    </Modal>
  )
}
