-- KRISNA ORDER FLOW — pulihkan hak akses service_role yang hilang.
-- Gejala: kiriman formulir publik + lampiran gagal dengan
--   "permission denied for table order_attachments"
-- karena migrasi 0003 mencabut hak semua tabel dari anon & public, dan
-- service_role hanya tersisa REFERENCES/TRIGGER/TRUNCATE (bukan SELECT/INSERT/UPDATE/DELETE).
--
-- Edge Function memakai service_role untuk: create_public_order/discard_public_order,
-- check_rate_limit, unggah lampiran (storage), dan insert metadata order_attachments.
-- RLS tetap aktif; service_role melewati RLS hanya untuk operasi yang di-grant di sini.

-- Tabel milik schema public (tanpa sequence internasional/audit)
grant select, insert, update, delete on
  public.orders,
  public.order_attachments,
  public.order_status_logs,
  public.order_priority_logs,
  public.tracking_tokens,
  public.app_settings,
  public.admin_profile
to service_role;

-- Tabel internal (dipakai RPC/RPC publik lewat security definer, tetap aman bila di-grant)
grant select, insert, update, delete on
  public.order_counters,
  public.rate_limits
to service_role;

-- View antrean (dibaca Edge Function bila perlu)
grant select on public.v_queue to service_role;

-- Sequence (identitas) untuk tabel yang di-insert service_role
grant usage, select on all sequences in schema public to service_role;

-- RPC yang dipanggil Edge Function (idempoten dengan 0003/0005/0007)
grant execute on function
  public.check_rate_limit(text, int, int),
  public.create_public_order(jsonb),
  public.discard_public_order(uuid),
  public.public_track_lookup(text)
to service_role;
