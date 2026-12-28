import { useEffect, useState, type FormEvent } from 'react'
import { ClipboardList, Clock, FileUp, Save, Wallet } from 'lucide-react'
import { Button, Field, Input, Section } from './ui'
import { MoneyInput } from './MoneyInput'
import { ConfirmDialog } from './Modal'
import { PayBadge } from './badges'
import { PklFields } from './PklFields'
import { AttachmentPicker, type SelectedFile } from './AttachmentPicker'
import { computeTotals, formatRupiah } from '../lib/money'
import { normalizeWhatsApp } from '../lib/pkl'
import { fromLocalInput, toLocalInput } from '../lib/format'
import type { UploadFile } from '../services/files'
import type { OrderInput } from '../types/db'

export const emptyInput = (etaDays = 0): OrderInput => ({
  customer_name: '', customer_phone: '', job_name: '', class_no: '', competency: '', nis_nisn: '',
  pkl_place: '', pkl_period: '', mentor_teacher: '', head_of_program: '', principal: '',
  vice_principal_curriculum: '', vice_principal_humas: '', hrd_name: '',
  training_activity: '', morning_shift_tasks: '', evening_shift_tasks: '',
  deadline: '',
  estimated_completion: etaDays > 0 ? new Date(Date.now() + etaDays * 86_400_000).toISOString() : '',
  price: 0, discount: 0, down_payment: 0,
})

type Errors = Partial<Record<keyof OrderInput, string>>

export function validateInput(v: OrderInput): Errors {
  const e: Errors = {}
  const t = computeTotals(v.price, v.discount, v.down_payment)
  if (v.discount > v.price) e.discount = 'Diskon tidak boleh melebihi harga'
  else if (v.down_payment > t.total) e.down_payment = 'DP tidak boleh melebihi total'
  if (v.customer_phone.trim()) {
    const wa = normalizeWhatsApp(v.customer_phone)
    if (!wa.ok) e.customer_phone = wa.error
  }
  return e
}

export function OrderForm({ initial, mode, onSubmit, onDraft, submitting }: {
  initial: OrderInput
  mode: 'create' | 'edit'
  onSubmit: (v: OrderInput, files: UploadFile[]) => Promise<void>
  onDraft?: (v: OrderInput, files: UploadFile[]) => Promise<void>
  submitting?: boolean
}) {
  const [v, setV] = useState<OrderInput>(initial)
  const [foto, setFoto] = useState<SelectedFile[]>([])
  const [struktur, setStruktur] = useState<SelectedFile[]>([])
  const [errors, setErrors] = useState<Errors>({})
  const [confirm, setConfirm] = useState(false)

  useEffect(() => setV(initial), [initial])
  const set = <K extends keyof OrderInput>(k: K, val: OrderInput[K]) => {
    setV((p) => ({ ...p, [k]: val }))
    setErrors((p) => ({ ...p, [k]: undefined }))
  }
  const totals = computeTotals(v.price, v.discount, v.down_payment)
  const uploads: UploadFile[] = [
    ...foto.map((x) => ({ file: x.file, kind: 'foto_magang' as const })),
    ...struktur.map((x) => ({ file: x.file, kind: 'struktur_organisasi' as const })),
  ]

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

  const displayName = v.customer_name.trim() || v.job_name.trim() || v.pkl_place.trim() || 'Tanpa nama'

  return (
    <form onSubmit={trySubmit} className="space-y-4" noValidate>
      <Section title="Nama Pesanan" icon={ClipboardList}>
        <Field label="Nama Pesanan" hint="Untuk kiriman formulir customer, terisi otomatis dari Tempat PKL. Admin tetap dapat mengubahnya.">
          <Input
            value={v.job_name}
            maxLength={160}
            placeholder="Nama hotel training"
            onChange={(e) => set('job_name', e.target.value)}
          />
        </Field>
      </Section>

      <PklFields value={v} onChange={(k, val) => set(k, val)} errors={errors} />

      <Section title="Waktu (diatur admin)" icon={Clock}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Waktu masuk" hint="Otomatis saat data disimpan dan menjadi dasar antrean FIFO.">
            <Input value="Otomatis" disabled />
          </Field>
          <Field label="Deadline (opsional)" hint="Ditentukan admin setelah data masuk. Tidak mengubah urutan FIFO.">
            <Input type="datetime-local" value={toLocalInput(v.deadline)} onChange={(e) => set('deadline', fromLocalInput(e.target.value))} />
          </Field>
          <Field label="Estimasi selesai (tampil ke pelanggan)" className="sm:col-span-2">
            <Input type="datetime-local" value={toLocalInput(v.estimated_completion)} onChange={(e) => set('estimated_completion', fromLocalInput(e.target.value))} />
          </Field>
        </div>
      </Section>

      <Section title="Pembayaran (diatur admin)" icon={Wallet} action={<PayBadge status={totals.status} />}>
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
        <Section title="Lampiran" icon={FileUp}>
          <div className="grid gap-5">
            <AttachmentPicker kind="foto_magang" items={foto} onChange={setFoto} />
            <AttachmentPicker kind="struktur_organisasi" items={struktur} onChange={setStruktur} />
          </div>
        </Section>
      )}

      <div className="sticky bottom-[4.5rem] z-10 -mx-4 flex flex-col gap-2 border-t border-line bg-app/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        {mode === 'create' && onDraft && (
          <Button variant="secondary" size="lg" loading={submitting} onClick={() => void onDraft({ ...v }, uploads)}>Simpan draft</Button>
        )}
        <Button type="submit" size="lg" icon={Save} loading={submitting}>{mode === 'create' ? 'Simpan data' : 'Simpan perubahan'}</Button>
      </div>

      <ConfirmDialog
        open={confirm}
        title={mode === 'create' ? 'Simpan data ini?' : 'Simpan perubahan?'}
        confirmLabel="Ya, simpan"
        message={
          <div className="space-y-1">
            <p><b>{displayName}</b>{v.job_name.trim() && v.customer_name.trim() ? ` — ${v.job_name.trim()}` : ''}</p>
            {v.pkl_place.trim() && <p>Tempat PKL: {v.pkl_place.trim()}</p>}
            {(v.price > 0 || v.discount > 0 || v.down_payment > 0) && (
              <p>Total {formatRupiah(totals.total)} · DP {formatRupiah(v.down_payment)} · Sisa {formatRupiah(totals.valid ? totals.balance : 0)}</p>
            )}
            {mode === 'create' && <p>Data masuk antrean paling belakang. {uploads.length > 0 && `${uploads.length} lampiran akan diunggah.`} Semua kolom opsional.</p>}
          </div>
        }
        onConfirm={async () => { setConfirm(false); await onSubmit({ ...v }, uploads) }}
        onClose={() => setConfirm(false)}
      />
    </form>
  )
}
