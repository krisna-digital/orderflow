# KRISNA ORDER FLOW

Sistem antrean dan produksi pesanan percetakan berbasis **FIFO** untuk **KRISNA DIGITAL**.
React + Vite + TypeScript + Tailwind di frontend; Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions) di backend.

## Status pengujian (jujur)

| Bagian | Status |
|---|---|
| Logika FIFO, status, prioritas, RLS, grant, tracking token, rate limit (24 tes) | **Lulus** — migrasi asli dijalankan di PostgreSQL (PGlite) |
| Util frontend + validasi Edge Function (16 tes) | **Lulus** |
| `tsc` typecheck dan `vite build` | **Lulus** |
| Responsif 320/375/390/430/768/1024/1440 px, 11 halaman, tanpa horizontal overflow | **Lulus** (Chrome headless, backend Supabase ditiru) |
| Terhadap proyek Supabase **nyata**, Realtime, Storage, deploy Edge Function, GitHub Pages | **Belum diuji** — membutuhkan kredensial Anda. Ikuti langkah di bawah lalu jalankan checklist "Uji setelah deploy". |

Batas pengujian: PGlite memakai satu koneksi, jadi tes "tanpa double processing" memverifikasi hasil benar, tetapi kunci baris (`FOR UPDATE SKIP LOCKED`) belum diuji dengan banyak koneksi bersamaan.

## Struktur

```
src/            components, pages, layouts, hooks, services, lib, types, index.css
supabase/
  migrations/   0001 schema · 0002 functions (FIFO) · 0003 RLS+storage · 0004 seed
  functions/    track-order (publik) + _shared/token.ts
  config.toml   signup dimatikan, verify_jwt=false khusus track-order
  seed_demo.sql data contoh opsional (prefiks "DEMO", bukan data nyata)
tests/          db/ (PGlite), lib.test.ts, edge.test.ts, visual/check_responsive.py
public/         manifest, sw.js, offline.html, icons
.github/workflows/deploy.yml
```

## 1. Instalasi lokal

```bash
npm install
cp .env.example .env     # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm run dev
```

Hanya **anon key** yang boleh ada di frontend. **Service role key tidak pernah dipakai di browser** — ia hanya otomatis tersedia di dalam Edge Function.

## 2. Setup Supabase

1. Buat proyek di https://supabase.com.
2. **Migrasi database** — pilih salah satu:
   - SQL Editor: jalankan isi keempat file di `supabase/migrations/` **berurutan** (0001 → 0004).
   - CLI: `supabase link --project-ref <REF>` lalu `supabase db push`.
3. **Matikan pendaftaran publik**: Dashboard → Authentication → Sign In / Providers → nonaktifkan *Allow new users to sign up*. (`config.toml` hanya berlaku untuk Supabase lokal.)
4. **Storage** dibuat otomatis oleh migrasi 0003:
   - `order-files` — privat, maks 50 MB, hanya admin (lampiran desain; dibuka lewat signed URL 2–5 menit).
   - `branding` — publik baca (logo untuk nota), hanya admin tulis, maks 2 MB.
5. **Realtime**: migrasi menambahkan tabel `orders` ke publikasi `supabase_realtime`. Cek di Database → Replication bila perlu. Tanpa Realtime, aplikasi tetap memperbarui lewat polling 45 detik.

## 3. Membuat akun administrator (satu-satunya)

1. Dashboard → Authentication → Users → **Add user** → isi email + password (≥ 10 karakter), centang *Auto Confirm User*.
2. SQL Editor, jalankan **sekali**:
   ```sql
   select public.bootstrap_admin('email-admin@anda.com');
   ```
3. Fungsi menolak bila admin sudah ada, dan indeks unik menjamin hanya satu baris `admin_profile`. User lain yang terautentikasi **tidak** mendapat akses data apa pun (diuji).

## 4. Edge Function tracking publik

```bash
supabase functions deploy track-order --no-verify-jwt
supabase secrets set ALLOWED_ORIGINS="https://USERNAME.github.io,https://domain-anda.com"
```

`SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` disediakan otomatis oleh Supabase. Fungsi ini:
- memvalidasi format kode di server; hanya kode lacak acak 64-bit (`XXXX-XXXX-XXXX-XXXX`) yang diterima — **nomor order sengaja tidak bisa dipakai** karena mudah ditebak;
- memanggil `public_track_lookup` yang hanya mengembalikan: nomor order, nama pekerjaan, tanggal terima, status, riwayat status (waktu saja), estimasi, nama/WA usaha;
- **tidak** mengembalikan telepon, nama pelanggan, harga/DP/sisa, catatan, alasan tunda/batal, atau lampiran (diuji);
- rate limit per IP (di-hash): 20 permintaan/menit dan 10 tebakan salah/15 menit.

## 5. Deploy GitHub Pages

1. Push ke GitHub (branch `main`).
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions:
   - Secrets: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - Variables (opsional): `VITE_BASE_PATH` (default `/<nama-repo>/`), `VITE_PUBLIC_WHATSAPP`
4. Push → workflow menjalankan typecheck, tes, build, lalu deploy. Aplikasi memakai **HashRouter** (`/#/track?k=…`) agar link/QR tidak 404 di GitHub Pages.

**Custom domain**: tambahkan domain di Settings → Pages, buat DNS CNAME ke `USERNAME.github.io`, set variable `VITE_BASE_PATH=/`, dan tambahkan domain itu ke `ALLOWED_ORIGINS` Edge Function.

## 6. Uji setelah deploy (checklist)

1. Login admin → Pengaturan: isi identitas, nomor WhatsApp, logo.
2. Pesanan baru (dengan berkas) → muncul nomor `KD-YYMMDD-001`, kode lacak, QR.
3. Buka `/#/track` di ponsel/jendela privat, masukkan kode → status tampil; kode salah → "tidak ditemukan"; >10 salah → 429.
4. Buat 3 pesanan → Antrean urut sesuai masuk; "Ambil pekerjaan berikutnya" mengambil yang tertua.
5. Tunda satu (alasan wajib) → keluar antrean; lanjutkan → kembali ke posisi asli.
6. Ubah prioritas (alasan wajib) → cek riwayat prioritas di detail.
7. Buka dua tab, ubah status di satu → tab lain ikut berubah (Realtime).
8. Cetak nota 80 mm / 58 mm / A4; ekspor laporan Excel/CSV/PDF.
9. Instal sebagai PWA (Add to Home Screen); matikan jaringan → halaman offline tampil.

## 7. Aturan FIFO (di database, bukan di frontend)

- Urutan antrean `waiting`: **prioritas (tinggi dulu) → `received_at` → `seq`** (identity, tie-breaker). Hanya view `v_queue` / fungsi SQL yang menentukan; UI membaca `queue_position` dari server.
- Pesanan baru selalu di belakang (`received_at = now()` di database). Deadline **tidak** memengaruhi urutan.
- Prioritas hanya mengubah urutan kerja, tidak menyentuh `received_at`; wajib alasan; log menyimpan prioritas sebelumnya, posisi asal/baru, dan waktu masuk asli (`order_priority_logs`).
- Mengerjakan pesanan yang bukan teratas = mendahului antrean: wajib alasan, dicatat sebagai `queue_skip`.
- `take_next_order()` memilih dan mengubah status dalam satu transaksi dengan `FOR UPDATE SKIP LOCKED`.
- Tertunda: alasan wajib, keluar dari antrean; dilanjutkan → `waiting` dengan `received_at` asli. Riwayat status tidak pernah dihapus.
- Kolom antrean/status/`received_at`/`order_code` tidak dapat diubah lewat update langsung (trigger `orders_protect`); hanya lewat fungsi RPC.
- Nomor order: counter per hari (zona waktu dari pengaturan, default Asia/Makassar) dengan upsert atomik → unik dan tidak berubah. Draft tidak masuk antrean sampai dipublikasikan.

## 8. Keamanan

- RLS aktif di **semua** tabel; `anon` tidak punya hak apa pun pada tabel maupun fungsi; tabel `order_counters`/`rate_limits` tanpa policy.
- Klien tidak bisa INSERT/DELETE langsung pada `orders` (hanya RPC; hapus = soft delete). Audit log otomatis (trigger) untuk pesanan, kategori, pengaturan, lampiran.
- Uang memakai `numeric(14,2)`; total dan sisa adalah kolom generated; status bayar dihitung trigger.
- Satu-satunya data di `localStorage`: token sesi Supabase Auth (dibutuhkan agar sesi bertahan) dan preferensi tema. Data pesanan tidak disimpan di browser; service worker tidak meng-cache permintaan lintas-origin (Supabase).
- Ekspor CSV menetralkan karakter formula (`= + - @`). Pencarian disanitasi sebelum masuk filter PostgREST.

## 9. Menjalankan tes

```bash
npm test                     # 40 tes: DB (PGlite), unit, validasi Edge Function
npm run typecheck
# Uji responsif (butuh Chrome + playwright python):
VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_ANON_KEY=mock VITE_BASE_PATH=/ npx vite build --outDir /tmp/dist-mock
VITE_BASE_PATH=/ npx vite preview --outDir /tmp/dist-mock --port 4173 &
python3 tests/visual/check_responsive.py
```

## 10. Catatan & batasan

- Impor `xlsx` (SheetJS 0.18) hanya dipakai untuk **menulis** laporan; jangan dipakai membaca berkas tak tepercaya.
- Drag-and-drop Board memakai HTML5 DnD (desktop). Pada layar sentuh dipakai tombol aksi cepat, yang lebih andal.
- Backup JSON mencakup data tabel; berkas lampiran di Storage dicadangkan terpisah dari dashboard Supabase.
- Pencarian memakai `ilike` biasa; untuk puluhan ribu pesanan tambahkan indeks `pg_trgm`.
- Font Inter dimuat dari Google Fonts; tanpa internet, font sistem dipakai.
- Data contoh: `supabase/seed_demo.sql` (opsional). Hapus: `delete from public.orders where customer_name like 'DEMO %';`
