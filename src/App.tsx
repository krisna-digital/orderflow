import { lazy, Suspense, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { AppDataProvider } from './hooks/useAppData'
import { ToastProvider } from './components/Toast'
import AdminLayout from './layouts/AdminLayout'
import { Spinner } from './components/ui'
import { isConfigured } from './lib/env'
import Login from './pages/Login'
import Track from './pages/Track'
import NotFound from './pages/NotFound'
import PublicForm from './pages/PublicForm'

// Halaman admin dimuat malas agar halaman tracking publik tetap ringan
const Dashboard = lazy(() => import('./pages/Dashboard'))
const OrderNew = lazy(() => import('./pages/OrderNew'))
const OrderEdit = lazy(() => import('./pages/OrderEdit'))
const OrderDetail = lazy(() => import('./pages/OrderDetail'))
const Receipt = lazy(() => import('./pages/Receipt'))
const Queue = lazy(() => import('./pages/Queue'))
const Board = lazy(() => import('./pages/Board'))
const History = lazy(() => import('./pages/History'))
const Reports = lazy(() => import('./pages/Reports'))
const Settings = lazy(() => import('./pages/Settings'))

function Loading() {
  return <div className="flex min-h-[40dvh] items-center justify-center"><Spinner className="h-7 w-7" /></div>
}

function Protected({ children }: { children: ReactNode }) {
  const { session, isAdmin, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="flex min-h-dvh items-center justify-center"><Spinner className="h-8 w-8" /></div>
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (!isAdmin) return <Navigate to="/login" replace state={{ denied: true }} />
  return <>{children}</>
}

function ConfigMissing() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center p-6">
      <h1 className="font-bold">Konfigurasi belum lengkap</h1>
      <p className="mt-2 text-muted">
        Variabel <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code> belum diisi.
        Salin <code>.env.example</code> menjadi <code>.env</code>, isi nilainya, lalu jalankan ulang. Lihat README bagian Instalasi.
      </p>
    </div>
  )
}

export default function App() {
  if (!isConfigured) return <ConfigMissing />
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <AppDataProvider>
            <HashRouter>
              <Suspense fallback={<Loading />}>
                <Routes>
                  <Route path="/form" element={<PublicForm />} />
                  <Route path="/daftar" element={<Navigate to="/form" replace />} />
                  <Route path="/track" element={<Track />} />
                  <Route path="/login" element={<Login />} />
                  <Route element={<Protected><AdminLayout /></Protected>}>
                    <Route index element={<Dashboard />} />
                    <Route path="orders/new" element={<OrderNew />} />
                    <Route path="orders/:id" element={<OrderDetail />} />
                    <Route path="orders/:id/edit" element={<OrderEdit />} />
                    <Route path="queue" element={<Queue />} />
                    <Route path="board" element={<Board />} />
                    <Route path="history" element={<History />} />
                    <Route path="reports" element={<Reports />} />
                    <Route path="settings" element={<Settings />} />
                  </Route>
                  {/* Nota: halaman cetak tanpa layout admin */}
                  <Route path="/orders/:id/receipt" element={<Protected><Receipt /></Protected>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </HashRouter>
          </AppDataProvider>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  )
}
