import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { FileImage, FileText, FileUp, Trash2 } from 'lucide-react'
import { UPLOAD_RULES, formatSize, prepareAndCheck, type UploadKind } from '../lib/pkl'
import { cn } from '../lib/cn'

export interface SelectedFile {
  id: string
  file: File
}

const PREVIEWABLE = /^image\/(jpeg|jpg|png|webp|gif|bmp|avif)$/i
const isPdfFile = (f: File) => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name)
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i
const isImageFile = (f: File) => f.type.startsWith('image/') || IMAGE_EXT_RE.test(f.name)
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)

export function AttachmentPicker({ kind, items, onChange, className }: {
  kind: UploadKind
  items: SelectedFile[]
  onChange: (items: SelectedFile[]) => void
  className?: string
}) {
  const rule = UPLOAD_RULES[kind]
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const urls = useMemo(
    () => items.map((it) => (PREVIEWABLE.test(it.file.type) ? URL.createObjectURL(it.file) : null)),
    [items],
  )
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls])

  async function addFiles(list: FileList | null) {
    if (!list || !list.length) return
    setError(null)
    const picked = Array.from(list)
    const remaining = rule.maxFiles - items.length
    if (remaining <= 0) {
      setError(`${rule.label} maksimal ${rule.maxFiles} berkas.`)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    const accepted: SelectedFile[] = []
    const errors: string[] = []
    setBusy(true)
    try {
      for (const raw of picked.slice(0, remaining)) {
        const { file, error: err } = await prepareAndCheck(raw, kind)
        if (err) errors.push(err)
        else accepted.push({ id: newId(), file })
      }
      if (picked.length > remaining) errors.push(`${rule.label} maksimal ${rule.maxFiles} berkas.`)
      if (accepted.length) onChange([...items, ...accepted])
      if (errors.length) setError(errors[0])
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className={className}>
      <div>
        <span className="label">{rule.label}</span>
        <label
          htmlFor={inputId}
          className={cn(
            'flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line p-4 text-center text-sm transition hover:border-brand hover:bg-subtle',
            busy && 'pointer-events-none opacity-60',
          )}
        >
          <FileUp className="h-6 w-6 text-brand" />
          <span className="font-medium">
            {busy ? 'Memproses berkas…' : `Pilih ${rule.label.toLowerCase()}`}
          </span>
          <span className="text-xs text-muted">{items.length}/{rule.maxFiles} berkas dipilih</span>
          {/* Tanpa atribut `accept`: sebagian HP/Android mengirim MIME generik atau
              mengabaikan pilihan bila filter ketat; validasi tetap di klien + server. */}
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            multiple={rule.maxFiles > 1}
            className="sr-only"
            onChange={(e) => void addFiles(e.target.files)}
          />
        </label>
      </div>
      <p className="hint mt-1.5">{rule.note}</p>
      {error && <p className="err" role="alert">{error}</p>}

      {items.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {items.map((it, i) => {
            const image = urls[i]
            return (
              <li key={it.id} className="flex items-center gap-3 rounded-xl border border-line p-2">
                {image
                  ? <img src={image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                  : isPdfFile(it.file)
                    ? <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"><FileText className="h-5 w-5" /></span>
                    : isImageFile(it.file)
                      ? <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"><FileImage className="h-5 w-5" /></span>
                      : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"><FileText className="h-5 w-5" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{it.file.name}</p>
                  <p className="text-xs text-muted">{formatSize(it.file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setError(null); onChange(items.filter((x) => x.id !== it.id)) }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger hover:bg-danger/10"
                  aria-label={`Hapus ${it.file.name}`}
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
