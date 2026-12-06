"use client";
import { useMemo, useState } from "react";
import { useCashAccounts, useCashTransfers } from "@/hooks/useCashAccounts";
import { useAllPayments } from "@/hooks/usePayments";
import { useAllExpenses } from "@/hooks/useExpenses";
import { useGeneralExpenses } from "@/hooks/useGeneralExpenses";
import { useInvoices } from "@/hooks/useInvoices";
import { useProjects } from "@/hooks/useProjects";
import { useClients } from "@/hooks/useClients";
import { useToast } from "@/components/Toast";
import { useConfirm } from "@/components/ConfirmProvider";
import { ActionDropdown, type ActionMenuItem } from "@/components/ActionDropdown";
import { formatIDR, formatDate } from "@/utils/format";
import {
  computeAccountBalance,
  computeAccountLedger,
  summarizeUnassigned,
  type AccountSources,
} from "@/utils/cashAccountCalculations";
import { assignUnassignedToAccount, deleteCashAccount, deleteCashTransfer, updateCashAccount } from "@/services/cashAccounts";
import type { CashAccount } from "@/types/db";
import { mutate } from "swr";
import { StatCell, StatStrip } from "./StatStrip";
import { AccountFormModal } from "./AccountFormModal";
import { TransferFormModal } from "./TransferFormModal";

const TYPE_LABELS: Record<CashAccount["type"], string> = { bank: "Bank", cash: "Kas tunai" };

const icon = (d: string) => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} /></svg>
);
const EDIT_ICON = icon("M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z");
const STAR_ICON = icon("M11.48 3.5a.56.56 0 011.04 0l2.12 5.11 5.52.44c.5.04.7.66.32.99l-4.2 3.6 1.28 5.38a.56.56 0 01-.84.61L12 16.73l-4.72 2.9a.56.56 0 01-.84-.61l1.28-5.38-4.2-3.6a.56.56 0 01.32-.99l5.52-.44 2.12-5.11z");
const POWER_ICON = icon("M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636");
const TRASH_ICON = icon("M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16");

const secondaryBtn =
  "px-2.5 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors disabled:opacity-50";
const primaryBtn =
  "px-2.5 py-1.5 bg-accent text-white text-[13px] font-medium rounded-md hover:bg-accent-hover transition-colors disabled:opacity-50";

/** Akun kas & bank: saldo per akun, mutasi dengan saldo berjalan, dan pindah dana antar akun. */
export default function KasBankPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { accounts, activeAccounts, defaultId, loading, error: accountsError, refetch: refetchAccounts } = useCashAccounts();
  const { transfers, refetch: refetchTransfers } = useCashTransfers();
  const { payments } = useAllPayments();
  const { expenses: projectExpenses } = useAllExpenses();
  const { expenses: generalExpenses } = useGeneralExpenses();
  const { allInvoices } = useInvoices();
  const { projects } = useProjects();
  const { clients } = useClients();

  const [formAccount, setFormAccount] = useState<CashAccount | null | undefined>(undefined);
  const [showTransfer, setShowTransfer] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [assigning, setAssigning] = useState(false);

  const src: AccountSources = useMemo(
    () => ({
      payments: payments ?? [],
      projectExpenses: projectExpenses ?? [],
      generalExpenses: generalExpenses ?? [],
      invoices: allInvoices ?? [],
      projects: projects ?? [],
      clients: clients ?? [],
      transfers: transfers ?? [],
      accounts,
    }),
    [payments, projectExpenses, generalExpenses, allInvoices, projects, clients, transfers, accounts]
  );

  const balances = useMemo(
    () => new Map(accounts.map((a) => [a.id, computeAccountBalance(a, src)])),
    [accounts, src]
  );
  const totalBalance = activeAccounts.reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);
  const unassigned = useMemo(() => summarizeUnassigned(src), [src]);

  const selected = accounts.find((a) => a.id === selectedId) ?? accounts.find((a) => a.id === defaultId) ?? activeAccounts[0] ?? accounts[0];
  const ledger = useMemo(
    () => (selected ? computeAccountLedger(selected, src, dateFrom || undefined, dateTo || undefined) : null),
    [selected, src, dateFrom, dateTo]
  );
  const defaultAccount = accounts.find((a) => a.id === defaultId);

  async function refreshAll() {
    await Promise.all([
      refetchAccounts(),
      refetchTransfers(),
      // Transaksi lama yang baru dimasukkan ke akun.
      mutate((key) => typeof key === "string" && /payments|expenses/i.test(key)),
    ]);
  }

  async function runAction(fn: () => Promise<unknown>, success: string) {
    try {
      await fn();
      toast(success, "success");
      await refreshAll();
    } catch (err: unknown) {
      toast((err as Error).message, "error");
    }
  }

  async function handleDelete(a: CashAccount) {
    const ok = await confirm({
      title: `Hapus akun ${a.name}?`,
      description: "Akun yang sudah dipakai transaksi tidak bisa dihapus. Nonaktifkan saja kalau tidak dipakai lagi.",
    });
    if (ok) await runAction(() => deleteCashAccount(a.id), "Akun dihapus");
  }

  async function handleAssignAll() {
    if (!defaultAccount) return;
    const ok = await confirm({
      title: `Masukkan ${unassigned.count} transaksi ke ${defaultAccount.name}?`,
      description: "Semua pembayaran dan pengeluaran yang belum punya akun akan dicatat di akun ini. Setelahnya masih bisa diubah satu per satu dari form-nya.",
      confirmLabel: "Masukkan semua",
    });
    if (!ok) return;
    setAssigning(true);
    await runAction(() => assignUnassignedToAccount(defaultAccount.id), "Transaksi dimasukkan ke akun");
    setAssigning(false);
  }

  async function handleDeleteTransfer(id: string) {
    const ok = await confirm({ title: "Hapus pindah dana ini?", description: "Saldo kedua akun akan dihitung ulang." });
    if (ok) await runAction(() => deleteCashTransfer(id), "Pindah dana dihapus");
  }

  const accountActions = (a: CashAccount): ActionMenuItem[] => [
    { key: "edit", label: "Edit", icon: EDIT_ICON, onClick: () => setFormAccount(a) },
    ...(a.is_active && !a.is_default
      ? [{ key: "default", label: "Jadikan default", icon: STAR_ICON, onClick: () => runAction(() => updateCashAccount(a.id, { is_default: true }), `${a.name} jadi akun default`) }]
      : []),
    a.is_active
      ? { key: "deactivate", label: "Nonaktifkan", icon: POWER_ICON, onClick: () => runAction(() => updateCashAccount(a.id, { is_active: false }), `${a.name} dinonaktifkan`) }
      : { key: "activate", label: "Aktifkan lagi", icon: POWER_ICON, onClick: () => runAction(() => updateCashAccount(a.id, { is_active: true }), `${a.name} aktif lagi`) },
    { key: "delete", label: "Hapus", icon: TRASH_ICON, danger: true, onClick: () => handleDelete(a) },
  ];

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Kas &amp; Bank</h1>
        <p className="text-sm text-muted mt-0.5">Saldo tiap rekening dan kas, mutasi, dan pindah dana antar akun</p>
      </div>
      {accounts.length > 0 && (
        <div className="flex gap-2">
          <button onClick={() => setShowTransfer(true)} disabled={activeAccounts.length < 2} className={secondaryBtn}
            title={activeAccounts.length < 2 ? "Butuh minimal 2 akun aktif" : undefined}>
            Pindah Dana
          </button>
          <button onClick={() => setFormAccount(null)} className={primaryBtn}>Tambah Akun</button>
        </div>
      )}
    </div>
  );

  const modals = (
    <>
      {formAccount !== undefined && (
        <AccountFormModal
          account={formAccount}
          onClose={() => setFormAccount(undefined)}
          onSaved={async () => { setFormAccount(undefined); await refreshAll(); }}
        />
      )}
      {showTransfer && (
        <TransferFormModal
          accounts={accounts}
          defaultFromId={selected?.is_active ? selected.id : undefined}
          onClose={() => setShowTransfer(false)}
          onSaved={async () => { setShowTransfer(false); await refreshAll(); }}
        />
      )}
    </>
  );

  // Saat gagal, SWR mencoba ulang dan `loading` kembali true: jangan kembali ke layar memuat.
  if (loading && accounts.length === 0 && !accountsError) {
    return (
      <div className="space-y-4">
        {header}
        <div className="p-10 text-center text-sm text-faint bg-white rounded-md border border-line">Memuat data...</div>
        {modals}
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="space-y-4">
        {header}
        <div className="bg-white rounded-md border border-line p-8 text-center space-y-3">
          <p className="text-sm font-medium text-ink">Belum ada akun kas atau bank</p>
          <p className="text-[13px] text-muted max-w-md mx-auto">
            Tambahkan rekening bank dan kas tunai beserta saldo awalnya. Setelah itu setiap pembayaran dan pengeluaran bisa dicatat masuk/keluar dari akun mana, dan saldo dihitung otomatis.
          </p>
          <button onClick={() => setFormAccount(null)} className={primaryBtn}>Tambah Akun Pertama</button>
        </div>
        {modals}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}

      <StatStrip>
        <StatCell label="Total saldo" value={formatIDR(totalBalance)} sub={`${activeAccounts.length} akun aktif`} valueClass={totalBalance < 0 ? "text-danger" : "text-ink"} />
        {activeAccounts.map((a) => {
          const bal = balances.get(a.id) ?? 0;
          return <StatCell key={a.id} label={a.name} value={formatIDR(bal)} sub={TYPE_LABELS[a.type] + (a.is_default ? " · default" : "")} valueClass={bal < 0 ? "text-danger" : "text-ink"} />;
        })}
      </StatStrip>

      {unassigned.count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-warning-soft border border-line rounded-md px-4 py-3">
          <p className="text-[13px] text-ink">
            <span className="font-medium">{unassigned.count} transaksi belum punya akun</span>
            <span className="text-muted"> · masuk {formatIDR(unassigned.inflow)}, keluar {formatIDR(unassigned.outflow)}. Belum dihitung di saldo mana pun.</span>
          </p>
          {defaultAccount ? (
            <button onClick={handleAssignAll} disabled={assigning} className={secondaryBtn}>
              {assigning ? "Memproses..." : `Masukkan semua ke ${defaultAccount.name}`}
            </button>
          ) : (
            <span className="text-xs text-muted">Pilih akun default dulu untuk memasukkan semuanya sekaligus.</span>
          )}
        </div>
      )}

      {/* Daftar akun */}
      <section className="space-y-1.5">
        <h2 className="text-xs font-medium text-muted">Akun</h2>
        <div className="bg-white rounded-md border border-line overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line bg-surface">
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Nama</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Jenis</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden sm:table-cell">Saldo awal</th>
                <th className="text-right px-3 py-2 text-xs font-medium text-muted">Saldo sekarang</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {accounts.map((a) => {
                const bal = balances.get(a.id) ?? 0;
                return (
                  <tr key={a.id} className={`hover:bg-hover transition-colors ${a.is_active ? "" : "text-faint"}`}>
                    <td className="px-3 py-2">
                      <button onClick={() => setSelectedId(a.id)} className={`font-medium hover:underline ${a.is_active ? "text-ink" : "text-faint"}`}>
                        {a.name}
                      </button>
                      {a.is_default && <span className="ml-2 text-xs text-accent">default</span>}
                      {!a.is_active && <span className="ml-2 text-xs text-faint">nonaktif</span>}
                    </td>
                    <td className="px-3 py-2 text-muted">{TYPE_LABELS[a.type]}</td>
                    <td className="px-3 py-2 text-muted hidden sm:table-cell whitespace-nowrap">
                      {formatIDR(a.opening_balance)} <span className="text-faint text-xs">per {formatDate(a.opening_date)}</span>
                    </td>
                    <td className={`px-3 py-2 text-right font-mono whitespace-nowrap ${bal < 0 ? "text-danger" : "text-ink"}`}>{formatIDR(bal)}</td>
                    <td className="px-2 py-1 text-right"><ActionDropdown items={accountActions(a)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mutasi */}
      {selected && ledger && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xs font-medium text-muted mr-1">Mutasi</h2>
            <label htmlFor="kas-akun" className="sr-only">Akun</label>
            <select
              id="kas-akun"
              value={selected.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="border border-line rounded-md px-3 py-1.5 text-[13px] bg-white focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.is_active ? "" : " (nonaktif)"}</option>)}
            </select>
            <label htmlFor="kas-dari" className="text-xs text-muted">Dari</label>
            <input id="kas-dari" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              className="text-xs border border-line rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/25" />
            <label htmlFor="kas-sampai" className="text-xs text-muted">Sampai</label>
            <input id="kas-sampai" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              className="text-xs border border-line rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/25" />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-xs text-faint hover:text-muted underline">Reset</button>
            )}
          </div>

          <StatStrip>
            <StatCell label={`Saldo per ${formatDate(ledger.periodStart)}`} value={formatIDR(ledger.openingBalance)} />
            <StatCell label="Masuk" value={formatIDR(ledger.totalIn)} valueClass="text-success" />
            <StatCell label="Keluar" value={formatIDR(ledger.totalOut)} valueClass="text-danger" />
            <StatCell label="Saldo akhir" value={formatIDR(ledger.closingBalance)} valueClass={ledger.closingBalance < 0 ? "text-danger" : "text-ink"} />
          </StatStrip>

          {ledger.beforeOpeningCount > 0 && (
            <p className="text-xs text-muted">
              {ledger.beforeOpeningCount} transaksi bertanggal sebelum {formatDate(selected.opening_date)} tidak dihitung, karena dianggap sudah termasuk di saldo awal.
            </p>
          )}

          <div className="bg-white rounded-md border border-line overflow-x-auto">
            {ledger.rows.length === 0 ? (
              <div className="p-10 text-center text-sm text-faint">Belum ada mutasi di periode ini.</div>
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-surface">
                    <th className="text-left px-3 py-2 text-xs font-medium text-muted">Tanggal</th>
                    <th className="text-left px-3 py-2 text-xs font-medium text-muted">Keterangan</th>
                    <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden md:table-cell">Referensi</th>
                    <th className="text-right px-3 py-2 text-xs font-medium text-muted">Masuk</th>
                    <th className="text-right px-3 py-2 text-xs font-medium text-muted">Keluar</th>
                    <th className="text-right px-3 py-2 text-xs font-medium text-muted">Saldo</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {ledger.rows.map((r) => (
                    <tr key={`${r.kind}-${r.id}`} className="hover:bg-hover transition-colors">
                      <td className="px-3 py-2 text-ink whitespace-nowrap">{formatDate(r.date)}</td>
                      <td className="px-3 py-2 text-ink">{r.desc}</td>
                      <td className="px-3 py-2 text-muted hidden md:table-cell max-w-[220px] truncate">{r.ref}</td>
                      <td className="px-3 py-2 text-right font-mono text-success whitespace-nowrap">{r.isInflow ? formatIDR(r.amount) : "—"}</td>
                      <td className="px-3 py-2 text-right font-mono text-danger whitespace-nowrap">{r.isInflow ? "—" : formatIDR(r.amount)}</td>
                      <td className={`px-3 py-2 text-right font-mono whitespace-nowrap ${r.balance < 0 ? "text-danger" : "text-ink"}`}>{formatIDR(r.balance)}</td>
                      <td className="px-2 py-1 text-right">
                        {(r.kind === "transfer-masuk" || r.kind === "transfer-keluar") && (
                          <ActionDropdown items={[{ key: "delete", label: "Hapus pindah dana", icon: TRASH_ICON, danger: true, onClick: () => handleDeleteTransfer(r.id) }]} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {modals}
    </div>
  );
}
