"use client";
import { useState, type FormEvent } from "react";
import type { CashAccount, CashAccountType } from "@/types/db";
import { addCashAccount, updateCashAccount } from "@/services/cashAccounts";
import { DialogA11y } from "@/components/DialogA11y";
import { NumberInput } from "@/components/NumberInput";
import { useToast } from "@/components/Toast";
import { toLocalDateKey } from "@/utils/reportCalculations";

const inputClass =
  "w-full px-3 py-2 border border-line-strong rounded-md text-sm text-ink bg-white outline-none focus:ring-2 focus:ring-accent/25";

/** Tambah / ubah akun kas atau bank beserta saldo awalnya. */
export function AccountFormModal({
  account,
  onSaved,
  onClose,
}: {
  account?: CashAccount | null;
  onSaved: () => void | Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  const isEdit = !!account;
  const [form, setForm] = useState({
    name: account?.name ?? "",
    type: (account?.type ?? "bank") as CashAccountType,
    opening_balance: account ? String(account.opening_balance) : "",
    opening_date: account?.opening_date?.slice(0, 10) ?? toLocalDateKey(new Date()),
    is_default: account?.is_default ?? false,
    notes: account?.notes ?? "",
  });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { toast("Nama akun wajib diisi", "warning"); return; }
    const payload = {
      name: form.name,
      type: form.type,
      opening_balance: parseFloat(form.opening_balance) || 0,
      opening_date: form.opening_date,
      is_default: form.is_default,
      notes: form.notes.trim() || null,
    };
    setSaving(true);
    try {
      if (isEdit && account) {
        await updateCashAccount(account.id, payload);
      } else {
        await addCashAccount({ ...payload, is_active: true });
      }
      toast(isEdit ? "Akun diperbarui" : "Akun ditambahkan", "success");
      await onSaved();
    } catch (err: unknown) {
      toast(`Gagal menyimpan akun: ${(err as Error).message}`, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-form-title"
        className="bg-white rounded-lg border border-line shadow-2xl w-full max-w-md p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} />
        <h2 id="account-form-title" className="text-base font-semibold text-ink mb-5">
          {isEdit ? "Edit Akun" : "Tambah Akun Kas/Bank"}
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="account-form-nama" className="block text-xs font-medium text-ink mb-1.5">Nama akun *</label>
            <input
              id="account-form-nama"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Misal: BCA Operasional, Kas Kecil"
              className={inputClass}
              required
            />
          </div>
          <div>
            <label htmlFor="account-form-jenis" className="block text-xs font-medium text-ink mb-1.5">Jenis</label>
            <select
              id="account-form-jenis"
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as CashAccountType }))}
              className={inputClass}
            >
              <option value="bank">Rekening bank</option>
              <option value="cash">Kas tunai</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="account-form-saldo-awal" className="block text-xs font-medium text-ink mb-1.5">Saldo awal (Rp)</label>
              <NumberInput
                id="account-form-saldo-awal"
                value={form.opening_balance}
                onValueChange={(v) => setForm((f) => ({ ...f, opening_balance: v }))}
                placeholder="0"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="account-form-tanggal-saldo" className="block text-xs font-medium text-ink mb-1.5">Per tanggal</label>
              <input
                id="account-form-tanggal-saldo"
                type="date"
                value={form.opening_date}
                onChange={(e) => setForm((f) => ({ ...f, opening_date: e.target.value }))}
                className={inputClass}
                required
              />
            </div>
          </div>
          <p className="text-xs text-faint -mt-2">
            Isi sesuai saldo rekening/kas di awal tanggal itu. Transaksi sebelum tanggal ini dianggap sudah termasuk di saldo awal.
          </p>
          <label className="flex items-center gap-2 text-[13px] text-ink">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
            />
            Jadikan akun default (terpilih otomatis di form)
          </label>
          <div>
            <label htmlFor="account-form-catatan" className="block text-xs font-medium text-ink mb-1.5">Catatan</label>
            <input
              id="account-form-catatan"
              type="text"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Opsional"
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
              {saving ? "Menyimpan..." : isEdit ? "Simpan" : "Tambah Akun"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
