import { supabase } from './supabase';
import type { Invoice, InvoiceStatus, Payment } from '@/types/db';
import { logActivity } from './activityLog';
import {
  sumPayments,
  determineInvoiceStatus,
  isManualInvoiceStatus,
  canDeleteInvoice,
  validatePaymentAmount,
  parseInvoiceSequence,
  formatInvoiceNumber,
  PAYMENT_TOLERANCE,
} from '@/utils/invoiceCalculations';

/**
 * Status overdue bergantung pada tanggal hari ini, jadi bisa basi di database
 * kalau tidak ada pembayaran yang memicu hitung ulang. Setiap kali invoice dibaca,
 * status yang sudah tidak sesuai diperbaiki dan disimpan kembali.
 */
async function syncStatuses(invoices: Invoice[]): Promise<Invoice[]> {
  const stale: { id: string; status: InvoiceStatus }[] = [];
  const synced = invoices.map((inv) => {
    const status = determineInvoiceStatus({
      totalPaid: inv.paid_amount ?? 0,
      totalAmount: inv.total_amount ?? 0,
      dueDate: inv.due_date ?? null,
      currentStatus: inv.status,
    });
    if (status === inv.status) return inv;
    stale.push({ id: inv.id, status });
    return { ...inv, status };
  });

  if (stale.length > 0) {
    // Gagal simpan tidak boleh menggagalkan tampilan; status yang benar tetap dikembalikan.
    await Promise.allSettled(
      stale.map(({ id, status }) => supabase.from('invoices').update({ status }).eq('id', id))
    );
  }
  return synced;
}

export async function getInvoicesByProject(projectId: string): Promise<Invoice[]> {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .eq('project_id', projectId)
    .neq('status', 'cancelled')
    .order('invoice_date', { ascending: true });
  if (error) throw error;
  return syncStatuses(data as Invoice[]);
}

/** Termasuk invoice yang dibatalkan. Untuk perhitungan, pakai `useInvoices().invoices` (sudah tanpa yang batal). */
export async function getInvoices(): Promise<Invoice[]> {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return syncStatuses(data as Invoice[]);
}

export async function getInvoiceById(id: string): Promise<Invoice> {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  const [synced] = await syncStatuses([data as Invoice]);
  return synced;
}

function invoiceNumberPrefix(now = new Date()): string {
  return `INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-`;
}

/** Nomor urut terbesar bulan ini. Diambil numerik, bukan urutan teks, supaya aman lewat dari 999. */
async function getLastInvoiceSequence(prefix: string): Promise<number> {
  const { data, error } = await supabase
    .from('invoices')
    .select('invoice_number')
    .ilike('invoice_number', `${prefix}%`);
  if (error) throw error;
  return (data ?? []).reduce(
    (max, row) => Math.max(max, parseInvoiceSequence(row.invoice_number, prefix)),
    0
  );
}

export async function generateInvoiceNumber(): Promise<string> {
  const prefix = invoiceNumberPrefix();
  return formatInvoiceNumber(prefix, (await getLastInvoiceSequence(prefix)) + 1);
}

type NewInvoice = Omit<Invoice, 'id' | 'created_at' | 'paid_amount' | 'invoice_number'>;

const MAX_NUMBER_RETRIES = 3;

/**
 * Membuat beberapa invoice (mis. beberapa termin) dalam satu INSERT, jadi semuanya
 * tersimpan atau tidak sama sekali. Kalau nomor bentrok dengan invoice yang dibuat
 * orang lain di saat bersamaan, nomor dihitung ulang dan dicoba lagi.
 */
export async function createInvoices(invoices: NewInvoice[]): Promise<Invoice[]> {
  if (invoices.length === 0) return [];
  const prefix = invoiceNumberPrefix();

  for (let attempt = 1; ; attempt++) {
    const last = await getLastInvoiceSequence(prefix);
    const rows = invoices.map((inv, i) => ({
      ...inv,
      invoice_number: formatInvoiceNumber(prefix, last + 1 + i),
      paid_amount: 0,
    }));
    const { data, error } = await supabase.from('invoices').insert(rows).select();
    if (!error) {
      const created = data as Invoice[];
      await Promise.allSettled(
        created.map((inv) =>
          logActivity({
            entity_type: 'invoice',
            entity_id: inv.id,
            action: 'created',
            description: `Invoice ${inv.invoice_number} dibuat`,
          })
        )
      );
      return created;
    }
    // 23505 = unique_violation pada invoice_number → hitung ulang nomornya.
    if (error.code !== '23505' || attempt >= MAX_NUMBER_RETRIES) throw error;
  }
}

export async function addInvoice(invoice: NewInvoice): Promise<Invoice> {
  const [created] = await createInvoices([invoice]);
  return created;
}

/**
 * Status partial/paid/overdue selalu diturunkan dari pembayaran dan jatuh tempo,
 * jadi tidak bisa diset manual. Yang bisa dipilih manual hanya draft/terkirim;
 * setelah update, status dihitung ulang.
 */
export async function updateInvoice(id: string, updates: Partial<Invoice>): Promise<Invoice> {
  // Pembatalan punya jalurnya sendiri (cancelInvoice) dan kolomnya tidak boleh diubah lewat edit biasa.
  const { status: requestedStatus, cancelled_at: _c, cancel_reason: _r, ...rest } = updates;
  void _c; void _r;
  const manualStatus = requestedStatus && isManualInvoiceStatus(requestedStatus) ? requestedStatus : undefined;

  const { data: current, error: readError } = await supabase
    .from('invoices')
    .select('paid_amount, status')
    .eq('id', id)
    .single();
  if (readError) throw readError;
  if (current?.status === 'cancelled') {
    throw new Error('Invoice sudah dibatalkan dan tidak bisa diubah');
  }

  if (rest.total_amount != null) {
    if (!Number.isFinite(rest.total_amount) || rest.total_amount <= 0) {
      throw new Error('Total tagihan harus lebih dari 0');
    }
    if (rest.total_amount < (current?.paid_amount ?? 0) - PAYMENT_TOLERANCE) {
      throw new Error(
        `Total tagihan tidak boleh lebih kecil dari yang sudah dibayar (Rp${Math.round(current.paid_amount).toLocaleString('id-ID')})`
      );
    }
  }

  const payload: Partial<Invoice> = manualStatus ? { ...rest, status: manualStatus } : rest;
  if (Object.keys(payload).length > 0) {
    const { error } = await supabase.from('invoices').update(payload).eq('id', id);
    if (error) throw error;
  }
  const data = await recalcInvoiceStatus(id);

  const statusChanged = requestedStatus != null && Object.keys(rest).length === 0;
  await logActivity({
    entity_type: 'invoice',
    entity_id: id,
    action: statusChanged ? 'status_changed' : 'updated',
    description: statusChanged ? `Status invoice diubah menjadi ${data.status}` : 'Invoice diperbarui',
  });
  return data;
}

/** Hanya invoice Draft tanpa pembayaran yang bisa dihapus. Selain itu pakai cancelInvoice. */
export async function deleteInvoice(id: string): Promise<void> {
  const { data: existing, error: readError } = await supabase
    .from('invoices')
    .select('invoice_number, status, paid_amount')
    .eq('id', id)
    .single();
  if (readError) throw readError;
  if (!canDeleteInvoice(existing)) {
    throw new Error('Hanya invoice Draft yang belum dibayar yang bisa dihapus. Gunakan Batalkan.');
  }
  // RLS menolak hapus diam-diam (0 baris), jadi cek baris yang benar-benar terhapus.
  const { data: deleted, error } = await supabase.from('invoices').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!deleted || deleted.length === 0) {
    throw new Error('Invoice tidak bisa dihapus. Pastikan statusnya Draft dan belum ada pembayaran.');
  }
  await logActivity({
    entity_type: 'invoice',
    entity_id: id,
    action: 'deleted',
    description: `Invoice draft dihapus: ${existing.invoice_number}`,
  });
}

/**
 * Membatalkan invoice tanpa menghapusnya: nomor dan riwayatnya tetap ada, tapi
 * tidak dihitung lagi di tagihan, piutang, dan laporan. Syarat: belum ada pembayaran.
 */
export async function cancelInvoice(id: string, reason: string): Promise<Invoice> {
  const cancelReason = reason.trim();
  if (!cancelReason) throw new Error('Alasan pembatalan wajib diisi');

  const [{ data: existing, error: readError }, { count, error: payError }] = await Promise.all([
    supabase.from('invoices').select('invoice_number, status').eq('id', id).single(),
    supabase.from('payments').select('id', { count: 'exact', head: true }).eq('invoice_id', id),
  ]);
  if (readError) throw readError;
  if (payError) throw payError;
  if (existing.status === 'cancelled') throw new Error('Invoice ini sudah dibatalkan');
  if ((count ?? 0) > 0) {
    throw new Error('Invoice ini sudah punya pembayaran. Hapus pembayarannya dulu sebelum membatalkan.');
  }

  const { data, error } = await supabase
    .from('invoices')
    .update({ status: 'cancelled', cancel_reason: cancelReason, cancelled_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  await logActivity({
    entity_type: 'invoice',
    entity_id: id,
    action: 'cancelled',
    description: `Invoice ${existing.invoice_number} dibatalkan: ${cancelReason}`,
  });
  return data as Invoice;
}

export async function getAllPayments(): Promise<Payment[]> {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .order('payment_date', { ascending: false });
  if (error) throw error;
  return data as Payment[];
}

export async function getPaymentsByInvoice(invoiceId: string): Promise<Payment[]> {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('payment_date', { ascending: false });
  if (error) throw error;
  return data as Payment[];
}

export async function addPayment(
  payment: Omit<Payment, 'id' | 'created_at'>
): Promise<Payment> {
  // Validasi terhadap data terbaru di database, bukan angka di layar yang bisa sudah basi.
  const [{ data: invoice, error: invError }, { data: existing, error: payError }] = await Promise.all([
    supabase.from('invoices').select('total_amount, status').eq('id', payment.invoice_id).single(),
    supabase.from('payments').select('amount').eq('invoice_id', payment.invoice_id),
  ]);
  if (invError) throw invError;
  if (payError) throw payError;
  if (invoice?.status === 'cancelled') throw new Error('Invoice sudah dibatalkan, tidak bisa menerima pembayaran');
  const validationError = validatePaymentAmount({
    amount: payment.amount,
    totalAmount: invoice?.total_amount ?? 0,
    totalPaid: sumPayments(existing ?? []),
  });
  if (validationError) throw new Error(validationError);

  const { data, error } = await supabase
    .from('payments')
    .insert([payment])
    .select()
    .single();
  if (error) throw error;
  await recalcInvoiceStatus(payment.invoice_id);
  await logActivity({
    entity_type: 'invoice',
    entity_id: payment.invoice_id,
    action: 'payment_added',
    description: `Pembayaran Rp${payment.amount.toLocaleString('id-ID')} diterima`,
  });
  return data as Payment;
}

export async function deletePayment(id: string, invoiceId: string): Promise<void> {
  const { error } = await supabase.from('payments').delete().eq('id', id);
  if (error) throw error;
  await recalcInvoiceStatus(invoiceId);
  await logActivity({
    entity_type: 'invoice',
    entity_id: invoiceId,
    action: 'payment_deleted',
    description: 'Pembayaran dihapus',
  });
}

export async function recalcInvoiceStatus(invoiceId: string): Promise<Invoice> {
  const [{ data: invoice, error: invError }, { data: paymentsData, error: payError }] = await Promise.all([
    supabase.from('invoices').select('total_amount, due_date, status').eq('id', invoiceId).single(),
    supabase.from('payments').select('amount').eq('invoice_id', invoiceId),
  ]);
  if (invError) throw invError;
  if (payError) throw payError;

  const totalPaid = sumPayments(paymentsData ?? []);
  const status = determineInvoiceStatus({
    totalPaid,
    totalAmount: invoice?.total_amount ?? 0,
    dueDate: invoice?.due_date ?? null,
    currentStatus: invoice?.status,
  });

  const { data, error } = await supabase
    .from('invoices')
    .update({ paid_amount: totalPaid, status })
    .eq('id', invoiceId)
    .select()
    .single();
  if (error) throw error;
  return data as Invoice;
}
