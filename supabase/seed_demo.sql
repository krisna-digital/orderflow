-- OPSIONAL — data contoh untuk uji coba (BUKAN data pelanggan nyata).
-- Jalankan di SQL Editor Supabase (sebagai postgres). Semua nama berawalan "DEMO".
-- Hapus kembali dengan: delete from public.orders where customer_name like 'DEMO %';

do $$
declare
  v_cat uuid; v_id uuid; i int;
  names text[] := array['DEMO Toko Sumber Rejeki','DEMO Sekolah Contoh','DEMO Bapak Contoh','DEMO Ibu Contoh','DEMO CV Maju Jaya'];
  jobs  text[] := array['Banner 3x1 m','Cetak ID Card 50 pcs','Undangan 100 pcs','Stempel nama','Stiker label 200 pcs'];
begin
  perform set_config('app.internal', '1', true);
  for i in 1..5 loop
    select id into v_cat from public.order_categories order by random() limit 1;
    insert into public.orders (order_code, customer_name, category_id, job_name, quantity, price, down_payment, received_at, deadline)
    values (public._next_order_code(now()), names[i], v_cat, jobs[i], i * 10, 50000 * i, 10000 * i,
            now() - ((6 - i) || ' hours')::interval, now() + (i || ' days')::interval)
    returning id into v_id;
    insert into public.tracking_tokens (order_id, token) values (v_id, public._new_tracking_token());
    insert into public.order_status_logs (order_id, from_status, to_status, reason, created_at)
    values (v_id, null, 'waiting', 'Pesanan diterima (demo)', now() - ((6 - i) || ' hours')::interval);
  end loop;
end $$;
