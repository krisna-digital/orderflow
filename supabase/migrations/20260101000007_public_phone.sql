-- KRISNA ORDER FLOW — simpan Nomor WhatsApp dari formulir publik
-- Field customer_phone sudah ada di tabel orders; RPC publik sebelumnya belum
-- menyalinnya. Nomor dinormalkan Edge Function submit-order agar selalu diawali 0.

create or replace function public.create_public_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_token text;
begin
  perform set_config('app.internal', '1', true);
  -- Nama pesanan otomatis mengikuti Tempat PKL (nama hotel training)
  insert into public.orders (
    order_code, customer_name, customer_phone, job_name,
    class_no, competency, nis_nisn, pkl_place, pkl_period, mentor_teacher,
    head_of_program, principal, vice_principal_curriculum, vice_principal_humas, hrd_name,
    training_activity, morning_shift_tasks, evening_shift_tasks,
    is_draft, received_at
  ) values (
    public._next_order_code(now()),
    nullif(btrim(p ->> 'customer_name'), ''),
    nullif(btrim(p ->> 'customer_phone'), ''),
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

revoke all on function public.create_public_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_public_order(jsonb) to service_role;
