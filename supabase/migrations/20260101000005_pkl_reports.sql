-- KRISNA ORDER FLOW — migrasi formulir Laporan PKL
-- Aplikasi khusus antrean pembuatan laporan PKL: hapus kategori & field cetak,
-- tambah data siswa/PKL, jenis lampiran, dan RPC publik (service_role saja).

-- =========================================================
-- 1) Hapus kategori dan field yang tidak dipakai lagi
-- =========================================================
drop index if exists public.orders_category_idx;
alter table public.orders drop constraint if exists orders_category_id_fkey;
-- View v_queue memakai o.* sehingga harus dibuat ulang setelah kolom berubah
drop view if exists public.v_queue;

alter table public.orders
  drop column if exists category_id,
  drop column if exists specification,
  drop column if exists size,
  drop column if exists material,
  drop column if exists quantity,
  drop column if exists color,
  drop column if exists notes,
  drop column if exists admin_notes;

drop table if exists public.order_categories cascade;

-- Semua isian opsional: nama & nama pesanan boleh kosong
alter table public.orders
  alter column customer_name drop not null,
  alter column job_name drop not null;
alter table public.orders drop constraint if exists orders_customer_name_check;
alter table public.orders drop constraint if exists orders_job_name_check;

-- =========================================================
-- 2) Field data siswa & PKL
-- =========================================================
alter table public.orders
  add column if not exists class_no text,
  add column if not exists competency text,
  add column if not exists nis_nisn text,
  add column if not exists pkl_place text,
  add column if not exists pkl_period text,
  add column if not exists mentor_teacher text,
  add column if not exists head_of_program text,
  add column if not exists principal text,
  add column if not exists vice_principal_curriculum text,
  add column if not exists vice_principal_humas text,
  add column if not exists hrd_name text,
  add column if not exists training_activity text,
  add column if not exists morning_shift_tasks text,
  add column if not exists evening_shift_tasks text;

alter table public.orders drop constraint if exists orders_text_len_chk;
alter table public.orders add constraint orders_text_len_chk check (
  char_length(coalesce(customer_name, '')) <= 120
  and char_length(coalesce(customer_phone, '')) <= 30
  and char_length(coalesce(job_name, '')) <= 160
  and char_length(coalesce(class_no, '')) <= 40
  and char_length(coalesce(competency, '')) <= 80
  and char_length(coalesce(nis_nisn, '')) <= 40
  and char_length(coalesce(pkl_place, '')) <= 160
  and char_length(coalesce(pkl_period, '')) <= 100
  and char_length(coalesce(mentor_teacher, '')) <= 120
  and char_length(coalesce(head_of_program, '')) <= 120
  and char_length(coalesce(principal, '')) <= 120
  and char_length(coalesce(vice_principal_curriculum, '')) <= 120
  and char_length(coalesce(vice_principal_humas, '')) <= 120
  and char_length(coalesce(hrd_name, '')) <= 120
  and char_length(coalesce(training_activity, '')) <= 2000
  and char_length(coalesce(morning_shift_tasks, '')) <= 1000
  and char_length(coalesce(evening_shift_tasks, '')) <= 1000
);

-- Antrean FIFO (kolom mengikuti tabel orders terbaru)
create view public.v_queue with (security_invoker = true) as
select o.*,
       (row_number() over (
          order by public.priority_rank(o.priority) desc, o.received_at asc, o.seq asc
       ))::int as queue_position
from public.orders o
where o.status = 'waiting' and not o.is_draft and o.deleted_at is null;

-- =========================================================
-- 3) Jenis lampiran
-- =========================================================
alter table public.order_attachments
  add column if not exists kind text not null default 'foto_magang';
alter table public.order_attachments drop constraint if exists order_attachments_kind_check;
alter table public.order_attachments add constraint order_attachments_kind_check
  check (kind in ('foto_magang', 'struktur_organisasi'));

-- =========================================================
-- 4) RPC admin create_order (field baru, semua opsional)
-- =========================================================
create or replace function public.create_order(p jsonb, p_draft boolean default false)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);

  insert into public.orders (
    order_code, customer_name, customer_phone, job_name,
    class_no, competency, nis_nisn, pkl_place, pkl_period, mentor_teacher,
    head_of_program, principal, vice_principal_curriculum, vice_principal_humas, hrd_name,
    training_activity, morning_shift_tasks, evening_shift_tasks,
    deadline, estimated_completion, price, discount, down_payment, is_draft, received_at
  ) values (
    public._next_order_code(now()),
    nullif(btrim(p ->> 'customer_name'), ''),
    nullif(btrim(p ->> 'customer_phone'), ''),
    nullif(btrim(p ->> 'job_name'), ''),
    nullif(btrim(p ->> 'class_no'), ''),
    nullif(btrim(p ->> 'competency'), ''),
    nullif(btrim(p ->> 'nis_nisn'), ''),
    nullif(btrim(p ->> 'pkl_place'), ''),
    nullif(btrim(p ->> 'pkl_period'), ''),
    nullif(btrim(p ->> 'mentor_teacher'), ''),
    nullif(btrim(p ->> 'head_of_program'), ''),
    nullif(btrim(p ->> 'principal'), ''),
    nullif(btrim(p ->> 'vice_principal_curriculum'), ''),
    nullif(btrim(p ->> 'vice_principal_humas'), ''),
    nullif(btrim(p ->> 'hrd_name'), ''),
    nullif(btrim(p ->> 'training_activity'), ''),
    nullif(btrim(p ->> 'morning_shift_tasks'), ''),
    nullif(btrim(p ->> 'evening_shift_tasks'), ''),
    nullif(p ->> 'deadline', '')::timestamptz,
    nullif(p ->> 'estimated_completion', '')::timestamptz,
    coalesce(nullif(p ->> 'price', '')::numeric, 0),
    coalesce(nullif(p ->> 'discount', '')::numeric, 0),
    coalesce(nullif(p ->> 'down_payment', '')::numeric, 0),
    p_draft, now()
  ) returning * into o;

  insert into public.tracking_tokens (order_id, token) values (o.id, public._new_tracking_token());

  if not p_draft then
    insert into public.order_status_logs (order_id, from_status, to_status, reason)
    values (o.id, null, 'waiting', 'Pendaftaran diterima');
  end if;
  return o;
end $$;

-- =========================================================
-- 5) RPC publik (hanya service_role / Edge Function submit-order)
-- =========================================================
create or replace function public.create_public_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_token text;
begin
  perform set_config('app.internal', '1', true);
  -- Nama pesanan otomatis mengikuti Tempat PKL (nama hotel training)
  insert into public.orders (
    order_code, customer_name, job_name,
    class_no, competency, nis_nisn, pkl_place, pkl_period, mentor_teacher,
    head_of_program, principal, vice_principal_curriculum, vice_principal_humas, hrd_name,
    training_activity, morning_shift_tasks, evening_shift_tasks,
    is_draft, received_at
  ) values (
    public._next_order_code(now()),
    nullif(btrim(p ->> 'customer_name'), ''),
    nullif(btrim(p ->> 'pkl_place'), ''),
    nullif(btrim(p ->> 'class_no'), ''),
    nullif(btrim(p ->> 'competency'), ''),
    nullif(btrim(p ->> 'nis_nisn'), ''),
    nullif(btrim(p ->> 'pkl_place'), ''),
    nullif(btrim(p ->> 'pkl_period'), ''),
    nullif(btrim(p ->> 'mentor_teacher'), ''),
    nullif(btrim(p ->> 'head_of_program'), ''),
    nullif(btrim(p ->> 'principal'), ''),
    nullif(btrim(p ->> 'vice_principal_curriculum'), ''),
    nullif(btrim(p ->> 'vice_principal_humas'), ''),
    nullif(btrim(p ->> 'hrd_name'), ''),
    nullif(btrim(p ->> 'training_activity'), ''),
    nullif(btrim(p ->> 'morning_shift_tasks'), ''),
    nullif(btrim(p ->> 'evening_shift_tasks'), ''),
    false, now()
  ) returning * into o;

  v_token := public._new_tracking_token();
  insert into public.tracking_tokens (order_id, token) values (o.id, v_token);
  insert into public.order_status_logs (order_id, from_status, to_status, reason)
  values (o.id, null, 'waiting', 'Pendaftaran diterima');

  return jsonb_build_object('id', o.id, 'order_code', o.order_code, 'tracking_token', v_token);
end $$;

-- Batalkan pesanan publik bila unggah lampiran gagal (hanya service_role)
create or replace function public.discard_public_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.internal', '1', true);
  delete from public.orders where id = p_order_id and is_draft = false;
end $$;

revoke all on function public.create_public_order(jsonb) from public, anon, authenticated;
revoke all on function public.discard_public_order(uuid) from public, anon, authenticated;
grant execute on function public.create_public_order(jsonb) to service_role;
grant execute on function public.discard_public_order(uuid) to service_role;
revoke all on public.v_queue from anon;
grant select on public.v_queue to authenticated;
