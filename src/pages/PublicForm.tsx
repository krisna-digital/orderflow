import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle, CheckCircle2, ClipboardCheck, Copy, FileUp, RotateCcw, Search, Send, ShieldCheck,
} from 'lucide-react'
import { BrandMark } from '../components/Brand'
import { PklFields } from '../components/PklFields'
import { AttachmentPicker, type SelectedFile } from '../components/AttachmentPicker'
import { Button, Section } from '../components/ui'
import { copyText } from '../lib/clipboard'
import { env } from '../lib/env'
import {
  cleanSubmission, emptyPklText, filledCount, type PklFieldKey,
} from '../lib/pkl'
import { submitPublicOrder, type SubmitResult } from '../services/publicForm'

function trackingUrl(token: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${window.location.origin}${base}#/track?k=${encodeURIComponent(token)}`
}

type TextState = Record<PklFieldKey, string>

const emptyText = (): TextState => {
  const base = emptyPklText()
  return Object.fromEntries(Object.keys(base).map((k) => [k, ''])) as TextState
}

export default function PublicForm() {
  const [v, setV] = useState<TextState>(emptyText)
  const [foto, setFoto] = useState<SelectedFile[]>([])
  const [struktur, setStruktur] = useState<SelectedFile[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SubmitResult | null>(null)
  const [copied, setCopied] = useState<'code' | 'token' | 'link' | null>(null)
  const copiedTimer = useRef<number | null>(null)

  const setField = (key: PklFieldKey, value: string) => {
    setV((prev) => ({ ...prev, [key]: value }))
    setError(null)
  }

  async function copy(label: 'code' | 'token' | 'link', text: string) {
    const ok = await copyText(text)
    if (!ok) return
    setCopied(label)
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current)
    copiedTimer.current = window.setTimeout(() => setCopied(null), 1800)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(null)

    const clean = cleanSubmission(v)
    if (!clean.ok) { setError(clean.error); return }
    setBusy(true)
    try {
      const uploads = [
        ...foto.map((x) => ({ file: x.file, kind: 'foto_magang' as const })),
        ...struktur.map((x) => ({ file: x.file, kind: 'struktur_organisasi' as const })),
      ]
      const res = await submitPublicOrder(clean.data, uploads)
      setResult(res)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim formulir. Coba lagi nanti.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setV(emptyText())
    setFoto([])
    setStruktur([])
    setError(null)
    setResult(null)
    setCopied(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const parsed = cleanSubmission(v)
  const filled = filledCount(parsed.ok ? parsed.data : emptyPklText())

  return (
    <div className="min-h-dvh bg-app">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark size={36} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-bold">{env.brandName || 'KRISNA DIGITAL'}</p>
              <p className="truncate text-xs text-muted">Formulir Laporan PKL</p>
            </div>
          </div>
          <Link to="/track" className="btn-ghost btn-sm shrink-0"><Search className="h-4 w-4" />Lacak</Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 pb-10 pt-4 sm:pt-6">
        {result ? (
          <SuccessView
            result={result}
            copied={copied}
            onCopy={copy}
            onReset={reset}
          />
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <section className="card p-4 sm:p-5">
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">Formulir Laporan PKL</h1>
              <p className="mt-1 text-sm text-muted">
                Isi data laporan PKL / magang Anda. <b>Semua kolom bersifat opsional</b> — Anda dapat mengisi sebagian
                atau mengirimnya kosong. Setelah terkirim, Anda mendapatkan nomor pesanan dan kode lacak.
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-subtle px-2.5 py-1.5 text-muted">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand" />Tanpa login
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-subtle px-2.5 py-1.5 text-muted">
                  <ClipboardCheck className="h-3.5 w-3.5 text-brand" />{filled} kolom terisi
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-subtle px-2.5 py-1.5 text-muted">
                  <FileUp className="h-3.5 w-3.5 text-brand" />{foto.length + struktur.length} lampiran
                </span>
              </div>
            </section>

            <PklFields value={v} onChange={setField} />

            <Section title="Lampiran" icon={FileUp}>
              <div className="grid gap-5">
                <AttachmentPicker kind="foto_magang" items={foto} onChange={setFoto} />
                <AttachmentPicker kind="struktur_organisasi" items={struktur} onChange={setStruktur} />
              </div>
              <p className="mt-3 text-xs text-muted">
                Unggah hanya foto/gambar atau dokumen yang diminta. Berkas video akan ditolak oleh sistem.
              </p>
            </Section>

            {error && (
              <div role="alert" className="card flex gap-3 border-danger/40 p-4">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
                <p className="text-sm">{error}</p>
              </div>
            )}

            <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-app/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:p-4">
              <Button type="submit" size="lg" block icon={Send} loading={busy}>
                {busy ? 'Mengirim formulir…' : 'Kirim formulir'}
              </Button>
              <p className="mt-2 text-center text-xs text-muted">
                Semua kolom opsional · Data hanya digunakan untuk pembuatan laporan PKL.
              </p>
            </div>
          </form>
        )}
      </main>
    </div>
  )
}

function SuccessView({ result, copied, onCopy, onReset }: {
  result: SubmitResult
  copied: 'code' | 'token' | 'link' | null
  onCopy: (label: 'code' | 'token' | 'link', text: string) => void | Promise<void>
  onReset: () => void
}) {
  const link = trackingUrl(result.tracking_token)
  return (
    <div className="space-y-4">
      <section className="card p-5 text-center sm:p-6">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-st-done/10 text-st-done">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <h1 className="mt-3 text-xl font-bold tracking-tight">Formulir berhasil dikirim</h1>
        <p className="mt-1 text-sm text-muted">
          Data Anda sudah masuk ke antrean pengelolaan. Simpan nomor pesanan dan kode lacak berikut.
        </p>

        <dl className="mt-5 space-y-3 text-left">
          <div className="rounded-xl border border-line bg-subtle/60 p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">Nomor pesanan</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-lg font-bold text-brand">{result.order_code}</span>
              <Button variant="secondary" size="sm" icon={Copy} className="ml-auto" onClick={() => void onCopy('code', result.order_code)}>
                {copied === 'code' ? 'Tersalin' : 'Salin'}
              </Button>
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-subtle/60 p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">Kode lacak</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-base font-bold tracking-wider">{result.tracking_token}</span>
              <Button variant="secondary" size="sm" icon={Copy} className="ml-auto" onClick={() => void onCopy('token', result.tracking_token)}>
                {copied === 'token' ? 'Tersalin' : 'Salin'}
              </Button>
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-subtle/60 p-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted">Link lacak</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-all font-mono text-xs text-muted">{link}</span>
              <Button variant="secondary" size="sm" icon={Copy} onClick={() => void onCopy('link', link)}>
                {copied === 'link' ? 'Tersalin' : 'Salin'}
              </Button>
            </dd>
          </div>
        </dl>

        {result.attachments > 0 && (
          <p className="mt-3 text-xs text-muted">{result.attachments} lampiran berhasil diunggah.</p>
        )}

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <Link to={`/track?k=${encodeURIComponent(result.tracking_token)}`} className="btn-primary btn-lg w-full">
            <Search className="h-5 w-5" />Lacak status
          </Link>
          <Button variant="secondary" size="lg" block icon={RotateCcw} onClick={onReset}>Isi formulir lagi</Button>
        </div>
      </section>

      <p className="text-center text-xs text-muted">
        Jika Anda kehilangan kode lacak, hubungi pengelola dengan menyebutkan nomor pesanan.
      </p>
    </div>
  )
}
