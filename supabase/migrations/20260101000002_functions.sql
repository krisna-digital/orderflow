-- KRISNA ORDER FLOW — fungsi, trigger, dan logika FIFO (semua atomik di database)

-- =========================================================
-- Utilitas
-- =========================================================
create function public.set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_profile where user_id = auth.uid())
$$;

create function public._require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: hanya administrator' using errcode = '42501';
  end if;
end $$;

create function public._setting(p_key text, p_field text, p_default text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select value ->> p_field from public.app_settings where key = p_key), p_default)
$$;

-- Bobot prioritas: makin besar makin dahulu. Hanya memengaruhi urutan, bukan timestamp asli.
create function public.priority_rank(p public.order_priority) returns int
language sql immutable as $$
  select case p when 'very_urgent' then 2 when 'urgent' then 1 else 0 end
$$;

-- Bootstrap admin: jalankan SEKALI di SQL Editor setelah membuat user di Supabase Auth.
create function public.bootstrap_admin(p_email text) returns text
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid;
begin
  if exists (select 1 from public.admin_profile) then
    raise exception 'Administrator sudah terdaftar. Bootstrap hanya dapat dilakukan sekali.';
  end if;
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then
    raise exception 'User dengan email % tidak ditemukan di Supabase Auth. Buat user terlebih dahulu.', p_email;
  end if;
  insert into public.admin_profile (user_id) values (v_id);
  return 'Administrator terdaftar: ' || p_email;
end $$;

-- =========================================================
-- Trigger: updated_at, status pembayaran, proteksi kolom, audit
-- =========================================================
create function public.orders_payment_status() returns trigger language plpgsql as $$
begin
  new.payment_status := case
    when (new.price - new.discount) > 0 and new.down_payment >= (new.price - new.discount) then 'paid'
    when new.down_payment > 0 then 'partial'
    else 'unpaid'
  end::public.payment_status;
  return new;
end $$;

-- Kolom FIFO/status hanya boleh diubah lewat fungsi RPC (yang menyetel app.internal=1)
create function public.orders_protect() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.internal', true), '') <> '1' then
    if new.order_code   is distinct from old.order_code
    or new.seq          is distinct from old.seq
    or new.received_at  is distinct from old.received_at
    or new.status       is distinct from old.status
    or new.priority     is distinct from old.priority
    or new.hold_reason  is distinct from old.hold_reason
    or new.held_at      is distinct from old.held_at
    or new.started_at   is distinct from old.started_at
    or new.completed_at is distinct from old.completed_at
    or new.cancelled_at is distinct from old.cancelled_at
    or new.cancel_reason is distinct from old.cancel_reason
    or new.is_draft     is distinct from old.is_draft
    or new.deleted_at   is distinct from old.deleted_at
    or new.created_by   is distinct from old.created_by
    or new.created_at   is distinct from old.created_at then
      raise exception 'Kolom antrean/status tidak boleh diubah langsung. Gunakan fungsi change_status / set_priority.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb; n jsonb; diff jsonb := '{}'::jsonb; k text; v_row text;
begin
  if tg_op = 'INSERT' then
    n := to_jsonb(new); v_row := coalesce(n ->> 'id', n ->> 'key');
    insert into public.audit_logs (actor, action, table_name, row_id, changes)
    values (auth.uid(), 'insert', tg_table_name, v_row, n);
  elsif tg_op = 'UPDATE' then
    o := to_jsonb(old); n := to_jsonb(new); v_row := coalesce(n ->> 'id', n ->> 'key');
    for k in select jsonb_object_keys(n) loop
      if k <> 'updated_at' and (n -> k) is distinct from (o -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
      end if;
    end loop;
    if diff <> '{}'::jsonb then
      insert into public.audit_logs (actor, action, table_name, row_id, changes)
      values (auth.uid(), 'update', tg_table_name, v_row, diff);
    end if;
  elsif tg_op = 'DELETE' then
    o := to_jsonb(old); v_row := coalesce(o ->> 'id', o ->> 'key');
    insert into public.audit_logs (actor, action, table_name, row_id, changes)
    values (auth.uid(), 'delete', tg_table_name, v_row, o);
  end if;
  return null;
end $$;

create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger orders_payment before insert or update on public.orders
  for each row execute function public.orders_payment_status();
create trigger orders_protect_trg before update on public.orders
  for each row execute function public.orders_protect();
create trigger categories_set_updated_at before update on public.order_categories
  for each row execute function public.set_updated_at();
create trigger settings_set_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

create trigger orders_audit after insert or update or delete on public.orders
  for each row execute function public.audit_trigger();
create trigger categories_audit after insert or update or delete on public.order_categories
  for each row execute function public.audit_trigger();
create trigger settings_audit after insert or update or delete on public.app_settings
  for each row execute function public.audit_trigger();
create trigger attachments_audit after insert or update or delete on public.order_attachments
  for each row execute function public.audit_trigger();

-- =========================================================
-- Antrean FIFO
-- Urutan: prioritas (tinggi dulu) -> received_at (lama dulu) -> seq (tie-breaker).
-- Deadline TIDAK memengaruhi urutan.
-- =========================================================
create view public.v_queue with (security_invoker = true) as
select o.*,
       (row_number() over (
          order by public.priority_rank(o.priority) desc, o.received_at asc, o.seq asc
       ))::int as queue_position
from public.orders o
where o.status = 'waiting' and not o.is_draft and o.deleted_at is null;

create function public._queue_position(p_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select q.pos::int from (
    select id, row_number() over (
      order by public.priority_rank(priority) desc, received_at asc, seq asc) as pos
    from public.orders
    where status = 'waiting' and not is_draft and deleted_at is null
  ) q where q.id = p_id
$$;

create function public._queue_head() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.orders
  where status = 'waiting' and not is_draft and deleted_at is null
  order by public.priority_rank(priority) desc, received_at asc, seq asc
  limit 1
$$;

-- Nomor order KD-YYMMDD-NNN: counter per hari, atomik lewat upsert (row lock)
create function public._next_order_code(p_at timestamptz) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_tz text := public._setting('general', 'timezone', 'Asia/Makassar');
  v_prefix text := coalesce(nullif(btrim(public._setting('order_number', 'prefix', 'KD')), ''), 'KD');
  v_day date := (p_at at time zone v_tz)::date;
  v_n int;
begin
  insert into public.order_counters (day, last_value) values (v_day, 1)
  on conflict (day) do update set last_value = public.order_counters.last_value + 1
  returning last_value into v_n;
  return v_prefix || '-' || to_char(v_day, 'YYMMDD') || '-' ||
         case when v_n < 1000 then lpad(v_n::text, 3, '0') else v_n::text end;
end $$;

create function public._new_tracking_token() returns text
language sql volatile as $$
  select regexp_replace(upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
                        '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4')
$$;

create function public._valid_transition(p_from public.order_status, p_to public.order_status) returns boolean
language sql immutable as $$
  select case p_from
    when 'waiting'       then p_to in ('processing', 'on_hold', 'cancelled')
    when 'processing'    then p_to in ('quality_check', 'on_hold', 'cancelled')
    when 'quality_check' then p_to in ('ready', 'processing', 'on_hold', 'cancelled')
    when 'ready'         then p_to in ('completed', 'cancelled')
    when 'on_hold'       then p_to in ('waiting', 'cancelled')
    else false
  end
$$;

-- =========================================================
-- RPC admin
-- =========================================================
create function public.create_order(p jsonb, p_draft boolean default false)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_name text := nullif(btrim(p ->> 'customer_name'), '');
  v_job  text := nullif(btrim(p ->> 'job_name'), '');
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  if v_name is null then raise exception 'Nama pelanggan wajib diisi'; end if;
  if v_job is null then raise exception 'Nama pekerjaan wajib diisi'; end if;

  insert into public.orders (
    order_code, customer_name, customer_phone, category_id, job_name, specification, size, material,
    quantity, color, notes, admin_notes, deadline, estimated_completion,
    price, discount, down_payment, is_draft, received_at
  ) values (
    public._next_order_code(now()), v_name, nullif(btrim(p ->> 'customer_phone'), ''),
    nullif(p ->> 'category_id', '')::uuid, v_job,
    nullif(btrim(p ->> 'specification'), ''), nullif(btrim(p ->> 'size'), ''),
    nullif(btrim(p ->> 'material'), ''), coalesce(nullif(p ->> 'quantity', '')::int, 1),
    nullif(btrim(p ->> 'color'), ''), nullif(btrim(p ->> 'notes'), ''),
    nullif(btrim(p ->> 'admin_notes'), ''),
    nullif(p ->> 'deadline', '')::timestamptz, nullif(p ->> 'estimated_completion', '')::timestamptz,
    coalesce(nullif(p ->> 'price', '')::numeric, 0), coalesce(nullif(p ->> 'discount', '')::numeric, 0),
    coalesce(nullif(p ->> 'down_payment', '')::numeric, 0), p_draft, now()
  ) returning * into o;

  insert into public.tracking_tokens (order_id, token) values (o.id, public._new_tracking_token());

  if not p_draft then
    insert into public.order_status_logs (order_id, from_status, to_status, reason)
    values (o.id, null, 'waiting', 'Pesanan diterima');
  end if;
  return o;
end $$;

create function public.publish_draft(p_order_id uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  select * into o from public.orders where id = p_order_id and deleted_at is null for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if not o.is_draft then raise exception 'Pesanan ini bukan draft'; end if;
  -- masuk antrean paling belakang sejak saat dipublikasikan
  update public.orders set is_draft = false, received_at = now() where id = o.id returning * into o;
  insert into public.order_status_logs (order_id, from_status, to_status, reason)
  values (o.id, null, 'waiting', 'Pesanan diterima');
  return o;
end $$;

-- Ambil pekerjaan berikutnya (atomik, tanpa double processing)
create function public.take_next_order() returns public.orders
language plpgsql security definer set search_path = public as $$
declare v_id uuid; o public.orders;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  select id into v_id from public.orders
  where status = 'waiting' and not is_draft and deleted_at is null
  order by public.priority_rank(priority) desc, received_at asc, seq asc
  limit 1
  for update skip locked;
  if v_id is null then return null; end if;
  update public.orders set status = 'processing', started_at = coalesce(started_at, now())
  where id = v_id returning * into o;
  insert into public.order_status_logs (order_id, from_status, to_status, reason)
  values (o.id, 'waiting', 'processing', 'Diambil dari antrean (FIFO)');
  return o;
end $$;

create function public.change_status(
  p_order_id uuid, p_to public.order_status, p_reason text default null, p_note text default null
) returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_from public.order_status;
  v_reason text := nullif(btrim(p_reason), '');
  v_pos int;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  select * into o from public.orders where id = p_order_id and deleted_at is null for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if o.is_draft then raise exception 'Draft tidak dapat diubah statusnya. Publikasikan terlebih dahulu.'; end if;
  v_from := o.status;
  if not public._valid_transition(v_from, p_to) then
    raise exception 'Perubahan status % -> % tidak valid', v_from, p_to;
  end if;

  if p_to = 'on_hold' then
    if v_reason is null then raise exception 'Alasan penundaan wajib diisi'; end if;
    update public.orders set status = 'on_hold', hold_reason = v_reason, held_at = now()
      where id = o.id returning * into o;

  elsif p_to = 'cancelled' then
    if v_reason is null then raise exception 'Alasan pembatalan wajib diisi'; end if;
    update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason,
           hold_reason = null, held_at = null
      where id = o.id returning * into o;

  elsif p_to = 'processing' and v_from = 'waiting' then
    -- Mendahului antrean hanya dengan persetujuan admin (alasan wajib) dan dicatat
    v_pos := public._queue_position(o.id);
    if public._queue_head() is distinct from o.id then
      if v_reason is null then
        raise exception 'Pesanan ini bukan antrean teratas (posisi %). Alasan wajib diisi untuk mendahului antrean.', v_pos;
      end if;
      insert into public.order_priority_logs
        (order_id, kind, previous_priority, new_priority, reason, original_queue_position, new_queue_position, original_received_at)
      values (o.id, 'queue_skip', o.priority, o.priority, v_reason, v_pos, 1, o.received_at);
    end if;
    update public.orders set status = 'processing', started_at = coalesce(started_at, now())
      where id = o.id returning * into o;

  elsif p_to = 'waiting' then   -- dilanjutkan dari tertunda: kembali ke antrean sesuai received_at ASLI
    update public.orders set status = 'waiting', hold_reason = null, held_at = null
      where id = o.id returning * into o;

  elsif p_to = 'processing' then  -- pengerjaan ulang dari pemeriksaan
    update public.orders set status = 'processing' where id = o.id returning * into o;

  elsif p_to = 'completed' then
    update public.orders set status = 'completed', completed_at = now() where id = o.id returning * into o;

  else
    update public.orders set status = p_to where id = o.id returning * into o;
  end if;

  insert into public.order_status_logs (order_id, from_status, to_status, reason, note)
  values (o.id, v_from, p_to, v_reason, nullif(btrim(p_note), ''));
  return o;
end $$;

create function public.set_priority(p_order_id uuid, p_priority public.order_priority, p_reason text)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  o public.orders; v_reason text := nullif(btrim(p_reason), ''); v_before int; v_after int;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Alasan perubahan prioritas wajib diisi (minimal 3 karakter)';
  end if;
  select * into o from public.orders where id = p_order_id and deleted_at is null for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if o.is_draft or o.status in ('completed', 'cancelled') then
    raise exception 'Prioritas tidak dapat diubah pada pesanan berstatus % ', o.status;
  end if;
  if o.priority = p_priority then raise exception 'Prioritas tidak berubah'; end if;

  v_before := public._queue_position(o.id);
  insert into public.order_priority_logs
    (order_id, kind, previous_priority, new_priority, reason, original_queue_position, original_received_at)
  values (o.id, 'priority_change', o.priority, p_priority, v_reason, v_before, o.received_at);
  update public.orders set priority = p_priority where id = o.id returning * into o;
  v_after := public._queue_position(o.id);
  update public.order_priority_logs set new_queue_position = v_after
   where id = (select max(id) from public.order_priority_logs where order_id = o.id);
  return o;
end $$;

create function public.soft_delete_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  select * into o from public.orders where id = p_order_id and deleted_at is null for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if not (o.is_draft or o.status in ('completed', 'cancelled')) then
    raise exception 'Hanya draft, pesanan selesai, atau dibatalkan yang dapat dihapus. Batalkan pesanan terlebih dahulu.';
  end if;
  update public.orders set deleted_at = now() where id = o.id;
end $$;

create function public.regenerate_tracking_token(p_order_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  perform public._require_admin();
  update public.tracking_tokens set is_active = false where order_id = p_order_id and is_active;
  v_token := public._new_tracking_token();
  insert into public.tracking_tokens (order_id, token) values (p_order_id, v_token);
  return v_token;
end $$;

-- =========================================================
-- Dashboard & laporan
-- =========================================================
create function public.dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text := public._setting('general', 'timezone', 'Asia/Makassar');
  v_today timestamptz := (date_trunc('day', now() at time zone v_tz)) at time zone v_tz;
  res jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'active',         count(*) filter (where status in ('waiting','processing','on_hold','quality_check','ready')),
    'waiting',        count(*) filter (where status = 'waiting'),
    'processing',     count(*) filter (where status = 'processing'),
    'on_hold',        count(*) filter (where status = 'on_hold'),
    'quality_check',  count(*) filter (where status = 'quality_check'),
    'ready',          count(*) filter (where status = 'ready'),
    'completed_today',count(*) filter (where status = 'completed' and completed_at >= v_today),
    'late',           count(*) filter (where deadline < now() and status in ('waiting','processing','on_hold','quality_check'))
  ) into res
  from public.orders where not is_draft and deleted_at is null;

  res := res || jsonb_build_object(
    'next_queue', coalesce((
      select jsonb_agg(x order by (x ->> 'position')::int) from (
        select jsonb_build_object('id', id, 'order_code', order_code, 'customer_name', customer_name,
               'job_name', job_name, 'priority', priority, 'deadline', deadline,
               'received_at', received_at, 'position', queue_position) as x
        from public.v_queue order by queue_position limit 5) s), '[]'::jsonb),
    'due_soon', coalesce((
      select jsonb_agg(x order by (x ->> 'deadline')) from (
        select jsonb_build_object('id', id, 'order_code', order_code, 'customer_name', customer_name,
               'job_name', job_name, 'status', status, 'deadline', deadline) as x
        from public.orders
        where not is_draft and deleted_at is null and deadline is not null
          and status in ('waiting','processing','on_hold','quality_check')
          and deadline < now() + interval '3 days'
        order by deadline limit 6) s), '[]'::jsonb),
    'recent_activity', coalesce((
      select jsonb_agg(x order by (x ->> 'at') desc) from (
        select jsonb_build_object('order_id', l.order_id, 'order_code', o.order_code,
               'customer_name', o.customer_name, 'from_status', l.from_status,
               'to_status', l.to_status, 'at', l.created_at) as x
        from public.order_status_logs l join public.orders o on o.id = l.order_id
        order by l.created_at desc, l.id desc limit 8) s), '[]'::jsonb),
    'chart', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d::date,
        'incoming', (select count(*) from public.orders o
                      where not o.is_draft and o.deleted_at is null and (o.received_at at time zone v_tz)::date = d::date),
        'completed', (select count(*) from public.orders o
                      where o.deleted_at is null and o.completed_at is not null and (o.completed_at at time zone v_tz)::date = d::date)
      ) order by d)
      from generate_series(((now() at time zone v_tz)::date - 13)::timestamp,
                           (now() at time zone v_tz)::date::timestamp, interval '1 day') d), '[]'::jsonb)
  );
  return res;
end $$;

create function public.report_summary(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'incoming',  count(*) filter (where received_at >= p_from and received_at < p_to),
    'completed', count(*) filter (where status = 'completed' and completed_at >= p_from and completed_at < p_to),
    'cancelled', count(*) filter (where status = 'cancelled' and cancelled_at >= p_from and cancelled_at < p_to),
    'late',      count(*) filter (where status <> 'cancelled' and deadline >= p_from and deadline < p_to
                                   and ((completed_at is null and deadline < now()) or completed_at > deadline)),
    'avg_production_seconds',
      (select round(avg(extract(epoch from (completed_at - coalesce(started_at, received_at)))))
         from public.orders x where x.status = 'completed' and x.deleted_at is null
          and x.completed_at >= p_from and x.completed_at < p_to),
    'total_transaction', coalesce(sum(total) filter (where status <> 'cancelled' and received_at >= p_from and received_at < p_to), 0),
    'total_paid',        coalesce(sum(down_payment) filter (where status <> 'cancelled' and received_at >= p_from and received_at < p_to), 0),
    'total_balance',     coalesce(sum(balance) filter (where status <> 'cancelled' and received_at >= p_from and received_at < p_to), 0)
  ) into res
  from public.orders where not is_draft and deleted_at is null;

  res := res || jsonb_build_object('on_hold', (
    select count(distinct l.order_id) from public.order_status_logs l
    join public.orders o on o.id = l.order_id and o.deleted_at is null and not o.is_draft
    where l.to_status = 'on_hold' and l.created_at >= p_from and l.created_at < p_to));
  return res;
end $$;

-- =========================================================
-- Fungsi khusus Edge Function (service_role saja)
-- =========================================================
create function public.check_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_bucket timestamptz; v_hits int;
begin
  v_bucket := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits (key, window_start, hits) values (p_key, v_bucket, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_max;
end $$;

create function public.public_track_lookup(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders; res jsonb;
begin
  select ord.* into o
  from public.tracking_tokens t join public.orders ord on ord.id = t.order_id
  where t.token = upper(btrim(p_token)) and t.is_active
    and (t.expires_at is null or t.expires_at > now())
    and not ord.is_draft and ord.deleted_at is null;
  if not found then return null; end if;

  -- HANYA field publik. Tanpa telepon, harga, DP, catatan, alasan, lampiran, nama pelanggan.
  select jsonb_build_object(
    'order_code', o.order_code,
    'job_name', o.job_name,
    'received_at', o.received_at,
    'status', o.status,
    'estimated_completion', o.estimated_completion,
    'completed_at', o.completed_at,
    'cancelled_at', o.cancelled_at,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('status', l.to_status, 'at', l.created_at) order by l.created_at, l.id)
      from public.order_status_logs l where l.order_id = o.id), '[]'::jsonb),
    'shop', jsonb_build_object(
      'name', public._setting('business', 'name', 'KRISNA DIGITAL'),
      'whatsapp', public._setting('business', 'whatsapp', ''))
  ) into res;
  return res;
end $$;
