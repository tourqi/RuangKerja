"use client";
import { useState } from "react";
import { DialogA11y } from "@/components/DialogA11y";
import { WhatsAppIcon } from "@/components/WhatsAppLink";
import { useToast } from "@/components/Toast";
import { whatsappUrl } from "@/utils/whatsapp";
import { buildReminderMessage, type ReceivableRow } from "@/utils/receivableAging";
import { logInvoiceReminder } from "@/services/activityLog";

/** Pratinjau pesan pengingat, bisa diedit, lalu dibuka di WhatsApp (atau disalin kalau nomor tidak ada). */
export function ReminderModal({
  row,
  onSent,
  onClose,
}: {
  row: ReceivableRow;
  onSent: () => void | Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [message, setMessage] = useState(() => buildReminderMessage(row));
  const phone = row.client?.phone;
  const url = whatsappUrl(phone, message);

  async function record() {
    try {
      await logInvoiceReminder(row.invoice.id, row.invoice.invoice_number);
      await onSent();
    } catch (err: unknown) {
      toast(`Pengingat terkirim, tapi gagal dicatat: ${(err as Error).message}`, "warning");
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
      toast("Pesan disalin", "success");
      await record();
    } catch {
      toast("Gagal menyalin. Blok teksnya lalu salin manual.", "error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reminder-title"
        className="bg-white rounded-lg border border-line shadow-2xl w-full max-w-lg p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} />
        <h2 id="reminder-title" className="text-base font-semibold text-ink">Ingatkan pembayaran</h2>
        <p className="text-[13px] text-muted mt-1 mb-4">
          {row.invoice.invoice_number} · {row.client?.name ?? "Klien tidak diketahui"}
          {phone ? ` · ${phone}` : ""}
        </p>
        <label htmlFor="reminder-pesan" className="block text-xs font-medium text-ink mb-1.5">Pesan</label>
        <textarea
          id="reminder-pesan"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={8}
          className="w-full px-3 py-2 border border-line-strong rounded-md text-[13px] text-ink bg-white outline-none focus:ring-2 focus:ring-accent/25 resize-y"
        />
        {!url && (
          <p className="text-xs text-warning mt-2">
            {phone ? "Nomor klien bukan nomor HP, jadi tidak bisa dibuka di WhatsApp." : "Klien belum punya nomor HP."} Salin pesannya lalu kirim manual, atau lengkapi nomor di halaman Clients.
          </p>
        )}
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors"
          >
            Salin pesan
          </button>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => { void record(); }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-accent text-white text-[13px] font-medium rounded-md hover:bg-accent-hover transition-colors"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              Buka WhatsApp
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
