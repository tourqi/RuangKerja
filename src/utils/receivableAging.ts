import type { Client, Invoice, Lead, Project } from '@/types/db';
import { formatDate, formatIDR } from './format';

export type AgingBucket = 'belum' | '1-30' | '31-60' | '61-90' | '90+';

export const AGING_BUCKETS: { key: AgingBucket; label: string }[] = [
  { key: 'belum', label: 'Belum jatuh tempo' },
  { key: '1-30', label: 'Telat 1–30 hari' },
  { key: '31-60', label: 'Telat 31–60 hari' },
  { key: '61-90', label: 'Telat 61–90 hari' },
  { key: '90+', label: 'Telat > 90 hari' },
];

const DAY_MS = 86_400_000;

/** Selisih hari kalender antara dua tanggal YYYY-MM-DD (b − a). */
function dayDiff(a: string, b: string): number {
  const toUtc = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

/** Jumlah hari telat dari jatuh tempo (0 kalau belum lewat atau tanpa jatuh tempo). */
export function daysPastDue(dueDate: string | null | undefined, today: string): number {
  if (!dueDate) return 0;
  return Math.max(0, dayDiff(dueDate, today));
}

export function agingBucket(daysLate: number): AgingBucket {
  if (daysLate <= 0) return 'belum';
  if (daysLate <= 30) return '1-30';
  if (daysLate <= 60) return '31-60';
  if (daysLate <= 90) return '61-90';
  return '90+';
}

export interface ReceivableRow {
  invoice: Invoice;
  client?: Client;
  project?: Project;
  remaining: number;
  daysLate: number;
  bucket: AgingBucket;
}

/** Invoice yang masih harus ditagih: sudah dikirim (bukan draft), belum lunas, tidak dibatalkan. */
export function isReceivable(inv: Pick<Invoice, 'status' | 'total_amount' | 'paid_amount'>): boolean {
  if (inv.status === 'draft' || inv.status === 'paid' || inv.status === 'cancelled') return false;
  return inv.total_amount - inv.paid_amount > 0;
}

export function buildReceivables(
  invoices: Invoice[],
  refs: { clients: Client[]; projects: Project[]; leads?: Pick<Lead, 'id' | 'client_id'>[] },
  today: string
): ReceivableRow[] {
  const clientMap = new Map(refs.clients.map((c) => [c.id, c]));
  const projectMap = new Map(refs.projects.map((p) => [p.id, p]));
  const leadMap = new Map((refs.leads ?? []).map((l) => [l.id, l]));
  return invoices
    .filter(isReceivable)
    .map((invoice) => {
      const project = invoice.project_id ? projectMap.get(invoice.project_id) : undefined;
      const clientId = invoice.client_id ?? project?.client_id ?? (invoice.lead_id ? leadMap.get(invoice.lead_id)?.client_id : undefined);
      const daysLate = daysPastDue(invoice.due_date, today);
      return {
        invoice,
        project,
        client: clientId ? clientMap.get(clientId) : undefined,
        remaining: invoice.total_amount - invoice.paid_amount,
        daysLate,
        bucket: agingBucket(daysLate),
      };
    })
    .sort((a, b) => b.daysLate - a.daysLate || a.invoice.invoice_number.localeCompare(b.invoice.invoice_number));
}

export interface AgingSummary {
  total: number;
  count: number;
  overdueTotal: number;
  overdueCount: number;
  byBucket: Record<AgingBucket, { total: number; count: number }>;
}

export function summarizeAging(rows: ReceivableRow[]): AgingSummary {
  const byBucket = Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, { total: 0, count: 0 }])) as AgingSummary['byBucket'];
  for (const r of rows) {
    byBucket[r.bucket].total += r.remaining;
    byBucket[r.bucket].count += 1;
  }
  const overdue = rows.filter((r) => r.daysLate > 0);
  return {
    total: rows.reduce((s, r) => s + r.remaining, 0),
    count: rows.length,
    overdueTotal: overdue.reduce((s, r) => s + r.remaining, 0),
    overdueCount: overdue.length,
    byBucket,
  };
}

/** Teks pengingat sopan untuk dikirim lewat WhatsApp. Tetap bisa diedit sebelum dikirim. */
export function buildReminderMessage(row: Pick<ReceivableRow, 'invoice' | 'client' | 'project' | 'remaining' | 'daysLate'>): string {
  const sapaan = row.client?.name ? `Halo Bapak/Ibu ${row.client.name},` : 'Halo Bapak/Ibu,';
  const untuk = row.project?.name ? ` untuk ${row.project.name}` : '';
  const nominal = formatIDR(row.remaining).replace(/ /g, ' ');
  const jatuhTempo = row.invoice.due_date
    ? row.daysLate > 0
      ? ` yang jatuh tempo ${formatDate(row.invoice.due_date)} (sudah lewat ${row.daysLate} hari)`
      : ` yang jatuh tempo ${formatDate(row.invoice.due_date)}`
    : '';
  return [
    sapaan,
    '',
    `Kami ingin mengingatkan pembayaran invoice ${row.invoice.invoice_number}${untuk} dengan sisa tagihan ${nominal}${jatuhTempo}.`,
    '',
    'Jika sudah melakukan pembayaran, mohon kirimkan bukti transfernya agar bisa kami catat. Terima kasih.',
  ].join('\n');
}
