import { formatNumber, parseRupiah } from '../lib/money'
import { cn } from '../lib/cn'

/** Input nominal rupiah: papan angka pada smartphone, pemisah ribuan otomatis, tanpa desimal. */
export function MoneyInput({ value, onChange, className, ...rest }: {
  value: number; onChange: (v: number) => void; className?: string
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">Rp</span>
      <input
        {...rest}
        inputMode="numeric" autoComplete="off"
        className={cn('input pl-10 text-right tabular-nums', className)}
        value={value ? formatNumber(value) : ''}
        placeholder="0"
        onChange={(e) => onChange(parseRupiah(e.target.value))}
      />
    </div>
  )
}
