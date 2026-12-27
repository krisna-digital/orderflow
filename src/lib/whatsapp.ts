/** Normalisasi nomor Indonesia ke format internasional tanpa '+': 0812xxx -> 62812xxx */
export function normalizePhone(input: string | null | undefined): string {
  if (!input) return ''
  let n = input.replace(/[^0-9]/g, '')
  if (n.startsWith('00')) n = n.slice(2)
  if (n.startsWith('0')) n = '62' + n.slice(1)
  else if (n.startsWith('8')) n = '62' + n
  return n
}

/** Link wa.me dengan pesan otomatis. Pesan TIDAK terkirim sampai admin menekan kirim di WhatsApp. */
export function waLink(phone: string | null | undefined, message: string): string {
  const n = normalizePhone(phone)
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`
}

export interface WaCtx {
  shopName: string
  customerName: string
  orderCode: string
  jobName: string
  trackToken: string
  trackUrl: string
}

export const WA_TEMPLATES = {
  received: (c: WaCtx) =>
    `Halo ${c.customerName}, data Laporan PKL Anda di ${c.shopName} sudah kami terima.\n\nNo. Antrean: ${c.orderCode}\nNama Pesanan: ${c.jobName}\n\nTerima kasih.`,
  tracking: (c: WaCtx) =>
    `Halo ${c.customerName}, berikut kode lacak antrean Laporan PKL Anda di ${c.shopName}.\n\nKode lacak: ${c.trackToken}\nPantau status di:\n${c.trackUrl}`,
  ready: (c: WaCtx) =>
    `Halo ${c.customerName}, Laporan PKL Anda (${c.orderCode} - ${c.jobName}) sudah SIAP diambil di ${c.shopName}. Terima kasih.`,
} as const

export type WaTemplateKey = keyof typeof WA_TEMPLATES
export const WA_TEMPLATE_LABEL: Record<WaTemplateKey, string> = {
  received: 'Konfirmasi data diterima',
  tracking: 'Kode lacak & link tracking',
  ready: 'Laporan siap diambil',
}
