import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, as, newOrder, queueNames, expectFail } from './harness'

let db: PGlite

beforeAll(async () => {
  db = await createDb()
})

beforeEach(async () => {
  await as(db, 'superuser')
  // bersihkan data pesanan; counter ikut direset agar penomoran deterministik
  await db.exec(`truncate public.orders, public.order_counters, public.rate_limits restart identity cascade;`)
  await as(db, 'admin')
})

describe('FIFO', () => {
  it('pesanan baru selalu masuk paling belakang & nomor order berurutan KD-YYMMDD-NNN', async () => {
    const a = await newOrder(db, 'A')
    const b = await newOrder(db, 'B')
    const c = await newOrder(db, 'C')
    expect(await queueNames(db)).toEqual(['A', 'B', 'C'])
    expect(a.order_code).toMatch(/^KD-\d{6}-001$/)
    expect(b.order_code).toMatch(/-002$/)
    expect(c.order_code).toMatch(/-003$/)
    expect(new Set([a.order_code, b.order_code, c.order_code]).size).toBe(3)
  })

  it('timestamp sama memakai tie-breaker seq yang konsisten', async () => {
    await newOrder(db, 'A')
    await newOrder(db, 'B')
    await newOrder(db, 'C')
    await as(db, 'superuser')
    await db.exec(`select set_config('app.internal', '1', false); update public.orders set received_at = '2026-01-01T00:00:00Z'; select set_config('app.internal', '', false);`)
    await as(db, 'admin')
    expect(await queueNames(db)).toEqual(['A', 'B', 'C'])
    expect(await queueNames(db)).toEqual(['A', 'B', 'C'])
  })

  it('deadline tidak mengubah urutan FIFO', async () => {
    await newOrder(db, 'A', { deadline: '2030-01-01T00:00:00Z' })
    await newOrder(db, 'B', { deadline: '2026-01-02T00:00:00Z' })
    expect(await queueNames(db)).toEqual(['A', 'B'])
  })

  it('take_next_order mengambil yang tertua dan tidak pernah ganda (double processing)', async () => {
    await newOrder(db, 'A')
    await newOrder(db, 'B')
    await newOrder(db, 'C')
    const [r1, r2] = await Promise.all([
      db.query<{ id: string; customer_name: string }>(`select * from public.take_next_order()`),
      db.query<{ id: string; customer_name: string }>(`select * from public.take_next_order()`),
    ])
    const names = [r1.rows[0].customer_name, r2.rows[0].customer_name].sort()
    expect(names).toEqual(['A', 'B'])
    expect(await queueNames(db)).toEqual(['C'])
    const r3 = await db.query<{ customer_name: string | null }>(`select * from public.take_next_order()`)
    expect(r3.rows[0].customer_name).toBe('C')
    const r4 = await db.query<{ id: string | null }>(`select * from public.take_next_order()`) // antrean kosong
    expect(r4.rows[0].id).toBeNull()
  })

  it('penundaan butuh alasan, keluar antrean, dan saat dilanjutkan kembali sesuai received_at asli', async () => {
    const a = await newOrder(db, 'A')
    await newOrder(db, 'B')
    await newOrder(db, 'C')
    await expectFail(db.query(`select public.change_status($1, 'on_hold')`, [a.id]), /Alasan penundaan wajib/)
    await db.query(`select public.change_status($1, 'on_hold', 'Menunggu file revisi')`, [a.id])
    expect(await queueNames(db)).toEqual(['B', 'C'])
    await db.query(`select public.change_status($1, 'waiting', 'Dilanjutkan')`, [a.id])
    expect(await queueNames(db)).toEqual(['A', 'B', 'C']) // A kembali di posisi asli
    const logs = await db.query<{ to_status: string }>(
      `select to_status from public.order_status_logs where order_id = $1 order by id`, [a.id])
    expect(logs.rows.map((x) => x.to_status)).toEqual(['waiting', 'on_hold', 'waiting']) // riwayat tidak dihapus
  })

  it('prioritas wajib alasan, tercatat, dan tidak mengubah received_at', async () => {
    await newOrder(db, 'A')
    const b = await newOrder(db, 'B')
    const before = await db.query<{ received_at: Date }>(`select received_at from public.orders where id = $1`, [b.id])
    await expectFail(db.query(`select public.set_priority($1, 'urgent', '')`, [b.id]), /Alasan/)
    await expectFail(db.query(`select public.set_priority($1, 'urgent', null)`, [b.id]), /Alasan/)
    await db.query(`select public.set_priority($1, 'urgent', 'Pelanggan VIP, acara besok')`, [b.id])
    expect(await queueNames(db)).toEqual(['B', 'A'])
    const after = await db.query<{ received_at: Date }>(`select received_at from public.orders where id = $1`, [b.id])
    expect(after.rows[0].received_at).toEqual(before.rows[0].received_at)
    const log = await db.query<Record<string, unknown>>(`select * from public.order_priority_logs where order_id = $1`, [b.id])
    expect(log.rows).toHaveLength(1)
    expect(log.rows[0]).toMatchObject({
      kind: 'priority_change', previous_priority: 'normal', new_priority: 'urgent',
      original_queue_position: 2, new_queue_position: 1,
    })
    expect(log.rows[0].original_received_at).toEqual(before.rows[0].received_at)
  })

  it('mendahului antrean tanpa alasan ditolak; dengan alasan tercatat sebagai queue_skip', async () => {
    await newOrder(db, 'A')
    const b = await newOrder(db, 'B')
    await expectFail(db.query(`select public.change_status($1, 'processing')`, [b.id]), /bukan antrean teratas/)
    await db.query(`select public.change_status($1, 'processing', 'A menunggu bahan')`, [b.id])
    const log = await db.query<{ kind: string; original_queue_position: number }>(
      `select kind, original_queue_position from public.order_priority_logs where order_id = $1`, [b.id])
    expect(log.rows[0]).toMatchObject({ kind: 'queue_skip', original_queue_position: 2 })
  })

  it('alur penuh sampai selesai: keluar dari antrean aktif; transisi tidak valid ditolak', async () => {
    const a = await newOrder(db, 'A')
    await expectFail(db.query(`select public.change_status($1, 'completed')`, [a.id]), /tidak valid/)
    await db.query(`select public.change_status($1, 'processing')`, [a.id])
    expect(await queueNames(db)).toEqual([])
    await db.query(`select public.change_status($1, 'quality_check')`, [a.id])
    await db.query(`select public.change_status($1, 'ready')`, [a.id])
    const done = await db.query<{ status: string; completed_at: Date | null }>(
      `select * from public.change_status($1, 'completed')`, [a.id])
    expect(done.rows[0].status).toBe('completed')
    expect(done.rows[0].completed_at).not.toBeNull()
    await expectFail(db.query(`select public.change_status($1, 'processing')`, [a.id]), /tidak valid/)
  })

  it('pembatalan wajib alasan dan tersimpan; pesanan dibatalkan tidak ada di antrean', async () => {
    const a = await newOrder(db, 'A')
    await expectFail(db.query(`select public.change_status($1, 'cancelled')`, [a.id]), /Alasan pembatalan/)
    await db.query(`select public.change_status($1, 'cancelled', 'Dibatalkan pelanggan')`, [a.id])
    expect(await queueNames(db)).toEqual([])
    const r = await db.query<{ cancel_reason: string }>(`select cancel_reason from public.orders where id = $1`, [a.id])
    expect(r.rows[0].cancel_reason).toBe('Dibatalkan pelanggan')
  })

  it('draft tidak masuk antrean sampai dipublikasikan, lalu selalu masuk paling belakang', async () => {
    await newOrder(db, 'A')
    const d = await db.query<{ id: string; seq: number }>(
      `select id, seq::int seq from public.create_order('{"customer_name":"Draft","job_name":"J"}'::jsonb, true)`)
    expect(await queueNames(db)).toEqual(['A'])
    const b = await newOrder(db, 'B')
    await db.query(`select public.publish_draft($1)`, [d.rows[0].id])
    expect(await queueNames(db)).toEqual(['A', 'B', 'Draft'])
    // seq draft diperbarui agar tetap di belakang meski timestamp sama dengan data lain
    const after = await db.query<{ seq: number }>(`select seq::int seq from public.orders where id = $1`, [d.rows[0].id])
    const bSeq = await db.query<{ seq: number }>(`select seq::int seq from public.orders where id = $1`, [b.id])
    expect(after.rows[0].seq).toBeGreaterThan(bSeq.rows[0].seq)
  })
})

describe('Pembayaran & integritas data', () => {
  it('sisa pembayaran otomatis dan status pembayaran dihitung trigger', async () => {
    const o = await newOrder(db, 'P', { price: 200000, discount: 20000, down_payment: 50000 })
    const r = await db.query<{ total: string; balance: string; payment_status: string }>(
      `select total, balance, payment_status from public.orders where id = $1`, [o.id])
    expect(r.rows[0]).toMatchObject({ total: '180000.00', balance: '130000.00', payment_status: 'partial' })
    await db.query(`update public.orders set down_payment = 180000 where id = $1`, [o.id])
    const r2 = await db.query<{ payment_status: string; balance: string }>(
      `select payment_status, balance from public.orders where id = $1`, [o.id])
    expect(r2.rows[0]).toMatchObject({ payment_status: 'paid', balance: '0.00' })
  })

  it('DP tidak boleh melebihi total dan diskon tidak boleh melebihi harga', async () => {
    await expectFail(newOrder(db, 'X', { price: 1000, down_payment: 2000 }))
    await expectFail(newOrder(db, 'X', { price: 1000, discount: 2000 }))
  })

  it('kolom antrean/status tidak dapat diubah langsung oleh klien', async () => {
    const o = await newOrder(db, 'A')
    await expectFail(db.query(`update public.orders set status = 'completed' where id = $1`, [o.id]), /tidak boleh diubah langsung/)
    await expectFail(db.query(`update public.orders set received_at = now() - interval '9 days' where id = $1`, [o.id]), /tidak boleh diubah langsung/)
    await expectFail(db.query(`update public.orders set order_code = 'KD-HACK' where id = $1`, [o.id]), /tidak boleh diubah langsung/)
    await db.query(`update public.orders set class_no = 'XII PH 1', job_name = 'Baru' where id = $1`, [o.id]) // kolom biasa boleh
  })

  it('soft delete hanya untuk draft/selesai/batal dan tercatat di audit log', async () => {
    const a = await newOrder(db, 'A')
    await expectFail(db.query(`select public.soft_delete_order($1)`, [a.id]), /Batalkan pesanan/)
    await db.query(`select public.change_status($1, 'cancelled', 'salah input')`, [a.id])
    await db.query(`select public.soft_delete_order($1)`, [a.id])
    const r = await db.query<{ deleted_at: Date | null }>(`select deleted_at from public.orders where id = $1`, [a.id])
    expect(r.rows[0].deleted_at).not.toBeNull()
    const au = await db.query<{ n: number }>(`select count(*)::int n from public.audit_logs where table_name = 'orders' and row_id = $1`, [a.id])
    expect(au.rows[0].n).toBeGreaterThan(1)
  })
})

describe('Keamanan akses (RLS & grant)', () => {
  it('anon tidak dapat membaca tabel atau memanggil fungsi apa pun', async () => {
    await newOrder(db, 'A')
    await as(db, 'anon')
    await expectFail(db.query(`select * from public.orders`), /permission denied/)
    await expectFail(db.query(`select * from public.tracking_tokens`), /permission denied/)
    await expectFail(db.query(`select * from public.v_queue`), /permission denied/)
    await expectFail(db.query(`select public.create_order('{"customer_name":"x","job_name":"y"}'::jsonb)`), /permission denied/)
    await expectFail(db.query(`select public.public_track_lookup('AAAA-AAAA-AAAA-AAAA')`), /permission denied/)
    await expectFail(db.query(`select public.check_rate_limit('k', 5, 60)`), /permission denied/)
  })

  it('user terautentikasi yang bukan admin tidak melihat data dan tidak dapat membuat pesanan', async () => {
    await newOrder(db, 'A')
    await as(db, 'stranger')
    const r = await db.query(`select * from public.orders`)
    expect(r.rows).toHaveLength(0)
    await expectFail(db.query(`select public.create_order('{"customer_name":"x","job_name":"y"}'::jsonb)`), /Akses ditolak/)
    await expectFail(db.query(`select public.change_status(gen_random_uuid(), 'processing')`), /Akses ditolak/)
    await expectFail(db.query(`select public.dashboard_stats()`), /Akses ditolak/)
    await expectFail(db.query(`select public.check_rate_limit('k', 5, 60)`), /permission denied/)
    await expectFail(db.query(`select public.public_track_lookup('AAAA-AAAA-AAAA-AAAA')`), /permission denied/)
  })

  it('hanya ada satu administrator', async () => {
    await as(db, 'superuser')
    await expectFail(db.query(`select public.bootstrap_admin('stranger@krisna.test')`), /sudah terdaftar/)
    await expectFail(db.query(`insert into public.admin_profile (user_id) values ('22222222-2222-2222-2222-222222222222')`))
  })

  it('klien tidak dapat INSERT/DELETE langsung pada orders', async () => {
    const o = await newOrder(db, 'A')
    await expectFail(db.query(`insert into public.orders (order_code, customer_name, job_name) values ('KD-X','x','y')`), /permission denied/)
    await expectFail(db.query(`delete from public.orders where id = $1`, [o.id]), /permission denied/)
  })

  it('tabel counter dan rate_limits tertutup untuk klien', async () => {
    await expectFail(db.query(`select * from public.order_counters`), /permission denied/)
    await expectFail(db.query(`select * from public.rate_limits`), /permission denied/)
  })
})

describe('Public tracking (fungsi untuk Edge Function)', () => {
  it('kode valid hanya mengembalikan field publik; kode salah mengembalikan null', async () => {
    const o = await newOrder(db, 'Budi Santoso', {
      job_name: 'Laporan PKL', pkl_place: 'Hotel Rahasia', class_no: 'XII PH 1',
      customer_phone: '081234567890', price: 500000, down_payment: 100000,
      specification: 'catatan internal', notes: 'catatan pekerjaan', admin_notes: 'admin only',
    })
    await db.query(`select public.change_status($1, 'on_hold', 'ALASAN-INTERNAL-RAHASIA')`, [o.id])
    const t = await db.query<{ token: string }>(`select token from public.tracking_tokens where order_id = $1`, [o.id])
    const token = t.rows[0].token
    expect(token).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/)

    await as(db, 'service')
    const ok = await db.query<{ r: Record<string, unknown> }>(`select public.public_track_lookup($1) r`, [token.toLowerCase()])
    const payload = ok.rows[0].r
    expect(payload.order_code).toBe(o.order_code)
    expect(payload.status).toBe('on_hold')
    const json = JSON.stringify(payload)
    for (const secret of ['081234567890', '500000', '100000', 'catatan internal', 'catatan pekerjaan', 'admin only', 'ALASAN-INTERNAL-RAHASIA', 'Budi Santoso', 'Hotel Rahasia', 'XII PH 1', 'customer_phone', 'price', 'down_payment', 'storage_path', 'pkl_place', 'class_no']) {
      expect(json).not.toContain(secret)
    }
    expect(Object.keys(payload).sort()).toEqual(
      ['cancelled_at', 'completed_at', 'estimated_completion', 'history', 'job_name', 'order_code', 'received_at', 'shop', 'status'])

    const bad = await db.query<{ r: unknown }>(`select public.public_track_lookup('0000-0000-0000-0000') r`)
    expect(bad.rows[0].r).toBeNull()
  })

  it('token yang dinonaktifkan (regenerate) tidak berlaku lagi dan draft tidak dapat dilacak', async () => {
    const o = await newOrder(db, 'A')
    const t1 = await db.query<{ token: string }>(`select token from public.tracking_tokens where order_id = $1`, [o.id])
    const n = await db.query<{ t: string }>(`select public.regenerate_tracking_token($1) t`, [o.id])
    const d = await db.query<{ id: string }>(`select id from public.create_order('{"customer_name":"D","job_name":"J"}'::jsonb, true)`)
    const dt = await db.query<{ token: string }>(`select token from public.tracking_tokens where order_id = $1`, [d.rows[0].id])
    await as(db, 'service')
    expect((await db.query<{ r: unknown }>(`select public.public_track_lookup($1) r`, [t1.rows[0].token])).rows[0].r).toBeNull()
    expect((await db.query<{ r: unknown }>(`select public.public_track_lookup($1) r`, [n.rows[0].t])).rows[0].r).not.toBeNull()
    expect((await db.query<{ r: unknown }>(`select public.public_track_lookup($1) r`, [dt.rows[0].token])).rows[0].r).toBeNull()
  })

  it('rate limiting memblokir setelah batas terlampaui dan terpisah per kunci', async () => {
    await as(db, 'service')
    const hit = async (k: string) => (await db.query<{ ok: boolean }>(`select public.check_rate_limit($1, 3, 60) ok`, [k])).rows[0].ok
    expect([await hit('ip1'), await hit('ip1'), await hit('ip1'), await hit('ip1')]).toEqual([true, true, true, false])
    expect(await hit('ip2')).toBe(true)
  })
})

describe('Formulir PKL publik (RPC khusus service_role)', () => {
  it('semua kolom opsional: kiriman kosong tetap membuat antrean dengan data null', async () => {
    await as(db, 'service')
    const r = await db.query<{ r: { id: string; order_code: string; tracking_token: string } }>(
      `select public.create_public_order('{}'::jsonb) r`)
    const out = r.rows[0].r
    expect(out.order_code).toMatch(/^KD-\d{6}-001$/)
    expect(out.tracking_token).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/)
    expect(out.id).toBeTruthy()

    await as(db, 'admin')
    const o = await db.query<Record<string, unknown>>(`select * from public.orders where id = $1`, [out.id])
    expect(o.rows[0]).toMatchObject({
      customer_name: null, job_name: null, pkl_place: null, class_no: null, nis_nisn: null,
      status: 'waiting', is_draft: false, payment_status: 'unpaid',
    })
    const log = await db.query<{ n: number }>(`select count(*)::int n from public.order_status_logs where order_id = $1`, [out.id])
    expect(log.rows[0].n).toBe(1)
    const v = await db.query<{ queue_position: number }>(`select queue_position from public.v_queue where id = $1`, [out.id])
    expect(v.rows[0].queue_position).toBe(1)
  })

  it('job_name otomatis mengikuti Tempat PKL dan semua field PKL tersimpan', async () => {
    await as(db, 'service')
    const r = await db.query<{ r: { id: string } }>(
      `select public.create_public_order($1::jsonb) r`,
      [JSON.stringify({
        customer_name: ' Siti ', customer_phone: '081234567890', pkl_place: ' Hotel Tentrem ', class_no: 'XII PH 1', competency: 'Perhotelan',
        nis_nisn: '123', pkl_period: 'Juli–September', mentor_teacher: 'Bu Rina', head_of_program: 'Pak Andi',
        principal: 'Bu Sari', vice_principal_curriculum: 'Pak Budi', vice_principal_humas: 'Bu Dewi',
        hrd_name: 'Pak Joko', training_activity: 'Shift', morning_shift_tasks: 'Breakfast',
        evening_shift_tasks: 'Dinner', job_name: 'Diabaikan',
      })],
    )
    await as(db, 'admin')
    const o = await db.query<Record<string, unknown>>(`select * from public.orders where id = $1`, [r.rows[0].r.id])
    expect(o.rows[0]).toMatchObject({
      customer_name: 'Siti', customer_phone: '081234567890', job_name: 'Hotel Tentrem', pkl_place: 'Hotel Tentrem', class_no: 'XII PH 1',
      competency: 'Perhotelan', nis_nisn: '123', pkl_period: 'Juli–September', mentor_teacher: 'Bu Rina',
      head_of_program: 'Pak Andi', principal: 'Bu Sari', vice_principal_curriculum: 'Pak Budi',
      vice_principal_humas: 'Bu Dewi', hrd_name: 'Pak Joko', training_activity: 'Shift',
      morning_shift_tasks: 'Breakfast', evening_shift_tasks: 'Dinner',
      price: '0.00', discount: '0.00', down_payment: '0.00',
    })
  })

  it('hanya service_role yang dapat memanggil RPC publik; anon & user biasa ditolak', async () => {
    await as(db, 'anon')
    await expectFail(db.query(`select public.create_public_order('{}'::jsonb)`), /permission denied/)
    await expectFail(db.query(`select public.discard_public_order(gen_random_uuid())`), /permission denied/)
    await as(db, 'stranger')
    await expectFail(db.query(`select public.create_public_order('{}'::jsonb)`), /permission denied/)
    await expectFail(db.query(`select public.discard_public_order(gen_random_uuid())`), /permission denied/)
  })

  it('discard_public_order membatalkan antrean yang gagal diunggah tanpa menyisakan token/log', async () => {
    await as(db, 'service')
    const r = await db.query<{ r: { id: string } }>(
      `select public.create_public_order('{"pkl_place":"Hotel X"}'::jsonb) r`)
    const id = r.rows[0].r.id
    await db.query(`select public.discard_public_order($1)`, [id])
    await as(db, 'admin')
    expect((await db.query(`select id from public.orders where id = $1`, [id])).rows).toHaveLength(0)
    expect((await db.query(`select id from public.tracking_tokens where order_id = $1`, [id])).rows).toHaveLength(0)
    expect((await db.query(`select id from public.order_status_logs where order_id = $1`, [id])).rows).toHaveLength(0)
  })

  it('create_order admin menerima semua kolom kosong; kolom & kategori lama sudah dihapus', async () => {
    const r = await db.query<{ id: string }>(`select id from public.create_order('{}'::jsonb)`)
    expect(r.rows[0].id).toBeTruthy()
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'orders'`)
    const names = cols.rows.map((x) => x.column_name)
    for (const old of ['category_id', 'specification', 'size', 'material', 'quantity', 'color', 'notes', 'admin_notes']) {
      expect(names).not.toContain(old)
    }
    for (const added of [
      'class_no', 'competency', 'nis_nisn', 'pkl_place', 'pkl_period', 'mentor_teacher',
      'head_of_program', 'principal', 'vice_principal_curriculum', 'vice_principal_humas',
      'hrd_name', 'training_activity', 'morning_shift_tasks', 'evening_shift_tasks',
    ]) {
      expect(names).toContain(added)
    }
    const tbl = await db.query<{ n: number }>(
      `select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = 'order_categories'`)
    expect(tbl.rows[0].n).toBe(0)
  })
})

describe('Dashboard & laporan', () => {
  it('dashboard_stats mengambil angka nyata dari database', async () => {
    const a = await newOrder(db, 'A', { deadline: '2020-01-01T00:00:00Z' })
    await newOrder(db, 'B')
    const c = await newOrder(db, 'C')
    await db.query(`select public.change_status($1, 'processing')`, [a.id])
    await db.query(`select public.change_status($1, 'on_hold', 'tes')`, [c.id])
    const r = await db.query<{ s: Record<string, unknown> }>(`select public.dashboard_stats() s`)
    expect(r.rows[0].s).toMatchObject({ active: 3, waiting: 1, processing: 1, on_hold: 1, late: 1, completed_today: 0 })
    expect((r.rows[0].s.next_queue as unknown[]).length).toBe(1)
    expect((r.rows[0].s.chart as unknown[]).length).toBe(14)
  })

  it('report_summary menghitung masuk, selesai, dan total transaksi', async () => {
    const a = await newOrder(db, 'A', { price: 100000, down_payment: 40000 })
    await newOrder(db, 'B', { price: 50000 })
    for (const s of ['processing', 'quality_check', 'ready', 'completed']) {
      await db.query(`select public.change_status($1, $2::public.order_status)`, [a.id, s])
    }
    const r = await db.query<{ s: Record<string, number> }>(
      `select public.report_summary(now() - interval '1 day', now() + interval '1 day') s`)
    expect(r.rows[0].s).toMatchObject({
      incoming: 2, completed: 1, cancelled: 0, total_transaction: 150000, total_paid: 40000, total_balance: 110000,
    })
  })
})
