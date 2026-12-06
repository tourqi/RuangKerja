-- Invoice tidak dihapus, tapi dibatalkan (pola Odoo).
--   * Status baru 'cancelled' + alasan dan waktu pembatalan.
--   * Hapus hanya boleh untuk invoice Draft yang belum punya pembayaran.
--   * Invoice yang sudah punya pembayaran tidak bisa dibatalkan (hapus pembayarannya dulu).
--   * Invoice yang sudah dibatalkan terkunci: tidak bisa diubah dan tidak bisa menerima pembayaran.
-- Aturan yang sama juga dicek di aplikasi; di sini sebagai pengaman terakhir.

-- 1. Status & kolom pembatalan ----------------------------------------------
alter table invoices drop constraint if exists invoices_status_check;
alter table invoices
  add constraint invoices_status_check
  check (status in ('draft', 'sent', 'partial', 'paid', 'overdue', 'cancelled'));

alter table invoices add column if not exists cancelled_at timestamptz;
alter table invoices add column if not exists cancel_reason text;

-- 2. RLS: pisahkan per perintah supaya DELETE bisa dibatasi -----------------
drop policy if exists "Authenticated users full access to invoices" on invoices;

drop policy if exists "Authenticated users can read invoices" on invoices;
create policy "Authenticated users can read invoices"
  on invoices for select to authenticated using (true);

drop policy if exists "Authenticated users can create invoices" on invoices;
create policy "Authenticated users can create invoices"
  on invoices for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update invoices" on invoices;
create policy "Authenticated users can update invoices"
  on invoices for update to authenticated using (true) with check (true);

drop policy if exists "Only draft invoices without payments can be deleted" on invoices;
create policy "Only draft invoices without payments can be deleted"
  on invoices for delete to authenticated
  using (
    status = 'draft'
    and not exists (select 1 from payments p where p.invoice_id = invoices.id)
  );

-- 3. Kunci invoice yang dibatalkan ------------------------------------------
create or replace function guard_invoice_cancellation()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'cancelled' then
    raise exception 'Invoice % sudah dibatalkan dan tidak bisa diubah', old.invoice_number;
  end if;

  if new.status = 'cancelled' then
    if exists (select 1 from payments p where p.invoice_id = new.id) then
      raise exception 'Invoice % sudah punya pembayaran. Hapus pembayarannya dulu sebelum membatalkan', new.invoice_number;
    end if;
    if coalesce(trim(new.cancel_reason), '') = '' then
      raise exception 'Alasan pembatalan wajib diisi';
    end if;
    new.cancelled_at := coalesce(new.cancelled_at, now());
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_invoice_cancellation on invoices;
create trigger trg_guard_invoice_cancellation
  before update on invoices
  for each row execute function guard_invoice_cancellation();

create or replace function guard_payment_on_cancelled_invoice()
returns trigger
language plpgsql
as $$
begin
  if exists (select 1 from invoices i where i.id = new.invoice_id and i.status = 'cancelled') then
    raise exception 'Invoice sudah dibatalkan, tidak bisa menerima pembayaran';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_payment_on_cancelled_invoice on payments;
create trigger trg_guard_payment_on_cancelled_invoice
  before insert or update on payments
  for each row execute function guard_payment_on_cancelled_invoice();
