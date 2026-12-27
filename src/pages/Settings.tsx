import { useEffect, useState } from 'react'
import { Copy, Database, Hash, Image as ImageIcon, KeyRound, Link2, Palette, Printer, Store } from 'lucide-react'
import { Button, Field, Input, PageHeader, Section, Select, Textarea } from '../components/ui'
import { SmoothScroll } from '../components/SmoothScroll'
import { useToast } from '../components/Toast'
import { useAppData } from '../hooks/useAppData'
import { useTheme } from '../hooks/useTheme'
import { errMsg, supabase } from '../lib/supabase'
import { copyText } from '../lib/clipboard'
import { publicFormUrl } from '../lib/pkl'
import { exportJson } from '../services/reports'
import { exportBackup, logoUrl, saveSetting, uploadLogo } from '../services/settings'
import type { AppSettingsMap } from '../types/db'

export default function Settings() {
  const { settings, refresh } = useAppData()
  const { toast } = useToast()
  const { theme, setTheme } = useTheme()
  const [biz, setBiz] = useState(settings.business)
  const [gen, setGen] = useState(settings.general)
  const [num, setNum] = useState(settings.order_number)
  const [rec, setRec] = useState(settings.receipt)
  const [busy, setBusy] = useState<string | null>(null)
  const [pw, setPw] = useState({ a: '', b: '' })
  const formLink = publicFormUrl()

  useEffect(() => { setBiz(settings.business); setGen(settings.general); setNum(settings.order_number); setRec(settings.receipt) }, [settings])

  async function run(name: string, fn: () => Promise<void>, ok: string) {
    setBusy(name)
    try { await fn(); toast(ok) } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(null) }
  }
  const save = <K extends keyof AppSettingsMap>(k: K, v: AppSettingsMap[K], ok: string) =>
    run(k, async () => { await saveSetting(k, v); await refresh() }, ok)

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <SmoothScroll />
      <PageHeader title="Pengaturan" />

      <Section title="Identitas KRISNA DIGITAL" icon={Store}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama usaha"><Input value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} maxLength={80} /></Field>
          <Field label="Nomor WhatsApp" hint="Format 62812xxxx atau 0812xxxx. Dipakai tombol di halaman tracking.">
            <Input type="tel" inputMode="tel" value={biz.whatsapp} onChange={(e) => setBiz({ ...biz, whatsapp: e.target.value })} /></Field>
          <Field label="Alamat" className="sm:col-span-2"><Textarea value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} /></Field>
          <div className="sm:col-span-2">
            <span className="label">Logo</span>
            <div className="flex items-center gap-3">
              {biz.logo_path ? <img src={logoUrl(biz.logo_path)} alt="Logo" className="h-16 w-16 rounded-xl border border-line object-contain bg-white" />
                : <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-subtle text-muted"><ImageIcon className="h-6 w-6" /></span>}
              <label className="btn-secondary cursor-pointer">Unggah logo
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
                  const f = e.target.files?.[0]; e.target.value = ''
                  if (f) void run('logo', async () => { const p = await uploadLogo(f); const next = { ...biz, logo_path: p }; setBiz(next); await saveSetting('business', next); await refresh() }, 'Logo disimpan')
                }} /></label>
              {biz.logo_path && <Button variant="ghost" onClick={() => void save('business', { ...biz, logo_path: '' }, 'Logo dihapus')}>Hapus</Button>}
            </div>
            <p className="hint">Maksimal 2 MB. Logo bersifat publik (bucket branding) karena tampil pada nota.</p>
          </div>
        </div>
        <Button className="mt-4" loading={busy === 'business'} onClick={() => void save('business', biz, 'Identitas disimpan')}>Simpan identitas</Button>
      </Section>

      <Section title="Link form customer" icon={Link2}>
        <p className="mb-3 text-sm text-muted">Bagikan tautan ini kepada siswa untuk mengisi data Laporan PKL. Form dapat diisi tanpa login dan semua kolom opsional.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input readOnly value={formLink} aria-label="Link form customer" className="font-mono text-xs sm:text-sm" onFocus={(e) => e.currentTarget.select()} />
          <Button variant="secondary" icon={Copy} onClick={async () => toast((await copyText(formLink)) ? 'Link form disalin' : 'Gagal menyalin', 'info')}>Salin link</Button>
        </div>
      </Section>

      <Section title="Nomor order & estimasi" icon={Hash}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prefiks nomor order" hint={`Format: ${num.prefix || 'KD'}-YYMMDD-NNN. Nomor yang sudah dibuat tidak berubah.`}>
            <Input value={num.prefix} maxLength={6} onChange={(e) => setNum({ prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></Field>
          <Field label="Estimasi pengerjaan default (hari)" hint="0 = tidak diisi otomatis.">
            <Input type="number" inputMode="numeric" min={0} max={365} value={gen.default_eta_days} onChange={(e) => setGen({ ...gen, default_eta_days: Math.max(0, Number(e.target.value) || 0) })} /></Field>
        </div>
        <Button className="mt-4" loading={busy === 'order_number'} onClick={() => void run('num', async () => { await saveSetting('order_number', { prefix: num.prefix || 'KD' }); await saveSetting('general', gen); await refresh() }, 'Pengaturan disimpan')}>Simpan</Button>
      </Section>

      <Section title="Nota" icon={Printer}>
        <div className="grid gap-4">
          <Field label="Format default">
            <Select value={rec.default_format} onChange={(e) => setRec({ ...rec, default_format: e.target.value as AppSettingsMap['receipt']['default_format'] })}>
              <option value="80mm">Thermal 80 mm</option><option value="58mm">Thermal 58 mm</option><option value="a4">A4</option></Select></Field>
          <Field label="Teks kaki nota"><Textarea value={rec.footer} onChange={(e) => setRec({ ...rec, footer: e.target.value })} maxLength={300} /></Field>
        </div>
        <Button className="mt-4" loading={busy === 'receipt'} onClick={() => void save('receipt', rec, 'Pengaturan nota disimpan')}>Simpan nota</Button>
      </Section>

      <Section title="Tema aplikasi" icon={Palette}>
        <div className="grid grid-cols-2 gap-2 sm:max-w-xs">
          <Button variant={theme === 'light' ? 'primary' : 'secondary'} onClick={() => setTheme('light')}>Terang</Button>
          <Button variant={theme === 'dark' ? 'primary' : 'secondary'} onClick={() => setTheme('dark')}>Gelap</Button>
        </div>
      </Section>

      <Section title="Backup & ekspor data" icon={Database}>
        <p className="mb-3 text-sm text-muted">Unduh seluruh data (pesanan, riwayat, lampiran [metadata], pengaturan) sebagai JSON. Berkas lampiran di Storage perlu dicadangkan terpisah dari dashboard Supabase.</p>
        <Button variant="secondary" loading={busy === 'backup'} onClick={() => void run('backup', async () => exportJson(await exportBackup(), `backup-krisna-order-flow-${new Date().toISOString().slice(0, 10)}`), 'Backup diunduh')}>Unduh backup JSON</Button>
      </Section>

      <Section title="Ganti password" icon={KeyRound}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault()
          if (pw.a.length < 10) { toast('Password minimal 10 karakter', 'error'); return }
          if (pw.a !== pw.b) { toast('Konfirmasi password tidak sama', 'error'); return }
          void run('pw', async () => { const { error } = await supabase.auth.updateUser({ password: pw.a }); if (error) throw error; setPw({ a: '', b: '' }) }, 'Password diganti')
        }}>
          <Field label="Password baru"><Input type="password" autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
          <Field label="Ulangi password"><Input type="password" autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Button type="submit" loading={busy === 'pw'}>Ganti password</Button></div>
        </form>
      </Section>

    </div>
  )
}
