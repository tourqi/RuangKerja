import { describe, expect, it } from 'vitest';
import {
  accountEntries,
  computeAccountLedger,
  computeAccountBalance,
  summarizeUnassigned,
  defaultAccountId,
  validateTransfer,
  type AccountSources,
} from './cashAccountCalculations';

const bca = { id: 'bca', name: 'BCA', opening_balance: 10_000_000, opening_date: '2026-12-01' };
const kas = { id: 'kas', name: 'Kas', opening_balance: 500_000, opening_date: '2026-12-01' };

const src: AccountSources = {
  payments: [
    { id: 'p1', invoice_id: 'i1', amount: 5_000_000, payment_date: '2026-12-03', payment_method: 'transfer', account_id: 'bca' },
    // Sebelum tanggal saldo awal: sudah termasuk di saldo awal, harus diabaikan.
    { id: 'p-old', invoice_id: 'i1', amount: 7_000_000, payment_date: '2026-11-20', payment_method: 'transfer', account_id: 'bca' },
    { id: 'p-none', invoice_id: 'i1', amount: 1_000_000, payment_date: '2026-12-04', payment_method: 'cash', account_id: null },
  ],
  projectExpenses: [
    { id: 'e1', project_id: 'pr1', tanggal: '2026-12-05', deskripsi: 'Multiplek', kategori: 'material', jumlah: 2_000_000, account_id: 'bca' },
    { id: 'e-none', project_id: 'pr1', tanggal: '2026-12-05', deskripsi: 'Paku', kategori: 'material', jumlah: 50_000 },
  ],
  generalExpenses: [
    { id: 'g1', tanggal: '2026-12-10', deskripsi: 'Bensin', kategori: 'operasional', jumlah: 200_000, vendor: null, account_id: 'kas' },
  ],
  transfers: [
    { id: 't1', from_account_id: 'bca', to_account_id: 'kas', amount: 1_000_000, tanggal: '2026-12-08', notes: 'Isi kas kecil' },
  ],
  invoices: [{ id: 'i1', invoice_number: 'INV-202612-001', project_id: 'pr1' }],
  projects: [{ id: 'pr1', name: 'Kitchen Set', client_id: 'c1' }],
  clients: [{ id: 'c1', name: 'Ibu Sari' }],
  accounts: [bca, kas],
};

describe('accountEntries', () => {
  it('only includes transactions of that account, plus transfers in both directions', () => {
    expect(accountEntries('bca', src).map((e) => e.id)).toEqual(['p-old', 'p1', 'e1', 't1']);
    const kasEntries = accountEntries('kas', src);
    expect(kasEntries.map((e) => [e.id, e.kind])).toEqual([['t1', 'transfer-masuk'], ['g1', 'keluar-umum']]);
    expect(kasEntries[0].desc).toBe('Pindah dana dari BCA');
  });
});

describe('computeAccountLedger', () => {
  it('starts at the opening balance and ignores transactions before the opening date', () => {
    const l = computeAccountLedger(bca, src);
    expect(l.openingBalance).toBe(10_000_000);
    expect(l.beforeOpeningCount).toBe(1);
    expect(l.rows.map((r) => [r.id, r.balance])).toEqual([
      ['p1', 15_000_000],
      ['e1', 13_000_000],
      ['t1', 12_000_000],
    ]);
    expect(l.totalIn).toBe(5_000_000);
    expect(l.totalOut).toBe(3_000_000);
    expect(l.closingBalance).toBe(12_000_000);
  });

  it('carries earlier transactions into the opening balance of a later period', () => {
    const l = computeAccountLedger(bca, src, '2026-12-06', '2026-12-31');
    expect(l.periodStart).toBe('2026-12-06');
    expect(l.openingBalance).toBe(13_000_000);
    expect(l.rows.map((r) => r.id)).toEqual(['t1']);
    expect(l.closingBalance).toBe(12_000_000);
  });

  it('never starts a period before the opening date', () => {
    const l = computeAccountLedger(bca, src, '2026-11-01', '2026-12-31');
    expect(l.periodStart).toBe('2026-12-01');
    expect(l.openingBalance).toBe(10_000_000);
  });

  it('computes cash account balance with transfer in and expense out', () => {
    expect(computeAccountBalance(kas, src)).toBe(500_000 + 1_000_000 - 200_000);
  });

  it('balance as of a date excludes later transactions', () => {
    expect(computeAccountBalance(bca, src, '2026-12-04')).toBe(15_000_000);
  });
});

describe('summarizeUnassigned', () => {
  it('counts and totals transactions without an account', () => {
    expect(summarizeUnassigned(src)).toEqual({
      payments: 1, projectExpenses: 1, generalExpenses: 0, count: 2, inflow: 1_000_000, outflow: 50_000,
    });
  });
});

describe('defaultAccountId', () => {
  it('prefers the marked default, then a single active account', () => {
    expect(defaultAccountId([{ id: 'a', is_default: false, is_active: true }, { id: 'b', is_default: true, is_active: true }])).toBe('b');
    expect(defaultAccountId([{ id: 'a', is_default: false, is_active: true }])).toBe('a');
    expect(defaultAccountId([{ id: 'a', is_default: false, is_active: true }, { id: 'b', is_default: false, is_active: true }])).toBeNull();
    expect(defaultAccountId([{ id: 'a', is_default: true, is_active: false }])).toBeNull();
  });
});

describe('validateTransfer', () => {
  it('rejects missing, identical accounts and non-positive amounts', () => {
    expect(validateTransfer({ fromAccountId: '', toAccountId: 'b', amount: 1, tanggal: '2026-12-01' })).toMatch(/Pilih akun/);
    expect(validateTransfer({ fromAccountId: 'a', toAccountId: 'a', amount: 1, tanggal: '2026-12-01' })).toMatch(/tidak boleh sama/);
    expect(validateTransfer({ fromAccountId: 'a', toAccountId: 'b', amount: 0, tanggal: '2026-12-01' })).toMatch(/lebih dari 0/);
    expect(validateTransfer({ fromAccountId: 'a', toAccountId: 'b', amount: 100, tanggal: '2026-12-01' })).toBeNull();
  });
});
