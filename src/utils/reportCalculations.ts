export function isDateInRange(dateStr: string, from: string, to: string): boolean {
  const d = dateStr.slice(0, 10);
  return d >= from && d <= to;
}

export function sumAmounts(items: { amount: number }[]): number {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

export function groupSumByKey<T>(
  items: T[],
  keyFn: (item: T) => string,
  amountFn: (item: T) => number
): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, item) => {
    const key = keyFn(item);
    acc[key] = (acc[key] ?? 0) + amountFn(item);
    return acc;
  }, {});
}

export interface CashFlowEntry {
  date: string;
  isInflow: boolean;
  amount: number;
}

/** Sorts by date ascending; on a tie, inflows are listed before outflows. */
export function sortCashFlowEntries<T extends CashFlowEntry>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    if (a.isInflow && !b.isInflow) return -1;
    if (!a.isInflow && b.isInflow) return 1;
    return 0;
  });
}

/** Assumes entries are already ordered (see sortCashFlowEntries). */
export function withRunningBalance<T extends CashFlowEntry>(
  entries: T[]
): (T & { balance: number })[] {
  let running = 0;
  return entries.map((entry) => {
    running += entry.isInflow ? entry.amount : -entry.amount;
    return { ...entry, balance: running };
  });
}

/** Tanggal kalender lokal (YYYY-MM-DD). Jangan pakai toISOString: di WIB itu mundur sehari. */
export function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Tanggal pertama dan terakhir bulan berjalan, dalam waktu lokal. */
export function currentMonthRange(now: Date = new Date()): { from: string; to: string } {
  return {
    from: toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: toLocalDateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

export type CashFlowKind = 'masuk' | 'keluar-project' | 'keluar-umum';

export interface CashFlowRow extends CashFlowEntry {
  kind: CashFlowKind;
  id: string;
  /** Pemasukan: nama klien/proyek. Pengeluaran: deskripsi. */
  desc: string;
  /** Pemasukan: nomor invoice. Biaya proyek: nama proyek. Biaya umum: vendor. */
  ref: string;
  /** Kunci mentah: metode bayar (masuk) atau kategori pengeluaran. */
  kategori: string;
}

export interface CashFlowSources {
  payments: { id: string; invoice_id: string; amount: number; payment_date: string; payment_method: string }[];
  projectExpenses: { id: string; project_id: string; tanggal: string; deskripsi: string; kategori: string; jumlah: number }[];
  generalExpenses: { id: string; tanggal: string; deskripsi: string; kategori: string; jumlah: number; vendor?: string | null }[];
  invoices: { id: string; invoice_number: string; project_id?: string; client_id?: string }[];
  projects: { id: string; name: string; client_id?: string }[];
  clients: { id: string; name: string }[];
}

/**
 * Satu-satunya sumber baris arus kas: pembayaran invoice (masuk), biaya proyek dan
 * biaya umum (keluar), dalam rentang tanggal [from, to], urut tanggal.
 */
export function buildCashFlowRows(src: CashFlowSources, from: string, to: string): CashFlowRow[] {
  const invoiceMap = new Map(src.invoices.map((i) => [i.id, i]));
  const projectMap = new Map(src.projects.map((p) => [p.id, p]));
  const clientMap = new Map(src.clients.map((c) => [c.id, c]));

  const masuk: CashFlowRow[] = src.payments
    .filter((p) => isDateInRange(p.payment_date, from, to))
    .map((p) => {
      const invoice = invoiceMap.get(p.invoice_id);
      const project = invoice?.project_id ? projectMap.get(invoice.project_id) : undefined;
      const clientId = invoice?.client_id ?? project?.client_id;
      const client = clientId ? clientMap.get(clientId) : undefined;
      return {
        kind: 'masuk',
        isInflow: true,
        date: p.payment_date.slice(0, 10),
        id: p.id,
        desc: client?.name ?? project?.name ?? invoice?.invoice_number ?? '—',
        ref: invoice?.invoice_number ?? '—',
        kategori: p.payment_method,
        amount: p.amount,
      };
    });

  const keluarProject: CashFlowRow[] = src.projectExpenses
    .filter((e) => isDateInRange(e.tanggal, from, to))
    .map((e) => ({
      kind: 'keluar-project',
      isInflow: false,
      date: e.tanggal.slice(0, 10),
      id: e.id,
      desc: e.deskripsi,
      ref: projectMap.get(e.project_id)?.name ?? '—',
      kategori: e.kategori,
      amount: e.jumlah,
    }));

  const keluarUmum: CashFlowRow[] = src.generalExpenses
    .filter((e) => isDateInRange(e.tanggal, from, to))
    .map((e) => ({
      kind: 'keluar-umum',
      isInflow: false,
      date: e.tanggal.slice(0, 10),
      id: e.id,
      desc: e.deskripsi,
      ref: e.vendor || '—',
      kategori: e.kategori,
      amount: e.jumlah,
    }));

  return sortCashFlowEntries([...masuk, ...keluarProject, ...keluarUmum]);
}

export interface CashFlowSummary {
  totalMasuk: number;
  totalKeluarProject: number;
  totalKeluarUmum: number;
  totalKeluar: number;
  arusBersih: number;
  count: Record<CashFlowKind, number>;
  /** Total per kategori, dipisah per jenis baris. */
  byKategori: Record<CashFlowKind, Record<string, number>>;
}

export function summarizeCashFlow(rows: CashFlowRow[]): CashFlowSummary {
  const ofKind = (k: CashFlowKind) => rows.filter((r) => r.kind === k);
  const kinds: CashFlowKind[] = ['masuk', 'keluar-project', 'keluar-umum'];
  const totals = Object.fromEntries(kinds.map((k) => [k, sumAmounts(ofKind(k))])) as Record<CashFlowKind, number>;
  const totalKeluar = totals['keluar-project'] + totals['keluar-umum'];
  return {
    totalMasuk: totals.masuk,
    totalKeluarProject: totals['keluar-project'],
    totalKeluarUmum: totals['keluar-umum'],
    totalKeluar,
    arusBersih: totals.masuk - totalKeluar,
    count: Object.fromEntries(kinds.map((k) => [k, ofKind(k).length])) as Record<CashFlowKind, number>,
    byKategori: Object.fromEntries(
      kinds.map((k) => [k, groupSumByKey(ofKind(k), (r) => r.kategori, (r) => r.amount)])
    ) as Record<CashFlowKind, Record<string, number>>,
  };
}
