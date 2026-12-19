import type { PaymentStatus } from '../types/db'

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
const plain = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

export const formatRupiah = (n: number | null | undefined): string => rupiah.format(Number(n ?? 0))
export const formatNumber = (n: number | null | undefined): string => plain.format(Number(n ?? 0))

/** "1.250.000" / "Rp 1.250.000" -> 1250000 (hanya digit; rupiah tanpa desimal pada input) */
export function parseRupiah(input: string): number {
  const digits = input.replace(/[^0-9]/g, '')
  return digits ? Number(digits) : 0
}

export interface Totals { total: number; balance: number; status: PaymentStatus; valid: boolean; error?: string }

/** Cermin perhitungan di database (kolom generated + trigger status pembayaran). */
export function computeTotals(price: number, discount: number, downPayment: number): Totals {
  const total = price - discount
  const balance = total - downPayment
  let error: string | undefined
  if (discount > price) error = 'Diskon tidak boleh melebihi harga'
  else if (downPayment > total) error = 'DP tidak boleh melebihi total'
  const status: PaymentStatus =
    total > 0 && downPayment >= total ? 'paid' : downPayment > 0 ? 'partial' : 'unpaid'
  return { total, balance, status, valid: !error, error }
}

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  unpaid: 'Belum bayar',
  partial: 'DP / sebagian',
  paid: 'Lunas',
}
