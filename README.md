# KRISNA ORDER FLOW

Sistem antrean **pembuatan Laporan PKL** siswa untuk **KRISNA DIGITAL**.
Siswa mengisi formulir publik tanpa login, data masuk antrean FIFO, admin mengelola waktu, pembayaran/DP, lampiran, dan status.

React + Vite + TypeScript + Tailwind di frontend; Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions) di backend.

## Link formulir publik

Setelah GitHub Pages aktif, bagikan tautan:

```
https://krisna-digital.github.io/orderflow/#/form
```

Tautan juga tampil di menu **Pengaturan → Link form customer** (ada tombol salin) dan di halaman login/tracking.

## Fitur

- **Formulir publik `/form`** — tanpa login, mobile-first, **semua kolom opsional** (boleh sebagian atau kosong):
  - Data Siswa: Nama; Nomor WhatsApp (diawali 0, bukan 62/+62); Kelas / No. Absen; Kompetensi Keahlian; NIS / NISN.
  - Data PKL: Tempat PKL; Tanggal PKL (mulai–selesai); Guru Pembimbing; Nama HRD Tempat PKL.
  - Penandatangan: Kepala Program Keahlian Perhotelan/Kuliner; Kepala Sekolah; Waka Kurikulum; Waka Humas.
  - Jam & Kegiatan Selama Training; Tugas Shift Pagi; Tugas Shift Sore.
  - Lampiran **Foto Magang** (gambar saja) dan **Struktur Organisasi Hotel** (gambar atau PDF), maksimal 10 MB per berkas, total 40 MB. **Video ditolak** berdasarkan MIME, ekstensi, dan magic bytes.
- **Nama Pesanan** diisi admin (placeholder "Nama hotel training"). Untuk kiriman publik, otomatis mengikuti **Tempat PKL**.
- **Waktu masuk, deadline, estimasi selesai, harga/diskon/DP, status pembayaran** hanya diatur admin.
- Antrean FIFO dengan prioritas, papan produksi, riwayat, laporan ekspor Excel/CSV/TXT/PDF, nota cetak (80 mm/58 mm/A4), QR + kode lacak publik, dan WhatsApp.
- **Pengambilan data oleh admin**: kiriman formulir publik masuk ke menu **Antrean FIFO** (`#/queue`), tersimpan di tabel `orders` Supabase (status `waiting`, bukan draft). Detail lengkap + lampiran dibuka di halaman detail; unduh seluruh data formulir (termasuk Nomor WhatsApp dan semua isian PKL) lewat **Laporan → Excel/CSV/TXT** (sheet/kolom "Data Formulir"; TXT berisi blok teks rapi per siswa) atau backup JSON di **Pengaturan**.
- Setelah mengirim formulir, siswa langsung menerima nomor pesanan, kode lacak, tautan lacak, dan dapat mengisi formulir lagi.

## Status pengujian

| Bagian | Status |
|---|---|
| Logika FIFO, status, prioritas, RLS, grant, tracking token, RPC formulir PKL (29 tes) | **Lulus** — migrasi asli dijalankan di PostgreSQL (PGlite) |
| Utilit frontend + validasi lampiran/payload Edge Function (26 tes) | **Lulus** |
| `tsc` typecheck dan `vite build` | **Lulus** |
| Responsif 320–1440 px tanpa horizontal overflow | Skrip ada di `tests/visual/check_responsive.py` (butuh Chrome + Playwright Python) |
| Terhadap proyek Supabase **nyata** (deploy Edge Function, Storage, GitHub Pages) | Perlu dijalankan di lingkungan proyek Anda |

Batas pengujian: PGlite memakai satu koneksi, jadi tes "tanpa double processing" memverifikasi hasil benar, tetapi kunci baris (`FOR UPDATE SKIP LOCKED`) belum diuji dengan banyak koneksi bersamaan.

## Struktur

```
src/            components, pages, layouts, hooks, services, lib, types, index.css
supabase/
  migrations/   0001 schema · 0002 functions (FIFO) · 0003 RLS+storage · 0004 seed · 0005 pkl_reports · 0006 publish_draft_fifo · 0007 public_phone · 0008 service_role_grants
  functions/    track-order (publik) · submit-order (publik) · _shared/{token,submission}.ts
  config.toml   signup dimatikan, verify_jwt=false untuk kedua fungsi publik
  seed_demo.sql data contoh opsional (awalan "DEMO")
tests/          db/ (PGlite), lib.test.ts, edge.test.ts, visual/check_responsive.py
public/         manifest, sw.js, offline.html, icons
.github/workflows/deploy.yml
```

## 1. Instalasi lokal

```bash
npm install
cp .env.example .env     # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm run dev              # form publik: http://localhost:5173/#/form
```

Hanya **anon/publishable key** yang boleh ada di frontend. **Service role key tidak pernah dipakai di browser** — hanya tersedia otomatis di dalam Edge Function.

## 2. Setup Supabase

1. Buat proyek di https://supabase.com lalu `supabase link --project-ref <REF>`.
2. **Migrasi database**:
   - Proyek baru: jalankan isi `supabase/migrations/0001` → `0005` berurutan di SQL Editor (atau `supabase db push` bila riwayat migrasi masih kosong).
   - Proyek yang sudah menjalankan 0001–0004 (mis. proyek orderFLOW lama): cukup jalankan **`20260101000005_pkl_reports.sql`**, lalu **`20260101000006_publish_draft_fifo.sql`** (urutan draft yang dipublikasikan selalu di belakang), **`20260101000007_public_phone.sql`** (menyimpan Nomor WhatsApp dari formulir publik), dan **`20260101000008_service_role_grants.sql`** (mengembalikan hak akses `service_role` agar unggah lampiran tidak gagal `permission denied for table order_attachments`). Keempatnya hanya menambah/mengganti definisi tanpa menghapus data lama.
   - Jangan jalankan `supabase db push` pada proyek lama yang riwayat migrasinya belum tercatat — akan mencoba mengulang 0001–0004. Gunakan `supabase db query --remote --yes` dengan isi file migrasi baru.
3. **Matikan pendaftaran publik**: Dashboard → Authentication → Sign In / Providers → nonaktifkan *Allow new users to sign up*.
4. **Storage** dibuat oleh migrasi 0003:
   - `order-files` — privat, hanya admin (lampiran dibuka lewat signed URL 2–5 menit).
   - `branding` — publik baca (logo nota), hanya admin tulis, maks 2 MB.
5. **Realtime**: migrasi menambahkan `orders` ke publikasi `supabase_realtime`.

## 3. Akun administrator (tunggal)

1. Dashboard → Authentication → Users → **Add user** (email + password ≥ 10 karakter, centang *Auto Confirm User*).
2. SQL Editor, jalankan sekali:
   ```sql
   select public.bootstrap_admin('email-admin@anda.com');
   ```
3. Fungsi menolak bila admin sudah ada, dan indeks unik menjamin hanya satu baris `admin_profile`.

## 4. Deploy Edge Functions

```bash
supabase functions deploy submit-order --no-verify-jwt
supabase functions deploy track-order --no-verify-jwt
supabase secrets set ALLOWED_ORIGINS="https://krisna-digital.github.io,https://domain-anda.com"
```

`SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` disediakan otomatis oleh Supabase.

- **`submit-order`** — satu-satunya jalur kirim formulir publik:
  - menerima `multipart/form-data`: field `payload` (JSON teks formulir) + berkas `foto_magang` / `struktur_organisasi`;
  - memvalidasi teks (trim, batas panjang, semua opsional), validasi lampiran (gambar/PDF, tolak video, maks 10 MB/berkas, 10 foto + 3 struktur, total 40 MB), dan **magic bytes** untuk mencegah video yang diganti nama menjadi `.jpg`;
  - menerima MIME generik/kosong dari browser HP (`application/octet-stream`, `application/zip`, MIME kosong) — jenis asli tetap ditentukan dari ekstensi + byte pertama, dan Content-Type disimpan sesuai jenis sebenarnya;
  - rate limit 6 pengiriman / 10 menit per IP (di-hash);
  - membuat antrean lewat RPC `create_public_order` (service role), mengunggah lampiran, dan membatalkan antrean lewat `discard_public_order` bila unggah gagal;
  - mengembalikan `order_code`, `tracking_token`, dan jumlah lampiran.
- **Perbaikan unggah lampiran**: input berkas tidak memakai filter `accept` yang ketat (sebagian HP mengabaikan pilihan atau mengirim MIME generik), nama berkas dinormalkan sebelum dikirim, dan pesan galat server/gateway (413, 404, teks non-JSON) ditampilkan apa adanya ke siswa.
- **`track-order`** — pelacakan publik:
  - hanya kode lacak acak 64-bit (`XXXX-XXXX-XXXX-XXXX`) yang valid; nomor pesanan tidak bisa dipakai;
  - hanya mengembalikan nomor pesanan, nama pesanan, tanggal masuk, status, riwayat waktu, estimasi, nama/WA usaha;
  - **tidak** mengembalikan nama siswa, telepon, kelas, NIS, tempat PKL, harga/DP, atau lampiran;
  - rate limit per IP (di-hash): 20 permintaan/menit dan 10 tebakan salah/15 menit.

## 5. Deploy GitHub Pages

1. Push ke branch `main`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions:
   - Secrets: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - Variables (opsional): `VITE_BASE_PATH` (default `/<nama-repo>/`), `VITE_PUBLIC_WHATSAPP`
4. Workflow menjalankan typecheck, tes, build, lalu deploy. Aplikasi memakai **HashRouter** (`/orderflow/#/form`, `/orderflow/#/track?k=…`) agar link/QR tidak 404 di GitHub Pages.

**Custom domain**: tambahkan domain di Settings → Pages, buat DNS CNAME, set variable `VITE_BASE_PATH=/`, dan tambahkan domain ke `ALLOWED_ORIGINS`.

## 6. Uji setelah deploy

1. Buka `https://krisna-digital.github.io/orderflow/#/form` di ponsel dan desktop:
   - kirim formulir kosong → berhasil, muncul nomor pesanan + kode lacak;
   - kirim sebagian data + foto → berhasil;
   - kirim PDF di Struktur Organisasi → berhasil; PDF di Foto Magang → ditolak;
   - unggah berkas yang MIME-nya generik (mis. dari HP) → tetap berhasil selama ekstensi & isi berkas gambar/PDF;
   - coba unggah video (mp4) atau video yang diganti nama `.jpg` → ditolak;
2. Login admin → **Pengaturan**: cek link form customer, identitas, nomor WhatsApp, logo.
3. Data kiriman publik masuk antrean paling belakang (menu **Antrean FIFO**) dan tabel `orders`; **Nama Pesanan** = Tempat PKL; waktu masuk otomatis; harga/DP kosong. Nomor WhatsApp tampil di detail, riwayat, laporan, dan ikut terunduh di **Laporan → Excel/CSV/TXT** serta backup JSON.
4. Ubah data admin (tambah Nama Pesanan, deadline, estimasi, harga/DP) → tersimpan.
5. Buka link lacak dari halaman sukses → status tampil tanpa membocorkan data pribadi; kode salah → tidak ditemukan; >10 salah → 429.
6. Uji FIFO: buat 3 kiriman → urutan sesuai waktu masuk; tunda (alasan wajib) → keluar antrean; lanjutkan → kembali ke posisi asli; ubah prioritas → tercatat di riwayat.
7. Cetak nota 80 mm / 58 mm / A4; ekspor laporan Excel/CSV/TXT/PDF; uji WhatsApp.
8. Buka dua tab, ubah status di satu tab → tab lain ikut berubah (Realtime).

## 7. Aturan FIFO (di database, bukan frontend)

- Urutan antrean `waiting`: **prioritas (tinggi dulu) → `received_at` → `seq`**. Hanya view `v_queue` / fungsi SQL yang menentukan; UI membaca `queue_position` dari server.
- Data baru selalu di belakang (`received_at = now()` di database). Deadline **tidak** memengaruhi urutan.
- Prioritas hanya mengubah urutan kerja, tidak menyentuh `received_at`; wajib alasan; log menyimpan posisi asal/baru dan waktu masuk asli.
- Mengerjakan yang bukan teratas = mendahului antrean: wajib alasan, dicatat sebagai `queue_skip`.
- `take_next_order()` memilih dan mengubah status dalam satu transaksi dengan `FOR UPDATE SKIP LOCKED`.
- Tertunda: alasan wajib, keluar dari antrean; dilanjutkan → `waiting` dengan `received_at` asli. Riwayat status tidak dihapus.
- Kolom antrean/status/`received_at`/`order_code` tidak dapat diubah lewat update langsung (trigger `orders_protect`).
- Nomor order `KD-YYMMDD-NNN`: counter harian (zona waktu pengaturan, default Asia/Makassar), atomik dan tidak berubah. Draft tidak masuk antrean sampai dipublikasikan.

## 8. Keamanan

- Semua kolom formulir PKL opsional; validasi panjang & pembersihan dilakukan di klien dan Edge Function (`_shared/submission.ts`) serta constraint database.
- Lampiran publik hanya bisa masuk lewat `submit-order` (service role). Bucket `order-files` tetap privat; admin membuka berkas via signed URL.
- RLS aktif di semua tabel; `anon` tidak punya hak pada tabel/fungsi; `create_public_order` dan `discard_public_order` hanya bisa dipanggil `service_role`.
- Video tidak diizinkan di kedua jenis lampiran; dicek dari MIME, ekstensi, dan byte awal berkas.
- Uang memakai `numeric(14,2)`; total & sisa generated; status bayar dihitung trigger.
- Satu-satunya data di `localStorage`: token sesi Supabase Auth dan preferensi tema. Service worker tidak meng-cache permintaan lintas-origin.
- Ekspor CSV menetralkan karakter formula; pencarian disanitasi sebelum filter PostgREST.

## 9. Menjalankan tes

```bash
npm test                     # 55 tes: DB (PGlite), unit, validasi lampiran/payload
npm run typecheck
npm run build
# Uji responsif (butuh Chrome + Playwright Python):
VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_ANON_KEY=mock VITE_BASE_PATH=/ npx vite build --outDir /tmp/dist-mock
VITE_BASE_PATH=/ npx vite preview --outDir /tmp/dist-mock --port 4173 &
python3 tests/visual/check_responsive.py
```

## 10. Catatan & batasan

- `xlsx` (SheetJS) hanya dipakai untuk **menulis** laporan ekspor; jangan dipakai membaca berkas tak tepercaya.
- Kompresi gambar besar dilakukan di browser untuk JPG/PNG/WEBP/BMP sebelum diunggah; PDF, GIF, HEIC/HEIF, AVIF dikirim apa adanya (maks 10 MB/berkas).
- Backup JSON mencakup data tabel; berkas lampiran di Storage dicadangkan terpisah dari dashboard Supabase.
- Pencarian memakai `ilike`; untuk data sangat besar tambahkan indeks `pg_trgm`.
- Font Inter dimuat dari Google Fonts; tanpa internet, font sistem dipakai.
- Data contoh: `supabase/seed_demo.sql` (opsional). Hapus: `delete from public.orders where customer_name like 'DEMO %';` (jalankan sebagai postgres; untuk aplikasi gunakan soft delete admin bila perlu).
