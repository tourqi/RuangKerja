import { supabase } from './supabase';
import type { CashAccount, CashTransfer } from '@/types/db';
import { validateTransfer } from '@/utils/cashAccountCalculations';

export async function getCashAccounts(): Promise<CashAccount[]> {
  const { data, error } = await supabase
    .from('cash_accounts')
    .select('*')
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data as CashAccount[];
}

type AccountInput = Omit<CashAccount, 'id' | 'created_at'>;

function validateAccount(a: Partial<AccountInput>) {
  if (a.name != null && !a.name.trim()) throw new Error('Nama akun wajib diisi');
  if (a.opening_balance != null && !Number.isFinite(a.opening_balance)) throw new Error('Saldo awal tidak valid');
}

/** Hanya satu akun boleh jadi default: lepaskan tanda default dari akun lain dulu. */
async function clearOtherDefaults(exceptId?: string) {
  let q = supabase.from('cash_accounts').update({ is_default: false }).eq('is_default', true);
  if (exceptId) q = q.neq('id', exceptId);
  const { error } = await q;
  if (error) throw error;
}

export async function addCashAccount(input: AccountInput): Promise<CashAccount> {
  validateAccount(input);
  // Akun pertama otomatis jadi default, supaya form langsung terisi.
  const { count } = await supabase.from('cash_accounts').select('id', { count: 'exact', head: true });
  const isDefault = input.is_default || (count ?? 0) === 0;
  if (isDefault) await clearOtherDefaults();
  const { data, error } = await supabase
    .from('cash_accounts')
    .insert([{ ...input, name: input.name.trim(), is_default: isDefault }])
    .select()
    .single();
  if (error) throw error;
  return data as CashAccount;
}

export async function updateCashAccount(id: string, updates: Partial<AccountInput>): Promise<CashAccount> {
  validateAccount(updates);
  if (updates.is_default) await clearOtherDefaults(id);
  // Akun nonaktif tidak boleh jadi default.
  const payload = updates.is_active === false ? { ...updates, is_default: false } : updates;
  const { data, error } = await supabase
    .from('cash_accounts')
    .update(payload.name ? { ...payload, name: payload.name.trim() } : payload)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as CashAccount;
}

/** Akun yang sudah dipakai transaksi ditolak database (on delete restrict) — nonaktifkan saja. */
export async function deleteCashAccount(id: string): Promise<void> {
  const { error } = await supabase.from('cash_accounts').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      throw new Error('Akun ini sudah dipakai transaksi, jadi tidak bisa dihapus. Nonaktifkan saja.');
    }
    throw error;
  }
}

export async function getCashTransfers(): Promise<CashTransfer[]> {
  const { data, error } = await supabase
    .from('cash_transfers')
    .select('*')
    .order('tanggal', { ascending: false });
  if (error) throw error;
  return data as CashTransfer[];
}

export async function addCashTransfer(input: Omit<CashTransfer, 'id' | 'created_at'>): Promise<CashTransfer> {
  const err = validateTransfer({
    fromAccountId: input.from_account_id,
    toAccountId: input.to_account_id,
    amount: input.amount,
    tanggal: input.tanggal,
  });
  if (err) throw new Error(err);
  const { data, error } = await supabase.from('cash_transfers').insert([input]).select().single();
  if (error) throw error;
  return data as CashTransfer;
}

export async function deleteCashTransfer(id: string): Promise<void> {
  const { error } = await supabase.from('cash_transfers').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Masukkan semua transaksi lama yang belum punya akun ke satu akun sekaligus.
 * Hanya baris dengan account_id kosong yang diubah.
 */
export async function assignUnassignedToAccount(accountId: string): Promise<void> {
  const results = await Promise.all([
    supabase.from('payments').update({ account_id: accountId }).is('account_id', null),
    supabase.from('project_expenses').update({ account_id: accountId }).is('account_id', null),
    supabase.from('general_expenses').update({ account_id: accountId }).is('account_id', null),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}
