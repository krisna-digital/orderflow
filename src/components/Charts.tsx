import { formatDayShort } from '../lib/format'

/** Grafik batang ganda (masuk vs selesai) berbasis SVG, responsif lewat viewBox. */
export function InOutChart({ data }: { data: { day: string; incoming: number; completed: number }[] }) {
  const W = 560, H = 190, padL = 28, padB = 26, padT = 8
  const max = Math.max(4, ...data.map((d) => Math.max(d.incoming, d.completed)))
  const innerW = W - padL
  const group = innerW / Math.max(1, data.length)
  const bw = Math.min(14, group / 2.6)
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max)
  const ticks = [0, Math.round(max / 2), max]
  const totalIn = data.reduce((a, d) => a + d.incoming, 0)
  const totalDone = data.reduce((a, d) => a + d.completed, 0)

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Grafik 14 hari: ${totalIn} pesanan masuk, ${totalDone} selesai`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="rgb(var(--c-line))" strokeWidth="1" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="rgb(var(--c-muted))">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + group * i + group / 2
          return (
            <g key={d.day}>
              <rect x={cx - bw - 1} y={y(d.incoming)} width={bw} height={Math.max(0, H - padB - y(d.incoming))} rx="3" fill="rgb(var(--c-brand))">
                <title>{`${formatDayShort(d.day)}: ${d.incoming} masuk`}</title>
              </rect>
              <rect x={cx + 1} y={y(d.completed)} width={bw} height={Math.max(0, H - padB - y(d.completed))} rx="3" fill="rgb(var(--st-done))">
                <title>{`${formatDayShort(d.day)}: ${d.completed} selesai`}</title>
              </rect>
              {i % 2 === (data.length - 1) % 2 && (
                <text x={cx} y={H - 8} textAnchor="middle" fontSize="10.5" fill="rgb(var(--c-muted))">{formatDayShort(d.day)}</text>
              )}
            </g>
          )
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-brand" />Masuk ({totalIn})</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-st-done" />Selesai ({totalDone})</span>
      </figcaption>
    </figure>
  )
}
