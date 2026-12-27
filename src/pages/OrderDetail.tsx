import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Banknote, Building2, CalendarClock, ClipboardList, Copy, Download, ExternalLink, FileSignature, FileText, History,
  Pencil, Printer, QrCode as QrIcon, RefreshCw, Trash2, Upload, UserRound,
} from 'lucide-react'
import { Button, ErrorState, InfoRow, Section, Skeleton } from '../components/ui'
import { LateBadge, PayBadge, PriorityBadge, StatusBadge } from '../components/badges'
import { ConfirmDialog } from '../components/Modal'
import { LogList } from '../components/Timeline'
import { QrCode } from '../components/QrCode'
import { WhatsAppActions } from '../components/WhatsAppActions'
import { SmoothScroll } from '../components/SmoothScroll'
import { useToast } from '../components/Toast'
import { useOrderActions } from '../components/OrderActions'
import { useAsync } from '../hooks/useAsync'
import { useOrdersRealtime } from '../hooks/useRealtime'
import { copyText } from '../lib/clipboard'
import { deadlineInfo, formatBytes, formatDateTime } from '../lib/format'
import { formatRupiah } from '../lib/money'
import { trackingUrl } from '../lib/qr'
import { UPLOAD_RULES, prepareAndCheck } from '../lib/pkl'
import { ACTION_LABEL, NEXT_STATUS, PRIORITY_META, STATUS_META, TRANSITIONS } from '../lib/status'
import { errMsg } from '../lib/supabase'
import { fetchDetail, getActiveToken, regenerateToken, softDelete, updateOrder } from '../services/orders'
import { deleteAttachment, isImage, signedUrl, uploadAttachments } from '../services/files'
import type { Attachment, AttachmentKind } from '../types/db'

function AttachmentItem({ a, onDelete }: { a: Attachment; onDelete: () => void }) {
  const [thumb, setThumb] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    if (isImage(a)) void signedUrl(a, 300).then((u) => alive && setThumb(u)).catch(() => undefined)
    return () => { alive = false }
  }, [a])
  async function open(download: boolean) {
    try { window.open(await signedUrl(a, 120, download), '_blank', 'noopener') } catch { /* gagal dibuka */ }
  }
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line p-2">
      {thumb ? <img src={thumb} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
        : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"><FileText className="h-5 w-5" /></span>}
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.file_name}</p><p className="text-xs text-muted">{formatBytes(a.size_bytes)}</p></div>
      <button onClick={() => void open(false)} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-subtle" aria-label={`Buka ${a.file_name}`}><ExternalLink className="h-5 w-5" /></button>
      <button onClick={() => void open(true)} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-subtle" aria-label={`Unduh ${a.file_name}`}><Download className="h-5 w-5" /></button>
      <button onClick={onDelete} className="flex h-11 w-11 items-center justify-center rounded-xl text-danger hover:bg-danger/10" aria-label={`Hapus ${a.file_name}`}><Trash2 className="h-5 w-5" /></button>
    </li>
  )
}

const Long = ({ value }: { value: string | null }) =>
  value ? <span className="whitespace-pre-wrap">{value}</span> : <>{value}</>

export default function OrderDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const { data, loading, error, reload } = useAsync(() => fetchDetail(id), [id])
  const tokenQ = useAsync(() => getActiveToken(id), [id])
  const actions = useOrderActions(() => { void reload() })
  useOrdersRealtime(() => { void reload() })
  const [busy, setBusy] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [regenOpen, setRegenOpen] = useState(false)
  const [delFile, setDelFile] = useState<Attachment | null>(null)

  if (loading) return <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>
  if (error || !data) return <ErrorState message={error ?? 'Data tidak ditemukan'} onRetry={() => void reload()} />

  const { order: o, statusLogs, priorityLogs, attachments } = data
  const token = tokenQ.data
  const url = token ? trackingUrl(token) : ''
  const dl = deadlineInfo(o.deadline)
  const finished = o.status === 'completed' || o.status === 'cancelled'
  const next = NEXT_STATUS[o.status]
  const foto = attachments.filter((a) => a.kind === 'foto_magang')
  const struktur = attachments.filter((a) => a.kind === 'struktur_organisasi')

  async function guard(fn: () => Promise<void>, okMsg?: string) {
    setBusy(true)
    try { await fn(); if (okMsg) toast(okMsg); await reload() } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(false) }
  }

  async function uploadMany(kind: AttachmentKind, list: FileList | null) {
    const files = Array.from(list ?? [])
    if (!files.length) return
    await guard(async () => {
      const items: { file: File; kind: AttachmentKind }[] = []
      for (const raw of files) {
        const { file, error: err } = await prepareAndCheck(raw, kind)
        if (err) { toast(err, 'error'); continue }
        items.push({ file, kind })
      }
      if (!items.length) return
      const r = await uploadAttachments(o.id, items)
      if (r.failed.length) toast(`Sebagian gagal: ${r.failed.join('; ')}`, 'error')
      else toast(`${r.ok} lampiran diunggah`)
    })
  }

  function uploadButton(kind: AttachmentKind) {
    const rule = UPLOAD_RULES[kind]
    return (
      <label className="btn-secondary btn-sm cursor-pointer">
        <Upload className="h-4 w-4" />Tambah {kind === 'foto_magang' ? 'Foto' : 'Struktur'}
        <input type="file" accept={rule.accept} multiple className="sr-only" disabled={busy}
          onChange={(e) => { const f = e.target.files; e.target.value = ''; void uploadMany(kind, f) }} />
      </label>
    )
  }

  const attachmentsBlock = (kind: AttachmentKind, list: Attachment[], label: string) => (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{label} ({list.length})</h3>
        {uploadButton(kind)}
      </div>
      {list.length === 0
        ? <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">Belum ada berkas.</p>
        : <ul className="grid gap-2 sm:grid-cols-2">{list.map((a) => <AttachmentItem key={a.id} a={a} onDelete={() => setDelFile(a)} />)}</ul>}
    </div>
  )

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <SmoothScroll />
      {actions.dialogs}

      <div className="card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <button onClick={async () => toast((await copyText(o.order_code)) ? 'Nomor antrean disalin' : 'Gagal menyalin', 'info')}
              className="flex min-h-[44px] items-center gap-2 font-mono text-xl font-bold text-brand" aria-label="Salin nomor antrean">
              {o.order_code}<Copy className="h-4 w-4" />
            </button>
            <p className="break-words font-semibold">{o.customer_name || 'Tanpa nama'}</p>
            <p className="break-words text-sm text-muted">{o.job_name || o.pkl_place || 'Tanpa nama pesanan'}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <StatusBadge status={o.status} /><PriorityBadge priority={o.priority} /><PayBadge status={o.payment_status} />
              {dl?.late && !finished && <LateBadge />}
              {o.is_draft && <span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold">Draft</span>}
              {o.queue_position != null && <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">Antrean #{o.queue_position}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/orders/${o.id}/edit`} className="btn-secondary btn-sm"><Pencil className="h-4 w-4" />Ubah</Link>
            <Link to={`/orders/${o.id}/receipt`} className="btn-secondary btn-sm"><Printer className="h-4 w-4" />Cetak tanda terima</Link>
          </div>
        </div>

        {!o.is_draft && !finished && (
          <div className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4">
            {next && <Button size="lg" onClick={() => actions.requestStatus(o, next)}>{ACTION_LABEL[next]}</Button>}
            {TRANSITIONS[o.status].filter((t) => t !== next && t !== 'cancelled').map((t) => (
              <Button key={t} variant="secondary" size="lg" onClick={() => actions.requestStatus(o, t)}>{ACTION_LABEL[t]}</Button>
            ))}
            <Button variant="secondary" size="lg" onClick={() => actions.requestPriority(o)}>Ubah prioritas</Button>
            <Button variant="danger" size="lg" onClick={() => actions.requestStatus(o, 'cancelled')}>Batalkan</Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Data Siswa" icon={UserRound}>
          <dl className="divide-y divide-line">
            <InfoRow label="Nama">{o.customer_name}</InfoRow>
            <InfoRow label="Nomor WhatsApp">{o.customer_phone}</InfoRow>
            <InfoRow label="Kelas / No. Absen">{o.class_no}</InfoRow>
            <InfoRow label="Kompetensi Keahlian">{o.competency}</InfoRow>
            <InfoRow label="NIS / NISN">{o.nis_nisn}</InfoRow>
          </dl>
        </Section>

        <Section title="Data PKL" icon={Building2}>
          <dl className="divide-y divide-line">
            <InfoRow label="Nama Pesanan">{o.job_name}</InfoRow>
            <InfoRow label="Tempat PKL">{o.pkl_place}</InfoRow>
            <InfoRow label="Tanggal PKL">{o.pkl_period}</InfoRow>
            <InfoRow label="Guru Pembimbing">{o.mentor_teacher}</InfoRow>
            <InfoRow label="Nama HRD Tempat PKL">{o.hrd_name}</InfoRow>
          </dl>
        </Section>
      </div>

      <Section title="Penandatangan Laporan" icon={FileSignature}>
        <dl className="grid gap-x-6 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
          <InfoRow label="Kepala Program Keahlian Perhotelan/Kuliner">{o.head_of_program}</InfoRow>
          <InfoRow label="Kepala Sekolah">{o.principal}</InfoRow>
          <InfoRow label="Waka Kurikulum">{o.vice_principal_curriculum}</InfoRow>
          <InfoRow label="Waka Humas">{o.vice_principal_humas}</InfoRow>
        </dl>
      </Section>

      <Section title="Jam & Kegiatan Selama Training" icon={CalendarClock}>
        <dl className="divide-y divide-line">
          <InfoRow label="Jam dan Kegiatan">{<Long value={o.training_activity} />}</InfoRow>
          <InfoRow label="Tugas Shift Pagi">{<Long value={o.morning_shift_tasks} />}</InfoRow>
          <InfoRow label="Tugas Shift Sore">{<Long value={o.evening_shift_tasks} />}</InfoRow>
        </dl>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Waktu" icon={History}>
          <dl className="divide-y divide-line">
            <InfoRow label="Waktu masuk">{formatDateTime(o.received_at)}</InfoRow>
            <InfoRow label="Deadline">{formatDateTime(o.deadline)}{dl && <span className={dl.late ? ' text-danger' : ' text-muted'}> ({dl.text})</span>}</InfoRow>
            <InfoRow label="Estimasi (publik)">{formatDateTime(o.estimated_completion)}</InfoRow>
            <InfoRow label="Mulai dikerjakan">{formatDateTime(o.started_at)}</InfoRow>
            <InfoRow label="Selesai">{formatDateTime(o.completed_at)}</InfoRow>
            {o.status === 'on_hold' && <InfoRow label="Alasan tunda">{o.hold_reason}</InfoRow>}
            {o.status === 'cancelled' && <InfoRow label="Alasan batal">{o.cancel_reason}</InfoRow>}
          </dl>
        </Section>

        <Section title="Pembayaran (diatur admin)" icon={Banknote} action={o.balance > 0 && !finished ? (
          <Button size="sm" variant="secondary" loading={busy} onClick={() => void guard(() => updateOrder(o.id, { down_payment: Number(o.total) }), 'Ditandai lunas')}>Lunasi</Button>
        ) : undefined}>
          <dl className="divide-y divide-line">
            <InfoRow label="Harga">{formatRupiah(o.price)}</InfoRow>
            <InfoRow label="Diskon">{formatRupiah(o.discount)}</InfoRow>
            <InfoRow label="Total">{formatRupiah(o.total)}</InfoRow>
            <InfoRow label="DP">{formatRupiah(o.down_payment)}</InfoRow>
            <InfoRow label="Sisa">{formatRupiah(o.balance)}</InfoRow>
          </dl>
        </Section>
      </div>

      <Section title={`Lampiran (${attachments.length})`} icon={ClipboardList}>
        <div className="grid gap-5">
          {attachmentsBlock('foto_magang', foto, 'Foto Magang')}
          {attachmentsBlock('struktur_organisasi', struktur, 'Struktur Organisasi Hotel')}
        </div>
      </Section>

      <Section title="Tracking pelanggan" icon={QrIcon}>
        {token ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <QrCode value={url} size={150} className="shrink-0 rounded-xl border border-line bg-white p-1" />
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <p className="text-sm text-muted">Kode lacak</p>
                <p className="font-mono text-xl font-bold tracking-wider">{token}</p>
                <p className="mt-1 break-all text-xs text-muted">{url}</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Button variant="secondary" size="sm" icon={Copy} onClick={async () => toast((await copyText(token)) ? 'Kode lacak disalin' : 'Gagal menyalin', 'info')}>Salin kode</Button>
                  <Button variant="secondary" size="sm" icon={Copy} onClick={async () => toast((await copyText(url)) ? 'Link disalin' : 'Gagal menyalin', 'info')}>Salin link</Button>
                  <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => setRegenOpen(true)}>Buat kode baru</Button>
                </div>
              </div>
            </div>
            {!o.is_draft && <WhatsAppActions order={o} token={token} />}
          </div>
        ) : <p className="text-sm text-muted">Memuat kode lacak…</p>}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Riwayat status" icon={History}>
          <LogList items={[...statusLogs].reverse().map((l) => ({
            id: l.id,
            title: l.from_status ? `${STATUS_META[l.from_status].label} → ${STATUS_META[l.to_status].label}` : STATUS_META[l.to_status].label,
            sub: [l.reason, l.note].filter(Boolean).join(' · ') || null, at: l.created_at,
          }))} />
        </Section>
        <Section title="Riwayat prioritas & antrean" icon={History}>
          <LogList items={[...priorityLogs].reverse().map((l) => ({
            id: l.id,
            title: l.kind === 'queue_skip'
              ? `Mendahului antrean (posisi asli ${l.original_queue_position ?? '-'})`
              : `${PRIORITY_META[l.previous_priority].label} → ${PRIORITY_META[l.new_priority].label} (posisi ${l.original_queue_position ?? '-'} → ${l.new_queue_position ?? '-'})`,
            sub: `${l.reason} · waktu masuk asli ${formatDateTime(l.original_received_at)}`, at: l.created_at,
          }))} />
        </Section>
      </div>

      {(finished || o.is_draft) && (
        <div className="flex justify-end"><Button variant="danger" icon={Trash2} onClick={() => setDelOpen(true)}>Hapus (arsipkan)</Button></div>
      )}

      <ConfirmDialog open={delOpen} danger title="Hapus data ini?" confirmLabel="Ya, hapus"
        message="Data disembunyikan dari semua daftar (soft delete) dan tercatat di audit log. Data tidak dihapus permanen."
        onConfirm={async () => { await softDelete(o.id); toast('Data dihapus'); nav('/history') }} onClose={() => setDelOpen(false)} />
      <ConfirmDialog open={regenOpen} title="Buat kode lacak baru?" confirmLabel="Ya, buat baru"
        message="Kode lama (dan QR pada tanda terima yang sudah tercetak) tidak berlaku lagi."
        onConfirm={async () => { await regenerateToken(o.id); setRegenOpen(false); await tokenQ.reload(); toast('Kode lacak baru dibuat') }} onClose={() => setRegenOpen(false)} />
      <ConfirmDialog open={Boolean(delFile)} danger title="Hapus lampiran?" confirmLabel="Ya, hapus"
        message={delFile?.file_name}
        onConfirm={async () => { if (delFile) { await deleteAttachment(delFile); setDelFile(null); toast('Lampiran dihapus'); await reload() } }} onClose={() => setDelFile(null)} />
    </div>
  )
}
