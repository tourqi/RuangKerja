import { describe, it, expect } from 'vitest';
import { buildProfitLoss, availableYears, marginPct, sumOf, type ProfitLossSources } from './companyProfitLoss';

const src: ProfitLossSources = {
  payments: [
    { invoice_id: 'a', amount: 10_000_000, payment_date: '2026-01-15' },
    { invoice_id: 'a', amount: 5_000_000, payment_date: '2026-03-02' },
    { invoice_id: 'b', amount: 1_000_000, payment_date: '2025-12-31' },
  ],
  invoices: [
    { id: 'a', status: 'paid', total_amount: 15_000_000, invoice_date: '2026-01-10' },
    { id: 'b', status: 'sent', total_amount: 8_000_000, invoice_date: '2026-02-01' },
    { id: 'c', status: 'cancelled', total_amount: 99_000_000, invoice_date: '2026-02-01' },
    { id: 'd', status: 'draft', total_amount: 7_000_000, invoice_date: '2026-02-01' },
    { id: 'e', status: 'sent', total_amount: 2_000_000, created_at: '2026-04-05T10:00:00Z' },
  ],
  projectExpenses: [
    { tanggal: '2026-01-20', kategori: 'material', jumlah: 4_000_000 },
    { tanggal: '2026-01-21', kategori: 'jasa', jumlah: 1_000_000 },
    { tanggal: '2026-03-01', kategori: 'material', jumlah: 2_000_000 },
  ],
  generalExpenses: [
    { tanggal: '2026-01-31', kategori: 'gaji', jumlah: 3_000_000 },
    { tanggal: '2026-02-28', kategori: 'operasional', jumlah: 500_000 },
  ],
};

describe('buildProfitLoss', () => {
  it('berbasis kas: pendapatan dari pembayaran per bulan', () => {
    const r = buildProfitLoss(src, 2026, 'kas', { cogs: ['material', 'jasa', 'transport', 'lainnya'], opex: ['operasional', 'gaji'] });
    expect(r.months[0]).toBe('2026-01');
    expect(r.revenue.slice(0, 3)).toEqual([10_000_000, 0, 5_000_000]);
    expect(r.cogs[0]).toBe(5_000_000);
    expect(r.cogsByKategori.transport).toEqual(Array(12).fill(0));
    expect(r.grossProfit[0]).toBe(5_000_000);
    expect(r.opex.slice(0, 2)).toEqual([3_000_000, 500_000]);
    expect(r.netProfit.slice(0, 3)).toEqual([2_000_000, -500_000, 3_000_000]);
    expect(sumOf(r.revenue)).toBe(15_000_000);
  });

  it('berbasis tagihan: invoice terbit, tanpa draft dan yang dibatalkan, fallback created_at', () => {
    const r = buildProfitLoss(src, 2026, 'tagihan');
    expect(r.revenue.slice(0, 4)).toEqual([15_000_000, 8_000_000, 0, 2_000_000]);
  });

  it('data tahun lain tidak ikut', () => {
    const r = buildProfitLoss(src, 2025, 'kas');
    expect(sumOf(r.revenue)).toBe(1_000_000);
    expect(sumOf(r.cogs)).toBe(0);
  });
});

describe('helper', () => {
  it('marginPct dan availableYears', () => {
    expect(marginPct(2_000_000, 10_000_000)).toBe(20);
    expect(marginPct(1, 3)).toBe(33.3);
    expect(marginPct(5, 0)).toBeNull();
    expect(availableYears(src, 2027)).toEqual([2027, 2026, 2025]);
  });
});
