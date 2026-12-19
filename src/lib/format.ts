const dt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const d = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
const dShort = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short' })

export const formatDateTime = (v: string | Date | null | undefined): string => (v ? dt.format(new Date(v)) : '—')
export const formatDate = (v: string | Date | null | undefined): string => (v ? d.format(new Date(v)) : '—')
export const formatDayShort = (v: string | Date): string => dShort.format(new Date(v))

/** ISO -> nilai untuk <input type="datetime-local"> (waktu lokal perangkat) */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const x = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`
}
/** nilai datetime-local -> ISO UTC ('' bila kosong) */
export function fromLocalInput(v: string): string {
  return v ? new Date(v).toISOString() : ''
}

/** Deskripsi sisa waktu deadline, mis. "2 hari lagi" / "Terlambat 3 jam" */
export function deadlineInfo(deadline: string | null, now = Date.now()): { text: string; late: boolean; soon: boolean } | null {
  if (!deadline) return null
  const diff = new Date(deadline).getTime() - now
  const abs = Math.abs(diff)
  const h = Math.floor(abs / 3_600_000)
  const days = Math.floor(h / 24)
  const text = h < 1 ? `${Math.max(1, Math.floor(abs / 60_000))} menit` : h < 24 ? `${h} jam` : `${days} hari`
  return diff < 0
    ? { text: `Terlambat ${text}`, late: true, soon: false }
    : { text: `${text} lagi`, late: false, soon: diff < 24 * 3_600_000 }
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '—'
  const s = Math.abs(seconds)
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  if (days > 0) return `${days} hr ${hours} jam`
  if (hours > 0) return `${hours} jam ${mins} mnt`
  return `${mins} mnt`
}

export function formatBytes(n: number | null | undefined): string {
  if (!n) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`
}

/** Hapus karakter yang berbahaya untuk filter PostgREST .or()/ilike */
export function sanitizeSearch(q: string): string {
  return q.replace(/[^\p{L}\p{N} _.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
}

/** Nama berkas aman untuk path storage */
export function safeFileName(name: string): string {
  const dot = name.lastIndexOf('.')
  const base = (dot > 0 ? name.slice(0, dot) : name).normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'file'
  const ext = dot > 0 ? name.slice(dot + 1).replace(/[^\w]/g, '').slice(0, 8) : ''
  return ext ? `${base}.${ext}` : base
}
