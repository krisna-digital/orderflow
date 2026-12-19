import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Briefcase, Clock, FileUp, ImageIcon, Save, Trash2, User, Wallet } from 'lucide-react'
import { Button, Field, Input, Section, Select, Textarea } from './ui'
import { MoneyInput } from './MoneyInput'
import { ConfirmDialog } from './Modal'
import { PayBadge } from './badges'
import { useAppData } from '../hooks/useAppData'
import { computeTotals, formatRupiah } from '../lib/money'
import { formatBytes, fromLocalInput, toLocalInput } from '../lib/format'
import { MAX_FILE_BYTES } from '../services/files'
import type { OrderInput } from '../types/db'

export const emptyInput = (etaDays = 0): OrderInput => ({
  customer_name: '', customer_phone: '', category_id: '', job_name: '', specification: '', size: '', material: '',
  quantity: 1, color: '', notes: '', admin_notes: '', deadline: '',
  estimated_completion: etaDays > 0 ? new Date(Date.now() + etaDays * 86_400_000).toISOString() : '',
  price: 0, discount: 0, down_payment: 0,
})

type Errors = Partial<Record<keyof OrderInput, string>>

export function validateInput(v: OrderInput): Errors {
  const e: Errors = {}
  if (!v.customer_name.trim()) e.customer_name = 'Nama pelanggan wajib diisi'
  if (v.customer_phone.trim() && !/^[0-9+][0-9 +()-]{5,19}$/.test(v.customer_phone.trim())) e.customer_phone = 'Nomor tidak valid (contoh: 081234567890)'
  if (!v.job_name.trim()) e.job_name = 'Nama pekerjaan wajib diisi'
  if (!Number.isInteger(v.quantity) || v.quantity < 1) e.quantity = 'Jumlah minimal 1'
  const t = computeTotals(v.price, v.discount, v.down_payment)
  if (v.discount > v.price) e.discount = 'Diskon tidak boleh melebihi harga'
  else if (v.down_payment > t.total) e.down_payment = 'DP tidak boleh melebihi total'
  return e
}

export function OrderForm({ initial, mode, onSubmit, onDraft, submitting }: {
  initial: OrderInput
  mode: 'create' | 'edit'
  onSubmit: (v: OrderInput, files: File[]) => Promise<void>
  onDraft?: (v: OrderInput, files: File[]) => Promise<void>
  submitting?: boolean
}) {
  const { categories } = useAppData()
  const [v, setV] = useState<OrderInput>(initial)
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<Errors>({})
  const [confirm, setConfirm] = useState(false)
  const [fileErr, setFileErr] = useState<string | null>(null)

  useEffect(() => setV(initial), [initial])
  const set = <K extends keyof OrderInput>(k: K, val: OrderInput[K]) => { setV((p) => ({ ...p, [k]: val })); setErrors((p) => ({ ...p, [k]: undefined })) }
  const totals = useMemo(() => computeTotals(v.price, v.discount, v.down_payment), [v.price, v.discount, v.down_payment])
  const previews = useMemo(() => files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null)), [files])
  useEffect(() => () => previews.forEach((p) => p && URL.revokeObjectURL(p)), [previews])

  const payload = (): OrderInput => ({ ...v, deadline: v.deadline, estimated_completion: v.estimated_completion })

  function onPick(list: FileList | null) {
    if (!list) return
    const picked = Array.from(list)
    const tooBig = picked.filter((f) => f.size > MAX_FILE_BYTES)
    setFileErr(tooBig.length ? `Melebihi 50 MB: ${tooBig.map((f) => f.name).join(', ')}` : null)
    setFiles((p) => [...p, ...picked.filter((f) => f.size <= MAX_FILE_BYTES)])
  }

  function trySubmit(e: FormEvent) {
    e.preventDefault()
    const er = validateInput(v)
    setErrors(er)
    if (Object.keys(er).length) {
      document.querySelector('[role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    setConfirm(true)
  }

  return (
    <form onSubmit={trySubmit} className="space-y-4" noValidate>
      <Section title="Informasi pelanggan" icon={User}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama pelanggan" required error={errors.customer_name}>
            <Input value={v.customer_name} maxLength={120} autoComplete="off" onChange={(e) => set('customer_name', e.target.value)} />
          </Field>
          <Field label="Nomor WhatsApp" hint="Opsional. Contoh: 081234567890" error={errors.customer_phone}>
            <Input type="tel" inputMode="tel" value={v.customer_phone} onChange={(e) => set('customer_phone', e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section title="Informasi pekerjaan" icon={Briefcase}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kategori pekerjaan">
            <Select value={v.category_id} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">Pilih kategori</option>
              {categories.filter((c) => c.is_active || c.id === v.category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Nama pekerjaan" required error={errors.job_name}>
            <Input value={v.job_name} maxLength={160} onChange={(e) => set('job_name', e.target.value)} placeholder="mis. Spanduk grand opening" />
          </Field>
          <Field label="Ukuran"><Input value={v.size} onChange={(e) => set('size', e.target.value)} placeholder="mis. 3 x 1 m / A4" /></Field>
          <Field label="Bahan"><Input value={v.material} onChange={(e) => set('material', e.target.value)} placeholder="mis. Flexi 280gr" /></Field>
          <Field label="Jumlah" required error={errors.quantity}>
            <Input type="number" inputMode="numeric" min={1} value={v.quantity || ''} onChange={(e) => set('quantity', Number(e.target.value))} />
          </Field>
          <Field label="Warna"><Input value={v.color} onChange={(e) => set('color', e.target.value)} placeholder="mis. Full color" /></Field>
          <Field label="Detail spesifikasi" className="sm:col-span-2"><Textarea value={v.specification} onChange={(e) => set('specification', e.target.value)} /></Field>
          <Field label="Catatan pekerjaan" className="sm:col-span-2"><Textarea value={v.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
          <Field label="Catatan admin (internal)" hint="Tidak pernah ditampilkan kepada pelanggan." className="sm:col-span-2">
            <Textarea value={v.admin_notes} onChange={(e) => set('admin_notes', e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section title="Waktu" icon={Clock}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Waktu masuk" hint="Diisi otomatis oleh database saat disimpan dan menjadi dasar antrean FIFO.">
            <Input value="Otomatis" disabled />
          </Field>
          <Field label="Deadline (opsional)" hint="Deadline tidak mengubah urutan FIFO.">
            <Input type="datetime-local" value={toLocalInput(v.deadline)} onChange={(e) => set('deadline', fromLocalInput(e.target.value))} />
          </Field>
          <Field label="Estimasi selesai (tampil ke pelanggan)" className="sm:col-span-2">
            <Input type="datetime-local" value={toLocalInput(v.estimated_completion)} onChange={(e) => set('estimated_completion', fromLocalInput(e.target.value))} />
          </Field>
        </div>
      </Section>

      <Section title="Pembayaran" icon={Wallet} action={<PayBadge status={totals.status} />}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Harga"><MoneyInput value={v.price} onChange={(n) => set('price', n)} /></Field>
          <Field label="Diskon (opsional)" error={errors.discount}><MoneyInput value={v.discount} onChange={(n) => set('discount', n)} /></Field>
          <Field label="DP" error={errors.down_payment}><MoneyInput value={v.down_payment} onChange={(n) => set('down_payment', n)} /></Field>
          <div className="rounded-xl bg-subtle p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted">Total</span><b className="tabular-nums">{formatRupiah(totals.total)}</b></div>
            <div className="mt-1 flex justify-between"><span className="text-muted">Sisa pembayaran</span><b className="tabular-nums">{formatRupiah(totals.valid ? totals.balance : 0)}</b></div>
          </div>
        </div>
      </Section>

      {mode === 'create' && (
        <Section title="File desain / dokumen pendukung" icon={FileUp}>
          <label className="flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line p-4 text-center text-sm hover:bg-subtle">
            <FileUp className="h-6 w-6 text-muted" />
            <span className="font-medium">Pilih satu atau beberapa berkas</span>
            <span className="text-xs text-muted">Maksimal 50 MB per berkas</span>
            <input type="file" multiple className="sr-only" onChange={(e) => { onPick(e.target.files); e.target.value = '' }} />
          </label>
          {fileErr && <p className="err" role="alert">{fileErr}</p>}
          {files.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-line p-2">
                  {previews[i]
                    ? <img src={previews[i]!} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                    : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"><ImageIcon className="h-5 w-5" /></span>}
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{f.name}</p><p className="text-xs text-muted">{formatBytes(f.size)}</p></div>
                  <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger hover:bg-danger/10" aria-label={`Hapus ${f.name}`}>
                    <Trash2 className="h-5 w-5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <div className="sticky bottom-[4.5rem] z-10 -mx-4 flex flex-col gap-2 border-t border-line bg-app/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        {mode === 'create' && onDraft && (
          <Button variant="secondary" size="lg" loading={submitting} onClick={() => {
            if (!v.customer_name.trim() || !v.job_name.trim()) { setErrors(validateInput(v)); return }
            void onDraft(payload(), files)
          }}>Simpan draft</Button>
        )}
        <Button type="submit" size="lg" icon={Save} loading={submitting}>{mode === 'create' ? 'Simpan pesanan' : 'Simpan perubahan'}</Button>
      </div>

      <ConfirmDialog
        open={confirm}
        title={mode === 'create' ? 'Simpan pesanan ini?' : 'Simpan perubahan?'}
        confirmLabel="Ya, simpan"
        message={
          <div className="space-y-1">
            <p><b>{v.customer_name}</b> — {v.job_name} ({v.quantity})</p>
            <p>Total {formatRupiah(totals.total)} · DP {formatRupiah(v.down_payment)} · Sisa {formatRupiah(totals.balance)}</p>
            {mode === 'create' && <p>Pesanan akan masuk antrean paling belakang. {files.length > 0 && `${files.length} berkas akan diunggah.`}</p>}
          </div>
        }
        onConfirm={async () => { setConfirm(false); await onSubmit(payload(), files) }}
        onClose={() => setConfirm(false)}
      />
    </form>
  )
}
