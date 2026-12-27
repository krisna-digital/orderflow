import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate, Link } from 'react-router-dom'
import { Eye, EyeOff, FilePlus2, LogIn, Search } from 'lucide-react'
import { Button, Field, Input } from '../components/ui'
import { BrandMark } from '../components/Brand'
import { useAuth } from '../hooks/useAuth'
import { env } from '../lib/env'

export default function Login() {
  const { session, isAdmin, loading, signIn, signOut } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const denied = (loc.state as { denied?: boolean } | null)?.denied

  if (!loading && session && isAdmin) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await signIn(email, password); nav('/', { replace: true }) }
    catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandMark size={56} />
          <h1 className="mt-4 font-bold">{env.appName}</h1>
          <p className="text-sm text-muted">{env.brandName} · Masuk administrator</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-5" noValidate>
          {(denied || (session && !isAdmin && !loading)) && (
            <div role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">
              Akun ini bukan administrator.{' '}
              <button type="button" className="underline" onClick={() => void signOut()}>Keluar</button>
            </div>
          )}
          <Field label="Email" required>
            <Input type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password" required>
            <div className="relative">
              <Input type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="pr-12" />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-muted" aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}>
                {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </Field>
          {error && <p className="err" role="alert">{error}</p>}
          <Button type="submit" size="lg" block loading={busy} icon={LogIn} disabled={!email || !password}>Masuk</Button>
        </form>
        <div className="mt-4 grid gap-2">
          <Link to="/form" className="btn-secondary w-full"><FilePlus2 className="h-4 w-4" />Isi formulir Laporan PKL</Link>
          <Link to="/track" className="btn-ghost w-full"><Search className="h-4 w-4" />Lacak pesanan sebagai pelanggan</Link>
        </div>
      </div>
    </div>
  )
}
