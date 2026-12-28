-- KRISNA ORDER FLOW — RLS, grant, storage, realtime

-- =========================================================
-- RLS pada SEMUA tabel
-- =========================================================
alter table public.admin_profile        enable row level security;
alter table public.order_categories     enable row level security;
alter table public.app_settings         enable row level security;
alter table public.orders               enable row level security;
alter table public.order_status_logs    enable row level security;
alter table public.order_priority_logs  enable row level security;
alter table public.order_attachments    enable row level security;
alter table public.tracking_tokens      enable row level security;
alter table public.audit_logs           enable row level security;
alter table public.order_counters       enable row level security;   -- tanpa policy: tertutup
alter table public.rate_limits          enable row level security;   -- tanpa policy: tertutup

-- Admin saja. Tidak ada policy INSERT/DELETE pada orders: pembuatan lewat RPC create_order,
-- penghapusan hanya soft delete lewat RPC soft_delete_order.
create policy admin_profile_select on public.admin_profile for select to authenticated using (public.is_admin());

create policy categories_select on public.order_categories for select to authenticated using (public.is_admin());
create policy categories_insert on public.order_categories for insert to authenticated with check (public.is_admin());
create policy categories_update on public.order_categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy categories_delete on public.order_categories for delete to authenticated using (public.is_admin());

create policy settings_select on public.app_settings for select to authenticated using (public.is_admin());
create policy settings_insert on public.app_settings for insert to authenticated with check (public.is_admin());
create policy settings_update on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy orders_select on public.orders for select to authenticated using (public.is_admin());
create policy orders_update on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy status_logs_select   on public.order_status_logs   for select to authenticated using (public.is_admin());
create policy priority_logs_select on public.order_priority_logs for select to authenticated using (public.is_admin());
create policy tokens_select        on public.tracking_tokens     for select to authenticated using (public.is_admin());
create policy audit_select         on public.audit_logs          for select to authenticated using (public.is_admin());

create policy attachments_select on public.order_attachments for select to authenticated using (public.is_admin());
create policy attachments_insert on public.order_attachments for insert to authenticated with check (public.is_admin());
create policy attachments_update on public.order_attachments for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- =========================================================
-- GRANT: anon tidak punya akses apa pun ke tabel/fungsi aplikasi
-- =========================================================
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select, insert, update, delete on public.order_categories to authenticated;
grant select, insert, update         on public.app_settings, public.order_attachments to authenticated;
grant select, update                 on public.orders to authenticated;
grant select on public.order_status_logs, public.order_priority_logs, public.tracking_tokens,
                public.audit_logs, public.admin_profile, public.v_queue to authenticated;

-- service_role (Edge Function) sebelumnya kehilangan hak SELECT/INSERT/UPDATE/DELETE
-- karena grant default Supabase digantikan grant di atas. Lihat 0008_service_role_grants.
grant select, insert, update, delete on
  public.orders, public.order_attachments, public.order_status_logs, public.order_priority_logs,
  public.tracking_tokens, public.app_settings, public.admin_profile, public.order_counters, public.rate_limits
to service_role;
grant select on public.v_queue to service_role;
grant usage, select on all sequences in schema public to service_role;

-- grant default Supabase untuk tabel baru: service_role harus tetap mendapat akses penuh
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

grant execute on function
  public.is_admin(), public.priority_rank(public.order_priority),
  public.create_order(jsonb, boolean), public.publish_draft(uuid), public.take_next_order(),
  public.change_status(uuid, public.order_status, text, text),
  public.set_priority(uuid, public.order_priority, text),
  public.soft_delete_order(uuid), public.regenerate_tracking_token(uuid),
  public.dashboard_stats(), public.report_summary(timestamptz, timestamptz)
to authenticated;

-- Hanya Edge Function (service_role) yang boleh memanggil lookup publik dan rate limit
grant execute on function public.public_track_lookup(text), public.check_rate_limit(text, int, int) to service_role;

-- =========================================================
-- STORAGE
-- order-files : privat (lampiran desain), hanya admin
-- branding    : publik baca (logo), hanya admin tulis
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('order-files', 'order-files', false, 52428800),
       ('branding',    'branding',    true,  2097152)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit;

create policy "order-files admin select" on storage.objects for select to authenticated
  using (bucket_id = 'order-files' and public.is_admin());
create policy "order-files admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'order-files' and public.is_admin());
create policy "order-files admin update" on storage.objects for update to authenticated
  using (bucket_id = 'order-files' and public.is_admin());
create policy "order-files admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'order-files' and public.is_admin());

create policy "branding public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'branding');
create policy "branding admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.is_admin());
create policy "branding admin update" on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.is_admin());
create policy "branding admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.is_admin());

-- =========================================================
-- REALTIME (hanya untuk admin yang terautentikasi; RLS tetap berlaku)
-- =========================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
