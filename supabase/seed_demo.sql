-- OPSIONAL — data contoh Laporan PKL untuk uji coba (BUKAN data siswa nyata).
-- Jalankan di SQL Editor Supabase (sebagai postgres). Semua nama berawalan "DEMO".
-- Hapus kembali dengan: delete from public.orders where customer_name like 'DEMO %';

do $$
declare
  v_id uuid; i int;
  names  text[] := array['DEMO Siswa Satu','DEMO Siswa Dua','DEMO Siswa Tiga','DEMO Siswa Empat','DEMO Siswa Lima'];
  places text[] := array['DEMO Hotel Tentrem','DEMO Hotel Santika','DEMO Hotel Grand','DEMO Hotel Prima','DEMO Hotel Malioboro'];
begin
  perform set_config('app.internal', '1', true);
  for i in 1..5 loop
    insert into public.orders (
      order_code, customer_name, job_name, class_no, competency, nis_nisn,
      pkl_place, pkl_period, mentor_teacher, principal, hrd_name,
      training_activity, morning_shift_tasks, evening_shift_tasks,
      price, down_payment, received_at, deadline
    ) values (
      public._next_order_code(now()), names[i], places[i], 'XII PH ' || i, 'Perhotelan',
      'DEMO' || lpad(i::text, 6, '0'), places[i], '1 Juli - 30 September 2026',
      'DEMO Guru Pembimbing', 'DEMO Kepala Sekolah', 'DEMO HRD',
      'Senin-Sabtu 07.00-15.00 (demo)', 'Menyiapkan breakfast (demo)', 'Menyiapkan dinner (demo)',
      50000 * i, 10000 * i, now() - ((6 - i) || ' hours')::interval, now() + (i || ' days')::interval
    ) returning id into v_id;
    insert into public.tracking_tokens (order_id, token) values (v_id, public._new_tracking_token());
    insert into public.order_status_logs (order_id, from_status, to_status, reason, created_at)
    values (v_id, null, 'waiting', 'Pendaftaran diterima (demo)', now() - ((6 - i) || ' hours')::interval);
  end loop;
end $$;
