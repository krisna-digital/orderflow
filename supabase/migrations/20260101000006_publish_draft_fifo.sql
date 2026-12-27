-- KRISNA ORDER FLOW — draft yang dipublikasikan selalu masuk antrean paling belakang.
-- Sebelumnya publish_draft hanya memperbarui received_at. Bila dua transaksi
-- mendapat timestamp yang sama (resolusi jam), tie-breaker seq lama milik draft
-- dapat membuat draft melompati data yang dibuat setelah draft. Dengan memberi
-- seq baru dari identity, urutan (received_at, seq) tetap menjamin draft di belakang.

create or replace function public.publish_draft(p_order_id uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  perform public._require_admin();
  perform set_config('app.internal', '1', true);
  select * into o from public.orders where id = p_order_id and deleted_at is null for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if not o.is_draft then raise exception 'Pesanan ini bukan draft'; end if;
  -- masuk antrean paling belakang sejak saat dipublikasikan (waktu + seq baru)
  update public.orders set is_draft = false, received_at = now(), seq = default
    where id = o.id returning * into o;
  insert into public.order_status_logs (order_id, from_status, to_status, reason)
  values (o.id, null, 'waiting', 'Pesanan diterima');
  return o;
end $$;
