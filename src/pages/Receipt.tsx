import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { Button, ErrorState, Skeleton } from '../components/ui'
import { QrCode } from '../components/QrCode'
import { useAppData } from '../hooks/useAppData'
import { useAsync } from '../hooks/useAsync'
import { formatDateTime } from '../lib/format'
import { formatRupiah, PAYMENT_LABEL } from '../lib/money'
import { trackingUrl } from '../lib/qr'
import { cn } from '../lib/cn'
import { fetchDetail, getActiveToken } from '../services/orders'
import { logoUrl } from '../services/settings'

type Fmt = 'a4' | '80mm' | '58mm'
const PAGE_CSS: Record<Fmt, string> = {
  a4: '@page{size:A4;margin:15mm}',
  '80mm': '@page{size:80mm auto;margin:3mm}',
  '58mm': '@page{size:58mm auto;margin:2mm}',
}
const WIDTH: Record<Fmt, string> = { a4: '180mm', '80mm': '74mm', '58mm': '54mm' }

export default function Receipt() {
  const { id = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const { settings } = useAppData()
  const fmt = (sp.get('f') as Fmt) || settings.receipt.default_format
  const { data, loading, error, reload } = useAsync(async () => ({ d: await fetchDetail(id), token: await getActiveToken(id) }), [id])

  useEffect(() => {
    const st = document.createElement('style')
    st.textContent = PAGE_CSS[fmt]
    document.head.appendChild(st)
    return () => st.remove()
  }, [fmt])

  if (loading) return <div className="p-4"><Skeleton className="h-96" /></div>
  if (error || !data) return <div className="p-4"><ErrorState message={error ?? 'Tidak ditemukan'} onRetry={() => void reload()} /></div>
  const o = data.d.order
  const token = data.token
  const b = settings.business
  const small = fmt !== 'a4'
  const row = 'flex justify-between gap-2'

  return (
    <div className="min-h-dvh bg-subtle pb-8 print:bg-white print:pb-0">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface p-3">
        <Link to={`/orders/${id}`} className="btn-ghost btn-sm"><ArrowLeft className="h-4 w-4" />Kembali</Link>
        <div className="flex gap-1">
          {(['80mm', '58mm', 'a4'] as Fmt[]).map((f) => (
            <button key={f} onClick={() => setSp({ f }, { replace: true })}
              className={cn('min-h-[40px] rounded-lg border px-3 text-sm font-medium', fmt === f ? 'border-brand bg-brand text-white' : 'border-line bg-surface')}>
              {f === 'a4' ? 'A4' : `Thermal ${f}`}
            </button>
          ))}
        </div>
        <Button className="ml-auto" icon={Printer} onClick={() => window.print()}>Cetak</Button>
      </div>

      <div className="mx-auto mt-4 bg-white p-3 text-black shadow print:mt-0 print:shadow-none" style={{ width: WIDTH[fmt], maxWidth: '100%', fontSize: small ? (fmt === '58mm' ? 11 : 12) : 14, lineHeight: 1.35 }}>
        <div className="text-center">
          {b.logo_path && <img src={logoUrl(b.logo_path)} alt="" className="mx-auto mb-1 max-h-14 object-contain" crossOrigin="anonymous" />}
          <p className="text-base font-bold">{b.name || 'KRISNA DIGITAL'}</p>
          {b.address && <p>{b.address}</p>}
          {b.whatsapp && <p>WA {b.whatsapp}</p>}
        </div>
        <hr className="my-2 border-dashed border-black" />
        <div className={row}><span>No. Pesanan</span><b className="break-all text-right">{o.order_code}</b></div>
        <div className={row}><span>Tanggal</span><span className="text-right">{formatDateTime(o.received_at)}</span></div>
        <div className={row}><span>Pelanggan</span><span className="text-right">{o.customer_name}</span></div>
        {o.deadline && <div className={row}><span>Deadline</span><span className="text-right">{formatDateTime(o.deadline)}</span></div>}
        <hr className="my-2 border-dashed border-black" />
        <p className="font-bold">{o.job_name || o.pkl_place || 'Laporan PKL'}</p>
        {[
          o.customer_name && `Nama: ${o.customer_name}`,
          o.customer_phone && `Nomor WhatsApp: ${o.customer_phone}`,
          o.class_no && `Kelas / No. Absen: ${o.class_no}`,
          o.competency && `Kompetensi Keahlian: ${o.competency}`,
          o.nis_nisn && `NIS / NISN: ${o.nis_nisn}`,
          o.pkl_place && o.pkl_place !== o.job_name && `Tempat PKL: ${o.pkl_place}`,
          o.pkl_period && `Tanggal PKL: ${o.pkl_period}`,
          o.mentor_teacher && `Guru Pembimbing: ${o.mentor_teacher}`,
          o.hrd_name && `Nama HRD Tempat PKL: ${o.hrd_name}`,
        ].filter(Boolean).map((t) => <p key={String(t)} className="whitespace-pre-wrap">{t}</p>)}
        <hr className="my-2 border-dashed border-black" />
        <div className={row}><span>Harga</span><span>{formatRupiah(o.price)}</span></div>
        {o.discount > 0 && <div className={row}><span>Diskon</span><span>-{formatRupiah(o.discount)}</span></div>}
        <div className={cn(row, 'font-bold')}><span>Total</span><span>{formatRupiah(o.total)}</span></div>
        <div className={row}><span>DP</span><span>{formatRupiah(o.down_payment)}</span></div>
        <div className={cn(row, 'font-bold')}><span>Sisa</span><span>{formatRupiah(o.balance)}</span></div>
        <p className="mt-1 text-center font-semibold">{PAYMENT_LABEL[o.payment_status].toUpperCase()}</p>
        {token && (
          <>
            <hr className="my-2 border-dashed border-black" />
            <div className="flex flex-col items-center text-center">
              <QrCode value={trackingUrl(token)} size={small ? (fmt === '58mm' ? 120 : 140) : 130} />
              <p className="mt-1">Scan untuk lacak pesanan</p>
              <p className="font-mono font-bold">{token}</p>
            </div>
          </>
        )}
        {settings.receipt.footer && <p className="mt-2 text-center">{settings.receipt.footer}</p>}
      </div>
    </div>
  )
}
