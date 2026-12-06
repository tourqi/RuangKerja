-- Kas & Bank: akun uang (Kas, BCA, Mandiri, ...) dengan saldo awal, dan pindah dana antar akun.
-- Setiap pembayaran masuk, biaya project, dan biaya umum bisa dicatat dari/ke akun mana.
-- Transaksi lama (account_id kosong) tetap sah; bisa dimasukkan ke akun lewat halaman Kas & Bank.

-- 1. Akun -------------------------------------------------------------------
create table if not exists cash_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null default 'bank' check (type in ('cash', 'bank')),
  -- Saldo pada awal hari opening_date. Transaksi sebelum tanggal ini dianggap sudah termasuk di saldo awal.
  opening_balance numeric(15, 2) not null default 0,
  opening_date date not null default current_date,
  is_default boolean not null default false,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz default now()
);

-- Hanya satu akun default (dipilih otomatis di form).
create unique index if not exists cash_accounts_single_default
  on cash_accounts (is_default) where is_default;

alter table cash_accounts enable row level security;
drop policy if exists "Authenticated users full access to cash_accounts" on cash_accounts;
create policy "Authenticated users full access to cash_accounts"
  on cash_accounts for all to authenticated using (true) with check (true);

-- 2. Akun di setiap transaksi -----------------------------------------------
-- on delete restrict: akun yang sudah dipakai tidak bisa dihapus (nonaktifkan saja).
alter table payments
  add column if not exists account_id uuid references cash_accounts(id) on delete restrict;
alter table project_expenses
  add column if not exists account_id uuid references cash_accounts(id) on delete restrict;
alter table general_expenses
  add column if not exists account_id uuid references cash_accounts(id) on delete restrict;

create index if not exists idx_payments_account_id on payments(account_id);
create index if not exists idx_project_expenses_account_id on project_expenses(account_id);
create index if not exists idx_general_expenses_account_id on general_expenses(account_id);

-- 3. Pindah dana antar akun -------------------------------------------------
create table if not exists cash_transfers (
  id uuid primary key default gen_random_uuid(),
  from_account_id uuid not null references cash_accounts(id) on delete restrict,
  to_account_id uuid not null references cash_accounts(id) on delete restrict,
  amount numeric(15, 2) not null check (amount > 0),
  tanggal date not null,
  notes text,
  created_at timestamptz default now(),
  check (from_account_id <> to_account_id)
);

create index if not exists idx_cash_transfers_from on cash_transfers(from_account_id);
create index if not exists idx_cash_transfers_to on cash_transfers(to_account_id);

alter table cash_transfers enable row level security;
drop policy if exists "Authenticated users full access to cash_transfers" on cash_transfers;
create policy "Authenticated users full access to cash_transfers"
  on cash_transfers for all to authenticated using (true) with check (true);
