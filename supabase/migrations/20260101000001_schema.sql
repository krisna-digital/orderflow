-- KRISNA ORDER FLOW — skema inti
-- Jalankan berurutan: 0001 schema -> 0002 functions -> 0003 rls_storage -> 0004 seed

-- =========================================================
-- ENUM
-- =========================================================
create type public.order_status as enum
  ('waiting', 'processing', 'on_hold', 'quality_check', 'ready', 'completed', 'cancelled');
create type public.order_priority as enum ('normal', 'urgent', 'very_urgent');
create type public.payment_status as enum ('unpaid', 'partial', 'paid');

-- =========================================================
-- ADMIN TUNGGAL
-- =========================================================
create table public.admin_profile (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Hanya boleh ada SATU baris (satu administrator)
create unique index admin_profile_single on public.admin_profile ((true));

-- =========================================================
-- KATEGORI & PENGATURAN
-- =========================================================
create table public.order_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order int  not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index order_categories_name_uq on public.order_categories (lower(btrim(name)));

create table public.app_settings (
  key        text primary key check (char_length(key) between 1 and 60),
  value      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =========================================================
-- PESANAN
-- =========================================================
create table public.orders (
  id            uuid primary key default gen_random_uuid(),
  seq           bigint generated always as identity,       -- tie-breaker FIFO (monoton)
  order_code    text not null unique,                       -- KD-YYMMDD-NNN, tidak berubah
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 120),
  customer_phone text check (customer_phone is null or customer_phone ~ '^[0-9+][0-9 +()-]{5,19}$'),
  category_id   uuid references public.order_categories (id) on delete restrict,
  job_name      text not null check (char_length(btrim(job_name)) between 1 and 160),
  specification text,
  size          text,
  material      text,
  quantity      integer not null default 1 check (quantity > 0 and quantity <= 1000000),
  color         text,
  notes         text,          -- catatan pekerjaan
  admin_notes   text,          -- catatan internal admin

  received_at   timestamptz not null default now(),         -- dasar FIFO, tidak boleh diubah
  deadline      timestamptz,
  estimated_completion timestamptz,

  status        public.order_status   not null default 'waiting',
  priority      public.order_priority not null default 'normal',

  hold_reason   text,
  held_at       timestamptz,
  started_at    timestamptz,
  completed_at  timestamptz,
  cancelled_at  timestamptz,
  cancel_reason text,

  price         numeric(14,2) not null default 0 check (price >= 0),
  discount      numeric(14,2) not null default 0 check (discount >= 0),
  down_payment  numeric(14,2) not null default 0 check (down_payment >= 0),
  total         numeric(14,2) generated always as (price - discount) stored,
  balance       numeric(14,2) generated always as (price - discount - down_payment) stored,
  payment_status public.payment_status not null default 'unpaid',

  is_draft      boolean not null default false,
  deleted_at    timestamptz,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint orders_discount_le_price check (discount <= price),
  constraint orders_dp_le_total check (down_payment <= price - discount)
);

create index orders_status_idx        on public.orders (status) where deleted_at is null;
create index orders_category_idx      on public.orders (category_id);
create index orders_received_at_idx   on public.orders (received_at);
create index orders_deadline_idx      on public.orders (deadline) where deadline is not null;
create index orders_customer_idx      on public.orders (lower(customer_name));
create index orders_completed_at_idx  on public.orders (completed_at) where completed_at is not null;
-- indeks antrean FIFO
create index orders_queue_idx on public.orders (received_at, seq)
  where status = 'waiting' and not is_draft and deleted_at is null;

-- =========================================================
-- LOG, LAMPIRAN, TOKEN, AUDIT
-- =========================================================
create table public.order_status_logs (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status   public.order_status not null,
  reason      text,
  note        text,
  changed_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index order_status_logs_order_idx on public.order_status_logs (order_id, created_at);

create table public.order_priority_logs (
  id                      bigint generated always as identity primary key,
  order_id                uuid not null references public.orders (id) on delete cascade,
  kind                    text not null default 'priority_change' check (kind in ('priority_change', 'queue_skip')),
  previous_priority       public.order_priority not null,
  new_priority            public.order_priority not null,
  reason                  text not null check (char_length(btrim(reason)) >= 3),
  original_queue_position int,
  new_queue_position      int,
  original_received_at    timestamptz not null,
  changed_by              uuid default auth.uid(),
  created_at              timestamptz not null default now()
);
create index order_priority_logs_order_idx on public.order_priority_logs (order_id, created_at);

create table public.order_attachments (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null,
  mime_type    text,
  size_bytes   bigint check (size_bytes is null or size_bytes >= 0),
  uploaded_by  uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  deleted_at   timestamptz
);
create index order_attachments_order_idx on public.order_attachments (order_id) where deleted_at is null;

create table public.tracking_tokens (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  token      text not null unique check (token ~ '^[0-9A-F]{4}(-[0-9A-F]{4}){3}$'),
  is_active  boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index tracking_tokens_order_idx on public.tracking_tokens (order_id);

create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor      uuid,
  action     text not null,
  table_name text not null,
  row_id     text,
  changes    jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_table_idx on public.audit_logs (table_name, created_at desc);

-- Tabel pendukung internal (tanpa policy => tidak dapat diakses klien sama sekali)
create table public.order_counters (
  day        date primary key,
  last_value integer not null
);
create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (key, window_start)
);
