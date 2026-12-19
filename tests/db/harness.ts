import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Harness tes database: memuat migrasi ASLI ke PGlite (PostgreSQL WASM) dengan stub
 * minimal untuk skema bawaan Supabase (auth, storage, role). Tidak ada logika aplikasi di stub.
 */
const STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select on storage.buckets to authenticated;
grant select, insert, update, delete on storage.objects to authenticated, anon;
`

export const ADMIN_ID = '11111111-1111-1111-1111-111111111111'
export const STRANGER_ID = '22222222-2222-2222-2222-222222222222'

export async function createDb(): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(STUB)
  const dir = join(process.cwd(), 'supabase', 'migrations')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  await db.exec(`insert into auth.users (id, email) values
    ('${ADMIN_ID}', 'admin@krisna.test'), ('${STRANGER_ID}', 'stranger@krisna.test');`)
  await db.query(`select public.bootstrap_admin('admin@krisna.test')`)
  return db
}

export type Who = 'admin' | 'stranger' | 'anon' | 'service' | 'superuser'

export async function as(db: PGlite, who: Who): Promise<void> {
  await db.exec('reset role;')
  if (who === 'superuser') {
    await db.exec(`select set_config('request.jwt.claim.sub', '', false);`)
    return
  }
  const sub = who === 'admin' ? ADMIN_ID : who === 'stranger' ? STRANGER_ID : ''
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub])
  const role = who === 'service' ? 'service_role' : who === 'anon' ? 'anon' : 'authenticated'
  await db.exec(`set role ${role};`)
}

export async function newOrder(db: PGlite, name: string, extra: Record<string, unknown> = {}) {
  const r = await db.query<{ id: string; order_code: string }>(
    `select id, order_code from public.create_order($1::jsonb)`,
    [JSON.stringify({ customer_name: name, job_name: `Job ${name}`, price: 100000, ...extra })],
  )
  return r.rows[0]
}

export async function queueNames(db: PGlite): Promise<string[]> {
  const r = await db.query<{ customer_name: string }>(
    `select customer_name from public.v_queue order by queue_position`,
  )
  return r.rows.map((x) => x.customer_name)
}

export async function expectFail(p: Promise<unknown>, match?: RegExp): Promise<string> {
  try {
    await p
  } catch (e) {
    const msg = (e as Error).message
    if (match && !match.test(msg)) throw new Error(`Error tidak sesuai: ${msg}`)
    return msg
  }
  throw new Error('Seharusnya gagal tetapi berhasil')
}
