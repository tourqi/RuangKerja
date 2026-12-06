import { describe, expect, it } from 'vitest';
import {
  isDateInRange,
  sumAmounts,
  groupSumByKey,
  sortCashFlowEntries,
  withRunningBalance,
  currentMonthRange,
  buildCashFlowRows,
  summarizeCashFlow,
} from './reportCalculations';

describe('isDateInRange', () => {
  it('includes boundary dates (inclusive from/to)', () => {
    expect(isDateInRange('2026-07-01', '2026-07-01', '2026-07-31')).toBe(true);
    expect(isDateInRange('2026-07-31', '2026-07-01', '2026-07-31')).toBe(true);
  });

  it('excludes dates outside the range', () => {
    expect(isDateInRange('2026-06-30', '2026-07-01', '2026-07-31')).toBe(false);
    expect(isDateInRange('2026-08-01', '2026-07-01', '2026-07-31')).toBe(false);
  });

  it('handles full ISO timestamps by comparing only the date part', () => {
    expect(isDateInRange('2026-07-15T23:59:59Z', '2026-07-01', '2026-07-31')).toBe(true);
  });
});

describe('sumAmounts', () => {
  it('sums amounts', () => {
    expect(sumAmounts([{ amount: 100 }, { amount: 250 }])).toBe(350);
  });

  it('returns 0 for empty input', () => {
    expect(sumAmounts([])).toBe(0);
  });
});

describe('groupSumByKey', () => {
  it('groups and sums amounts by key', () => {
    const items = [
      { method: 'transfer', amount: 100 },
      { method: 'cash', amount: 50 },
      { method: 'transfer', amount: 25 },
    ];
    expect(groupSumByKey(items, (i) => i.method, (i) => i.amount)).toEqual({
      transfer: 125,
      cash: 50,
    });
  });

  it('returns an empty object for empty input', () => {
    expect(groupSumByKey([], () => '', () => 0)).toEqual({});
  });
});

describe('sortCashFlowEntries', () => {
  it('sorts by date ascending', () => {
    const entries = [
      { date: '2026-07-03', isInflow: true, amount: 1 },
      { date: '2026-07-01', isInflow: true, amount: 2 },
      { date: '2026-07-02', isInflow: true, amount: 3 },
    ];
    expect(sortCashFlowEntries(entries).map((e) => e.date)).toEqual([
      '2026-07-01', '2026-07-02', '2026-07-03',
    ]);
  });

  it('places inflow before outflow on the same date', () => {
    const entries = [
      { date: '2026-07-01', isInflow: false, amount: 1 },
      { date: '2026-07-01', isInflow: true, amount: 2 },
    ];
    expect(sortCashFlowEntries(entries).map((e) => e.isInflow)).toEqual([true, false]);
  });

  it('does not mutate the input array', () => {
    const entries = [
      { date: '2026-07-02', isInflow: true, amount: 1 },
      { date: '2026-07-01', isInflow: true, amount: 2 },
    ];
    const original = [...entries];
    sortCashFlowEntries(entries);
    expect(entries).toEqual(original);
  });
});

describe('withRunningBalance', () => {
  it('accumulates inflows and subtracts outflows in order', () => {
    const entries = [
      { date: '2026-07-01', isInflow: true, amount: 1000 },
      { date: '2026-07-02', isInflow: false, amount: 300 },
      { date: '2026-07-03', isInflow: true, amount: 500 },
    ];
    expect(withRunningBalance(entries).map((e) => e.balance)).toEqual([1000, 700, 1200]);
  });

  it('allows the balance to go negative', () => {
    const entries = [{ date: '2026-07-01', isInflow: false, amount: 500 }];
    expect(withRunningBalance(entries)[0].balance).toBe(-500);
  });

  it('returns an empty array for empty input', () => {
    expect(withRunningBalance([])).toEqual([]);
  });
});

describe('currentMonthRange', () => {
  it('uses local calendar dates (no UTC shift to the previous day)', () => {
    expect(currentMonthRange(new Date(2026, 11, 5, 7, 0, 0))).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(currentMonthRange(new Date(2026, 1, 1, 0, 30, 0))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});

describe('buildCashFlowRows & summarizeCashFlow', () => {
  const src = {
    payments: [
      { id: 'p1', invoice_id: 'i1', amount: 5_000_000, payment_date: '2026-12-03', payment_method: 'transfer' },
      { id: 'p2', invoice_id: 'i2', amount: 1_000_000, payment_date: '2026-12-10', payment_method: 'cash' },
      { id: 'p-out', invoice_id: 'i1', amount: 9_999_999, payment_date: '2026-11-30', payment_method: 'transfer' },
    ],
    projectExpenses: [
      { id: 'e1', project_id: 'pr1', tanggal: '2026-12-03', deskripsi: 'Multiplek', kategori: 'material', jumlah: 2_000_000 },
    ],
    generalExpenses: [
      { id: 'g1', tanggal: '2026-12-05', deskripsi: 'Gaji', kategori: 'gaji', jumlah: 3_500_000, vendor: null },
      { id: 'g2', tanggal: '2026-12-31', deskripsi: 'Iklan', kategori: 'marketing', jumlah: 500_000, vendor: 'Meta' },
    ],
    invoices: [
      { id: 'i1', invoice_number: 'INV-202612-001', project_id: 'pr1' },
      { id: 'i2', invoice_number: 'INV-202612-002', client_id: 'c2' },
    ],
    projects: [{ id: 'pr1', name: 'Kitchen Set Cibinong', client_id: 'c1' }],
    clients: [{ id: 'c1', name: 'Ibu Sari' }, { id: 'c2', name: 'Pak Budi' }],
  };
  const rows = buildCashFlowRows(src, '2026-12-01', '2026-12-31');

  it('includes payments, project expenses AND general expenses within the period only', () => {
    expect(rows.map((r) => r.id)).toEqual(['p1', 'e1', 'g1', 'p2', 'g2']);
  });

  it('resolves the client through the project when the invoice has no client', () => {
    expect(rows.find((r) => r.id === 'p1')).toMatchObject({ desc: 'Ibu Sari', ref: 'INV-202612-001', kategori: 'transfer' });
    expect(rows.find((r) => r.id === 'p2')).toMatchObject({ desc: 'Pak Budi' });
  });

  it('labels expense refs with project name or vendor', () => {
    expect(rows.find((r) => r.id === 'e1')?.ref).toBe('Kitchen Set Cibinong');
    expect(rows.find((r) => r.id === 'g1')?.ref).toBe('—');
    expect(rows.find((r) => r.id === 'g2')?.ref).toBe('Meta');
  });

  it('summarizes totals and per-category breakdowns', () => {
    const s = summarizeCashFlow(rows);
    expect(s.totalMasuk).toBe(6_000_000);
    expect(s.totalKeluarProject).toBe(2_000_000);
    expect(s.totalKeluarUmum).toBe(4_000_000);
    expect(s.totalKeluar).toBe(6_000_000);
    expect(s.arusBersih).toBe(0);
    expect(s.count).toEqual({ masuk: 2, 'keluar-project': 1, 'keluar-umum': 2 });
    expect(s.byKategori.masuk).toEqual({ transfer: 5_000_000, cash: 1_000_000 });
    expect(s.byKategori['keluar-umum']).toEqual({ gaji: 3_500_000, marketing: 500_000 });
  });

  it('ends the running balance at the net cash flow', () => {
    const withBalance = withRunningBalance(rows);
    expect(withBalance.at(-1)?.balance).toBe(summarizeCashFlow(rows).arusBersih);
  });
});
