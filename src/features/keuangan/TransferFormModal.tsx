"use client";
import { useState, type FormEvent } from "react";
import type { CashAccount } from "@/types/db";
import { addCashTransfer } from "@/services/cashAccounts";
import { DialogA11y } from "@/components/DialogA11y";
import { NumberInput } from "@/components/NumberInput";
import { useToast } from "@/components/Toast";
import { toLocalDateKey } from "@/utils/reportCalculations";
import { validateTransfer } from "@/utils/cashAccountCalculations";

const inputClass =
  "w-full px-3 py-2 border border-line-strong rounded-md text-sm text-ink bg-white outline-none focus:ring-2 focus:ring-accent/25";

/** Pindah dana antar akun sendiri (mis. tarik tunai dari BCA ke Kas). Bukan pemasukan atau pengeluaran. */
export function TransferFormModal({
  accounts,
  defaultFromId,
  onSaved,
  onClose,
}: {
  accounts: CashAccount[];
  defaultFromId?: string;
  onSaved: () => void | Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  const active = accounts.filter((a) => a.is_active);
  const [form, setForm] = useState({
    from: defaultFromId ?? active[0]?.id ?? "",
    to: active.find((a) => a.id !== (defaultFromId ?? active[0]?.id))?.id ?? "",
    amount: "",
    tanggal: toLocalDateKey(new Date()),
    notes: "",
  });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    const err = validateTransfer({ fromAccountId: form.from, toAccountId: form.to, amount, tanggal: form.tanggal });
    if (err) { toast(err, "warning"); return; }
    setSaving(true);
    try {
      await addCashTransfer({
        from_account_id: form.from,
        to_account_id: form.to,
        amount,
        tanggal: form.tanggal,
        notes: form.notes.trim() || null,
      });
      toast("Pindah dana dicatat", "success");
      await onSaved();
    } catch (error: unknown) {
      toast(`Gagal mencatat pindah dana: ${(error as Error).message}`, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-form-title"
        className="bg-white rounded-lg border border-line shadow-2xl w-full max-w-md p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} />
        <h2 id="transfer-form-title" className="text-base font-semibold text-ink mb-1.5">Pindah Dana</h2>
        <p className="text-[13px] text-muted mb-5">
          Memindahkan uang antar akun sendiri, misalnya tarik tunai dari bank ke kas. Tidak dihitung sebagai pemasukan atau pengeluaran.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="transfer-dari" className="block text-xs font-medium text-ink mb-1.5">Dari akun</label>
              <select id="transfer-dari" value={form.from} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} className={inputClass}>
                {active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="transfer-ke" className="block text-xs font-medium text-ink mb-1.5">Ke akun</label>
              <select id="transfer-ke" value={form.to} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} className={inputClass}>
                <option value="">Pilih akun</option>
                {active.filter((a) => a.id !== form.from).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="transfer-jumlah" className="block text-xs font-medium text-ink mb-1.5">Jumlah (Rp) *</label>
              <NumberInput
                id="transfer-jumlah"
                value={form.amount}
                onValueChange={(v) => setForm((f) => ({ ...f, amount: v }))}
                placeholder="0"
                className={inputClass}
                required
              />
            </div>
            <div>
              <label htmlFor="transfer-tanggal" className="block text-xs font-medium text-ink mb-1.5">Tanggal *</label>
              <input
                id="transfer-tanggal"
                type="date"
                value={form.tanggal}
                onChange={(e) => setForm((f) => ({ ...f, tanggal: e.target.value }))}
                className={inputClass}
                required
              />
            </div>
          </div>
          <div>
            <label htmlFor="transfer-catatan" className="block text-xs font-medium text-ink mb-1.5">Catatan</label>
            <input
              id="transfer-catatan"
              type="text"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Misal: isi kas kecil"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-3 py-1.5 bg-accent text-white text-[13px] font-medium rounded-md hover:bg-accent-hover transition-colors disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
