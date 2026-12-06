"use client";
import type { CashAccount } from "@/types/db";

/**
 * Pilihan akun kas/bank di form pembayaran dan pengeluaran.
 * Tidak menampilkan apa-apa kalau belum ada akun aktif, supaya form lama tetap bisa dipakai.
 */
export function AccountSelect({
  id,
  label,
  value,
  onChange,
  accounts,
  className = "w-full px-3 py-2 border border-line-strong rounded-md text-sm text-ink bg-white outline-none focus:ring-2 focus:ring-accent/25",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (accountId: string) => void;
  accounts: Pick<CashAccount, "id" | "name" | "is_active">[];
  className?: string;
}) {
  const active = accounts.filter((a) => a.is_active);
  if (active.length === 0) return null;
  // Akun yang sudah nonaktif tetap tampil kalau sedang terpilih (data lama).
  const current = accounts.find((a) => a.id === value && !a.is_active);

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-ink mb-1.5">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={className}>
        <option value="">— Belum ditentukan —</option>
        {active.map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
        {current && <option value={current.id}>{current.name} (nonaktif)</option>}
      </select>
    </div>
  );
}
