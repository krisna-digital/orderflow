import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, XCircle } from 'lucide-react'

type Kind = 'success' | 'error' | 'info'
interface T { id: number; kind: Kind; text: string }
interface Ctx { toast: (text: string, kind?: Kind) => void }

const C = createContext<Ctx | null>(null)
let n = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([])
  const toast = useCallback((text: string, kind: Kind = 'success') => {
    const id = ++n
    setItems((x) => [...x.slice(-3), { id, kind, text }])
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === 'error' ? 6000 : 3500)
  }, [])

  const Icon = { success: CheckCircle2, error: XCircle, info: Info }
  const color = { success: 'text-st-done', error: 'text-danger', info: 'text-brand' }

  return (
    <C.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3 lg:bottom-4 lg:left-auto lg:right-4 lg:top-auto lg:items-end" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => {
            const I = Icon[t.kind]
            return (
              <motion.div
                key={t.id} layout
                initial={{ opacity: 0, y: -12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                className="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border border-line bg-surface p-3.5 text-sm shadow-lg"
                role={t.kind === 'error' ? 'alert' : 'status'}
              >
                <I className={`mt-0.5 h-5 w-5 shrink-0 ${color[t.kind]}`} />
                <p className="min-w-0 break-words">{t.text}</p>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </C.Provider>
  )
}

export function useToast(): Ctx {
  const v = useContext(C)
  if (!v) throw new Error('useToast harus di dalam ToastProvider')
  return v
}
