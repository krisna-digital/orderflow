import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
      <p className="text-5xl font-bold text-brand">404</p>
      <p className="mt-2 font-semibold">Halaman tidak ditemukan</p>
      <Link to="/" className="btn-primary mt-6">Ke beranda</Link>
    </div>
  )
}
