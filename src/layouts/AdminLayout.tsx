import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3, History, KanbanSquare, LayoutDashboard, ListOrdered, LogOut, Menu, Moon, PlusCircle, Settings, Sun, X,
} from 'lucide-react'
import { BrandMark, BrandName } from '../components/Brand'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../hooks/useTheme'
import { cn } from '../lib/cn'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/orders/new', label: 'Tambah Data PKL', icon: PlusCircle },
  { to: '/queue', label: 'Antrean FIFO', icon: ListOrdered },
  { to: '/board', label: 'Production Board', icon: KanbanSquare },
  { to: '/history', label: 'Riwayat', icon: History },
  { to: '/reports', label: 'Laporan', icon: BarChart3 },
  { to: '/settings', label: 'Pengaturan', icon: Settings },
]

const BOTTOM = [
  { to: '/', label: 'Beranda', icon: LayoutDashboard, end: true },
  { to: '/queue', label: 'Antrean', icon: ListOrdered },
  { to: '/orders/new', label: 'Tambah', icon: PlusCircle, primary: true },
  { to: '/board', label: 'Board', icon: KanbanSquare },
]

function ThemeButton() {
  const { theme, toggle } = useTheme()
  return (
    <button onClick={toggle} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-subtle" aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}>
      {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  )
}

export default function AdminLayout() {
  const [drawer, setDrawer] = useState(false)
  const { signOut } = useAuth()
  const loc = useLocation()
  const nav = useNavigate()
  useEffect(() => setDrawer(false), [loc.pathname])

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cn('flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition',
      isActive ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-subtle')

  async function logout() { await signOut(); nav('/login', { replace: true }) }

  return (
    <div className="min-h-dvh lg:pl-64">
      {/* Sidebar desktop */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface p-4 lg:flex">
        <div className="mb-6 flex items-center gap-3 px-1"><BrandMark /><BrandName /></div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Menu utama">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}><n.icon className="h-5 w-5" />{n.label}</NavLink>)}
        </nav>
        <div className="flex items-center justify-between border-t border-line pt-3">
          <ThemeButton />
          <button onClick={logout} className="btn-ghost btn-sm"><LogOut className="h-4 w-4" />Keluar</button>
        </div>
      </aside>

      {/* Top bar mobile/tablet */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-3 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5"><BrandMark size={32} /><BrandName compact /></div>
        <div className="flex items-center"><ThemeButton />
          <button onClick={() => setDrawer(true)} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-subtle" aria-label="Buka menu"><Menu className="h-5 w-5" /></button>
        </div>
      </header>

      {/* Drawer */}
      <AnimatePresence>
        {drawer && (
          <div className="no-print fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.nav
              aria-label="Menu" data-lenis-prevent
              className="absolute inset-y-0 right-0 flex w-[min(20rem,88vw)] flex-col overflow-y-auto bg-surface p-4 shadow-xl"
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'tween', duration: 0.2 }}
            >
              <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-3"><BrandMark /><BrandName /></div>
                <button onClick={() => setDrawer(false)} className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-subtle" aria-label="Tutup menu"><X className="h-5 w-5" /></button>
              </div>
              <div className="flex flex-1 flex-col gap-1">
                {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}><n.icon className="h-5 w-5" />{n.label}</NavLink>)}
              </div>
              <button onClick={logout} className="btn-secondary mt-4 w-full pb-safe"><LogOut className="h-4 w-4" />Keluar</button>
            </motion.nav>
          </div>
        )}
      </AnimatePresence>

      <main className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-4 sm:px-6 sm:pt-6 lg:pb-10">
        <PageTransition />
      </main>

      {/* Bottom navigation mobile */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Navigasi bawah">
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {BOTTOM.map((b) => (
            <li key={b.to}>
              <NavLink to={b.to} end={b.end} className={({ isActive }) =>
                cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-brand' : 'text-muted')}>
                {b.primary
                  ? <span className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-lg"><b.icon className="h-6 w-6" /></span>
                  : <b.icon className="h-5 w-5" />}
                <span className={b.primary ? '-mt-0.5' : ''}>{b.label}</span>
              </NavLink>
            </li>
          ))}
          <li>
            <button onClick={() => setDrawer(true)} className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted">
              <Menu className="h-5 w-5" />Menu
            </button>
          </li>
        </ul>
      </nav>
    </div>
  )
}

function PageTransition() {
  const loc = useLocation()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
        <Outlet />
      </motion.div>
    </AnimatePresence>
  )
}
