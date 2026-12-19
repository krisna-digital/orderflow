-- Data awal (tanpa data pelanggan nyata)
insert into public.order_categories (name, sort_order) values
  ('Cetak dokumen', 1), ('Fotokopi', 2), ('Cetak foto', 3), ('Banner/spanduk', 4),
  ('Stiker', 5), ('Stempel', 6), ('ID Card', 7), ('Undangan', 8),
  ('Nametag', 9), ('Papan nama', 10), ('Neonbox', 11), ('Lainnya', 99)
on conflict do nothing;

insert into public.app_settings (key, value) values
  ('business', jsonb_build_object(
      'name', 'KRISNA DIGITAL', 'address', '', 'whatsapp', '', 'logo_path', '')),
  ('general', jsonb_build_object('timezone', 'Asia/Makassar', 'default_eta_days', 2)),
  ('order_number', jsonb_build_object('prefix', 'KD')),
  ('receipt', jsonb_build_object('default_format', '80mm', 'footer', 'Terima kasih telah mempercayakan pesanan Anda kepada KRISNA DIGITAL.'))
on conflict (key) do nothing;
