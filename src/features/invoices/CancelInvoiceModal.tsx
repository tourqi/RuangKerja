"use client";
import { useState, type FormEvent } from "react";
import { DialogA11y } from "@/components/DialogA11y";
import { useToast } from "@/components/Toast";
import { cancelInvoice } from "@/services/invoices";

type Props = {
  invoiceId: string;
  invoiceNumber: string;
  onCancelled: () => void | Promise<void>;
  onClose: () => void;
};

/** Pembatalan invoice: nomor dan riwayat tetap ada, tapi tidak dihitung lagi di tagihan dan laporan. */
export function CancelInvoiceModal({ invoiceId, invoiceNumber, onCancelled, onClose }: Props) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) { toast("Isi alasan pembatalan", "warning"); return; }
    setSaving(true);
    try {
      await cancelInvoice(invoiceId, reason);
      toast(`Invoice ${invoiceNumber} dibatalkan`, "success");
      await onCancelled();
    } catch (err: unknown) {
      toast(`Gagal membatalkan: ${(err as Error).message}`, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-invoice-title"
        className="bg-white rounded-lg border border-line shadow-2xl w-full max-w-sm p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} />
        <form onSubmit={handleSubmit}>
          <h3 id="cancel-invoice-title" className="text-[15px] font-semibold text-ink mb-1.5">
            Batalkan {invoiceNumber}?
          </h3>
          <p className="text-[13px] text-muted mb-4">
            Invoice tidak dihapus. Nomor dan riwayatnya tetap tersimpan, tapi tidak dihitung lagi di tagihan,
            piutang, dan laporan. Nilai RAB-nya bisa ditagih ulang. Pembatalan tidak bisa diurungkan.
          </p>
          <label htmlFor="cancel-invoice-reason" className="block text-xs font-medium text-ink mb-1.5">
            Alasan pembatalan <span className="text-danger">*</span>
          </label>
          <textarea
            id="cancel-invoice-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Misal: salah nominal, termin diganti invoice baru"
            className="w-full px-3 py-2 border border-line-strong rounded-md text-[13px] text-ink outline-none focus:ring-2 focus:ring-accent/25 mb-5"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-3 py-1.5 bg-danger text-white text-[13px] font-medium rounded-md hover:bg-danger/90 transition-colors disabled:opacity-50"
            >
              {saving ? "Membatalkan..." : "Ya, Batalkan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
