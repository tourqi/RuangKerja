import type { Invoice } from '@/types/db';
import { isActiveInvoice } from './invoiceCalculations';

/**
 * Dasar pengakuan pendapatan:
 * - `kas`: saat uang diterima (tanggal pembayaran). Cocok dengan saldo bank.
 * - `tagihan`: saat invoice diterbitkan (tanggal invoice), walau belum dibayar.
 */
export type RevenueBasis = 'kas' | 'tagihan';

export interface ProfitLossSources {
  payments: { amount: number; payment_date: string; invoice_id: string }[];
  invoices: Pick<Invoice, 'id' | 'status' | 'total_amount' | 'invoice_date' | 'created_at'>[];
  projectExpenses: { tanggal: string; kategori: string; jumlah: number }[];
  generalExpenses: { tanggal: string; kategori: string; jumlah: number }[];
}

export interface ProfitLossReport {
  /** YYYY-MM untuk tiap kolom bulan. */
  months: string[];
  revenue: number[];
  /** Biaya langsung proyek (HPP) per kategori. */
  cogsByKategori: Record<string, number[]>;
  cogs: number[];
  grossProfit: number[];
  /** Beban umum kantor per kategori. */
  opexByKategori: Record<string, number[]>;
  opex: number[];
  netProfit: number[];
}

export const sumOf = (values: number[]) => values.reduce((s, v) => s + v, 0);

/** Persen margin dibulatkan 1 desimal; null kalau pendapatan 0. */
export function marginPct(profit: number, revenue: number): number | null {
  if (revenue === 0) return null;
  return Math.round((profit / revenue) * 1000) / 10;
}

const monthKey = (date: string | null | undefined) => (date ? date.slice(0, 7) : '');

/** Laba rugi perusahaan per bulan untuk satu tahun kalender. */
export function buildProfitLoss(
  src: ProfitLossSources,
  year: number,
  basis: RevenueBasis,
  /** Urutan kategori tetap supaya baris laporan konsisten walau nilainya 0. */
  categories: { cogs: string[]; opex: string[] } = { cogs: [], opex: [] }
): ProfitLossReport {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const index = new Map(months.map((m, i) => [m, i]));
  const zeros = () => months.map(() => 0);

  const revenue = zeros();
  if (basis === 'kas') {
    // Pembayaran ke invoice yang dibatalkan tidak mungkin ada (dijaga DB), jadi semua pembayaran dihitung.
    for (const p of src.payments) {
      const i = index.get(monthKey(p.payment_date));
      if (i != null) revenue[i] += p.amount;
    }
  } else {
    for (const inv of src.invoices) {
      if (!isActiveInvoice(inv) || inv.status === 'draft') continue;
      const i = index.get(monthKey(inv.invoice_date ?? inv.created_at));
      if (i != null) revenue[i] += inv.total_amount;
    }
  }

  const byKategori = (rows: ProfitLossSources['projectExpenses'], order: string[]) => {
    const out: Record<string, number[]> = Object.fromEntries(order.map((k) => [k, zeros()]));
    for (const r of rows) {
      const i = index.get(monthKey(r.tanggal));
      if (i == null) continue;
      (out[r.kategori] ??= zeros())[i] += r.jumlah;
    }
    return out;
  };
  const totalOf = (groups: Record<string, number[]>) =>
    months.map((_, i) => Object.values(groups).reduce((s, arr) => s + arr[i], 0));

  const cogsByKategori = byKategori(src.projectExpenses, categories.cogs);
  const opexByKategori = byKategori(src.generalExpenses, categories.opex);
  const cogs = totalOf(cogsByKategori);
  const opex = totalOf(opexByKategori);
  const grossProfit = months.map((_, i) => revenue[i] - cogs[i]);
  const netProfit = months.map((_, i) => grossProfit[i] - opex[i]);

  return { months, revenue, cogsByKategori, cogs, grossProfit, opexByKategori, opex, netProfit };
}

/** Tahun yang punya data, terbaru dulu, selalu termasuk tahun ini. */
export function availableYears(src: ProfitLossSources, currentYear: number): number[] {
  const years = new Set<number>([currentYear]);
  const add = (d?: string | null) => { if (d) { const y = Number(d.slice(0, 4)); if (y > 1900) years.add(y); } };
  src.payments.forEach((p) => add(p.payment_date));
  src.invoices.forEach((i) => add(i.invoice_date ?? i.created_at));
  src.projectExpenses.forEach((e) => add(e.tanggal));
  src.generalExpenses.forEach((e) => add(e.tanggal));
  return [...years].sort((a, b) => b - a);
}
