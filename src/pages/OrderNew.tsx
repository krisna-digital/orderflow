import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CheckCircle2, Copy, Plus, Printer, QrCode as QrIcon } from 'lucide-react'
import { Button, Card, PageHeader } from '../components/ui'
import { OrderForm, emptyInput } from '../components/OrderForm'
import { QrCode } from '../components/QrCode'
import { WhatsAppActions } from '../components/WhatsAppActions'
import { SmoothScroll } from '../components/SmoothScroll'
import { useToast } from '../components/Toast'
import { useAppData } from '../hooks/useAppData'
import { copyText } from '../lib/clipboard'
import { errMsg } from '../lib/supabase'
import { trackingUrl } from '../lib/qr'
import { createOrder, getActiveToken } from '../services/orders'
import { uploadAttachments, type UploadFile } from '../services/files'
import type { Order, OrderInput } from '../types/db'

export default function OrderNew() {
  const { settings } = useAppData()
  const { toast } = useToast()
  const nav = useNavigate()
  const initial = useMemo(() => emptyInput(settings.general.default_eta_days), [settings.general.default_eta_days])
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ order: Order; token: string | null } | null>(null)
  const [formKey, setFormKey] = useState(0)

  async function save(v: OrderInput, files: UploadFile[], draft: boolean) {
    setBusy(true)
    try {
      const order = await createOrder(v, draft)
      if (files.length) {
        const r = await uploadAttachments(order.id, files)
        if (r.failed.length) toast(`Sebagian lampiran gagal diunggah: ${r.failed.join('; ')}. Unggah ulang dari halaman detail.`, 'error')
      }
      if (draft) { toast(`Draft ${order.order_code} disimpan`); nav('/queue'); return }
      const token = await getActiveToken(order.id).catch(() => null)
      setCreated({ order, token })
      window.scrollTo({ top: 0 })
    } catch (e) {
      toast(errMsg(e), 'error')
    } finally { setBusy(false) }
  }

  if (created) {
    const { order, token } = created
    const url = token ? trackingUrl(token) : ''
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Card className="p-5 text-center sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-st-done" />
          <h1 className="mt-3 font-bold">Data tersimpan</h1>
          <p className="mt-1 text-sm text-muted">Data masuk antrean paling belakang.</p>
          <p className="mt-5 text-sm text-muted">Nomor antrean</p>
          <p className="break-all font-mono text-2xl font-bold tracking-wide text-brand">{order.order_code}</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button variant="secondary" size="lg" icon={Copy} onClick={async () => toast((await copyText(order.order_code)) ? 'Nomor antrean disalin' : 'Gagal menyalin', 'info')}>Salin nomor antrean</Button>
            <Link to={`/orders/${order.id}/receipt`} className="btn-secondary btn-lg"><Printer className="h-4 w-4" />Cetak tanda terima</Link>
          </div>
        </Card>

        {token && (
          <Card className="p-5">
            <h2 className="flex items-center gap-2 font-semibold"><QrIcon className="h-5 w-5 text-brand" />Kode lacak customer</h2>
            <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row">
              <QrCode value={url} size={160} className="shrink-0 rounded-xl border border-line bg-white p-1" />
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <p className="font-mono text-xl font-bold tracking-wider">{token}</p>
                <p className="mt-1 break-all text-xs text-muted">{url}</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Button variant="secondary" icon={Copy} onClick={async () => toast((await copyText(token)) ? 'Kode lacak disalin' : 'Gagal menyalin', 'info')}>Salin kode</Button>
                  <Button variant="secondary" icon={Copy} onClick={async () => toast((await copyText(url)) ? 'Link tracking disalin' : 'Gagal menyalin', 'info')}>Salin link</Button>
                </div>
              </div>
            </div>
            <div className="mt-5"><WhatsAppActions order={order} token={token} /></div>
          </Card>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <Link to={`/orders/${order.id}`} className="btn-secondary btn-lg">Lihat detail</Link>
          <Button size="lg" icon={Plus} onClick={() => { setCreated(null); setFormKey((k) => k + 1) }}>Tambah data lagi</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SmoothScroll />
      <PageHeader title="Tambah data PKL" subtitle="Semua kolom opsional. Nomor antrean dan waktu masuk dibuat otomatis oleh sistem." />
      <OrderForm key={formKey} mode="create" initial={initial} submitting={busy}
        onSubmit={(v, f) => save(v, f, false)} onDraft={(v, f) => save(v, f, true)} />
    </div>
  )
}
