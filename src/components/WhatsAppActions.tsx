import { MessageCircle } from 'lucide-react'
import { useAppData } from '../hooks/useAppData'
import { trackingUrl } from '../lib/qr'
import { waLink, WA_TEMPLATES, WA_TEMPLATE_LABEL, type WaTemplateKey } from '../lib/whatsapp'
import type { Order } from '../types/db'

/**
 * Tombol WhatsApp berbasis tautan wa.me. Pesan hanya TERBUKA di WhatsApp;
 * terkirim atau tidaknya bergantung pada admin menekan kirim di sana.
 */
export function WhatsAppActions({ order, token }: { order: Pick<Order, 'customer_name' | 'customer_phone' | 'order_code' | 'job_name' | 'pkl_place'>; token: string | null }) {
  const { settings } = useAppData()
  if (!token) return null
  const ctx = {
    shopName: settings.business.name || 'KRISNA DIGITAL',
    customerName: order.customer_name || 'Kak', orderCode: order.order_code, jobName: order.job_name || order.pkl_place || 'Laporan PKL',
    trackToken: token, trackUrl: trackingUrl(token),
  }
  const keys = Object.keys(WA_TEMPLATES) as WaTemplateKey[]
  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-3">
        {keys.map((k) => (
          <a key={k} href={waLink(order.customer_phone, WA_TEMPLATES[k](ctx))} target="_blank" rel="noopener noreferrer" className="btn-secondary justify-start text-left">
            <MessageCircle className="h-4 w-4 shrink-0 text-st-done" /><span className="min-w-0 leading-tight">{WA_TEMPLATE_LABEL[k]}</span>
          </a>
        ))}
      </div>
      <p className="hint">
        {order.customer_phone ? 'WhatsApp akan terbuka dengan pesan siap kirim.' : 'Nomor pelanggan belum diisi: WhatsApp akan meminta Anda memilih kontak.'}{' '}
        Pesan baru terkirim setelah Anda menekan kirim di WhatsApp.
      </p>
    </div>
  )
}
