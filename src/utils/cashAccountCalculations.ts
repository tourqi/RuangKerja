import type { CashAccount, CashTransfer } from '@/types/db';
import { buildCashFlowRows, sortCashFlowEntries, type CashFlowSources, type CashFlowRow } from './reportCalculations';

export type LedgerKind = CashFlowRow['kind'] | 'transfer-masuk' | 'transfer-keluar';

export interface LedgerEntry {
  kind: LedgerKind;
  id: string;
  date: string;
  isInflow: boolean;
  amount: number;
  desc: string;
  ref: string;
  kategori: string;
}

export interface LedgerRow extends LedgerEntry {
  balance: number;
}

type WithAccount = { account_id?: string | null };

export interface AccountSources {
  payments: (CashFlowSources['payments'][number] & WithAccount)[];
  projectExpenses: (CashFlowSources['projectExpenses'][number] & WithAccount)[];
  generalExpenses: (CashFlowSources['generalExpenses'][number] & WithAccount)[];
  invoices: CashFlowSources['invoices'];
  projects: CashFlowSources['projects'];
  clients: CashFlowSources['clients'];
  transfers: CashTransfer[];
  accounts: Pick<CashAccount, 'id' | 'name'>[];
}

const MIN_DATE = '0000-01-01';
const MAX_DATE = '9999-12-31';

const net = (entries: { isInflow: boolean; amount: number }[]) =>
  entries.reduce((s, e) => s + (e.isInflow ? e.amount : -e.amount), 0);

/** Semua transaksi satu akun (seluruh waktu), urut tanggal. */
export function accountEntries(accountId: string, src: AccountSources): LedgerEntry[] {
  const mine = <T extends WithAccount>(list: T[]) => list.filter((x) => x.account_id === accountId);
  const base: LedgerEntry[] = buildCashFlowRows(
    {
      payments: mine(src.payments),
      projectExpenses: mine(src.projectExpenses),
      generalExpenses: mine(src.generalExpenses),
      invoices: src.invoices,
      projects: src.projects,
      clients: src.clients,
    },
    MIN_DATE,
    MAX_DATE
  );

  const nameOf = (id: string) => src.accounts.find((a) => a.id === id)?.name ?? 'akun lain';
  const transfers: LedgerEntry[] = src.transfers.flatMap((t): LedgerEntry[] => {
    const date = t.tanggal.slice(0, 10);
    const ref = t.notes || '—';
    if (t.to_account_id === accountId) {
      return [{ kind: 'transfer-masuk', id: t.id, date, isInflow: true, amount: t.amount, desc: `Pindah dana dari ${nameOf(t.from_account_id)}`, ref, kategori: 'transfer' }];
    }
    if (t.from_account_id === accountId) {
      return [{ kind: 'transfer-keluar', id: t.id, date, isInflow: false, amount: t.amount, desc: `Pindah dana ke ${nameOf(t.to_account_id)}`, ref, kategori: 'transfer' }];
    }
    return [];
  });

  return sortCashFlowEntries([...base, ...transfers]);
}

export interface AccountLedger {
  /** Saldo di awal periode yang ditampilkan. */
  openingBalance: number;
  rows: LedgerRow[];
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  /** Tanggal awal yang benar-benar dipakai (tidak pernah sebelum tanggal saldo awal akun). */
  periodStart: string;
  /** Transaksi bertanggal sebelum saldo awal akun: diabaikan karena dianggap sudah termasuk di saldo awal. */
  beforeOpeningCount: number;
}

/**
 * Mutasi satu akun dalam periode [from, to], lengkap dengan saldo berjalan.
 * Saldo awal akun berlaku pada awal hari `opening_date`.
 */
export function computeAccountLedger(
  account: Pick<CashAccount, 'id' | 'opening_balance' | 'opening_date'>,
  src: AccountSources,
  from?: string,
  to?: string
): AccountLedger {
  const openingDate = account.opening_date.slice(0, 10);
  const periodStart = from && from > openingDate ? from : openingDate;
  const periodEnd = to || MAX_DATE;
  const entries = accountEntries(account.id, src);

  const beforeOpeningCount = entries.filter((e) => e.date < openingDate).length;
  const carried = entries.filter((e) => e.date >= openingDate && e.date < periodStart);
  const inPeriod = entries.filter((e) => e.date >= periodStart && e.date <= periodEnd);

  const openingBalance = account.opening_balance + net(carried);
  let running = openingBalance;
  const rows = inPeriod.map((e) => {
    running += e.isInflow ? e.amount : -e.amount;
    return { ...e, balance: running };
  });

  const totalIn = inPeriod.filter((e) => e.isInflow).reduce((s, e) => s + e.amount, 0);
  const totalOut = inPeriod.filter((e) => !e.isInflow).reduce((s, e) => s + e.amount, 0);
  return {
    openingBalance,
    rows,
    totalIn,
    totalOut,
    closingBalance: openingBalance + totalIn - totalOut,
    periodStart,
    beforeOpeningCount,
  };
}

/** Saldo akun per hari ini (atau per tanggal `asOf`). */
export function computeAccountBalance(
  account: Pick<CashAccount, 'id' | 'opening_balance' | 'opening_date'>,
  src: AccountSources,
  asOf?: string
): number {
  return computeAccountLedger(account, src, undefined, asOf).closingBalance;
}

export interface UnassignedSummary {
  payments: number;
  projectExpenses: number;
  generalExpenses: number;
  count: number;
  inflow: number;
  outflow: number;
}

/** Transaksi yang belum dimasukkan ke akun mana pun (biasanya data lama). */
export function summarizeUnassigned(src: Pick<AccountSources, 'payments' | 'projectExpenses' | 'generalExpenses'>): UnassignedSummary {
  const p = src.payments.filter((x) => !x.account_id);
  const pe = src.projectExpenses.filter((x) => !x.account_id);
  const ge = src.generalExpenses.filter((x) => !x.account_id);
  return {
    payments: p.length,
    projectExpenses: pe.length,
    generalExpenses: ge.length,
    count: p.length + pe.length + ge.length,
    inflow: p.reduce((s, x) => s + x.amount, 0),
    outflow: pe.reduce((s, x) => s + x.jumlah, 0) + ge.reduce((s, x) => s + x.jumlah, 0),
  };
}

/** Akun default untuk form: yang ditandai default, atau satu-satunya akun aktif. */
export function defaultAccountId(accounts: Pick<CashAccount, 'id' | 'is_default' | 'is_active'>[]): string | null {
  const active = accounts.filter((a) => a.is_active);
  return active.find((a) => a.is_default)?.id ?? (active.length === 1 ? active[0].id : null);
}

export interface TransferValidationInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  tanggal: string;
}

export function validateTransfer({ fromAccountId, toAccountId, amount, tanggal }: TransferValidationInput): string | null {
  if (!fromAccountId || !toAccountId) return 'Pilih akun asal dan akun tujuan';
  if (fromAccountId === toAccountId) return 'Akun asal dan tujuan tidak boleh sama';
  if (!Number.isFinite(amount) || amount <= 0) return 'Jumlah harus lebih dari 0';
  if (!tanggal) return 'Tanggal wajib diisi';
  return null;
}
