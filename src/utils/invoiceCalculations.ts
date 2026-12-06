import type { InvoiceStatus } from '@/types/db';

export function sumPayments(payments: { amount: number }[]): number {
  return payments.reduce((sum, p) => sum + p.amount, 0);
}

/** Selisih di bawah Rp1 dianggap pembulatan, bukan kurang/lebih bayar. */
export const PAYMENT_TOLERANCE = 1;

/** Status yang boleh dipilih manual; sisanya (partial/paid/overdue) dihitung dari pembayaran & jatuh tempo. */
export const MANUAL_INVOICE_STATUSES: readonly InvoiceStatus[] = ['draft', 'sent'];

export function isManualInvoiceStatus(status: InvoiceStatus): boolean {
  return MANUAL_INVOICE_STATUSES.includes(status);
}

/** Invoice yang dihitung di tagihan, piutang, dan laporan (semua kecuali yang dibatalkan). */
export function isActiveInvoice(invoice: { status: InvoiceStatus }): boolean {
  return invoice.status !== 'cancelled';
}

export function activeInvoices<T extends { status: InvoiceStatus }>(invoices: T[]): T[] {
  return invoices.filter(isActiveInvoice);
}

/** Hapus hanya untuk Draft yang belum punya pembayaran; selain itu pakai Batalkan. */
export function canDeleteInvoice(invoice: { status: InvoiceStatus; paid_amount: number }): boolean {
  return invoice.status === 'draft' && invoice.paid_amount <= 0;
}

/** Bisa dibatalkan selama belum dibatalkan dan belum ada pembayaran. */
export function canCancelInvoice(invoice: { status: InvoiceStatus; paid_amount: number }): boolean {
  return invoice.status !== 'cancelled' && invoice.paid_amount <= 0;
}

/** Tanggal kalender lokal (YYYY-MM-DD). String dianggap sudah berupa tanggal kalender. */
function toDateKey(d: Date | string): string {
  if (typeof d === 'string') return d.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Lewat jatuh tempo = tanggal jatuh tempo sudah terlewati (hari jatuh tempo itu sendiri belum terlambat). */
export function isPastDue(dueDate: Date | string | null | undefined, now: Date = new Date()): boolean {
  if (!dueDate) return false;
  return toDateKey(dueDate) < toDateKey(now);
}

export interface DetermineInvoiceStatusInput {
  totalPaid: number;
  totalAmount: number;
  dueDate: Date | string | null;
  currentStatus?: InvoiceStatus;
  now?: Date;
}

export function determineInvoiceStatus({
  totalPaid,
  totalAmount,
  dueDate,
  currentStatus,
  now = new Date(),
}: DetermineInvoiceStatusInput): InvoiceStatus {
  // Pembatalan bersifat final; tidak pernah dihitung ulang.
  if (currentStatus === 'cancelled') return 'cancelled';
  if (totalAmount > 0 && totalPaid >= totalAmount - PAYMENT_TOLERANCE) {
    return 'paid';
  }
  // Belum lunas dan sudah lewat jatuh tempo → terlambat, walau sudah dibayar sebagian.
  if (isPastDue(dueDate, now)) {
    return 'overdue';
  }
  if (totalPaid > 0) {
    return 'partial';
  }
  // Invoice yang pernah keluar dari draft (terkirim/sebagian/terlambat) tetap dianggap terkirim.
  return !currentStatus || currentStatus === 'draft' ? 'draft' : 'sent';
}

export interface PaymentValidationInput {
  amount: number;
  totalAmount: number;
  totalPaid: number;
}

/** Mengembalikan pesan error, atau null bila pembayaran valid. */
export function validatePaymentAmount({ amount, totalAmount, totalPaid }: PaymentValidationInput): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return 'Jumlah pembayaran harus lebih dari 0';
  const outstanding = totalAmount - totalPaid;
  if (outstanding <= PAYMENT_TOLERANCE) return 'Invoice ini sudah lunas';
  if (amount > outstanding + PAYMENT_TOLERANCE) {
    return `Jumlah melebihi sisa tagihan (Rp${Math.round(outstanding).toLocaleString('id-ID')})`;
  }
  return null;
}

/** Ambil nomor urut dari nomor invoice ber-prefix, mis. "INV-202612-1004" → 1004. */
export function parseInvoiceSequence(invoiceNumber: string, prefix: string): number {
  if (!invoiceNumber.startsWith(prefix)) return 0;
  const n = parseInt(invoiceNumber.slice(prefix.length), 10);
  return Number.isFinite(n) ? n : 0;
}

export function formatInvoiceNumber(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(3, '0')}`;
}
