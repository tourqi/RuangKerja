"use client";
import { useMemo } from "react";
import Link from "next/link";
import { useCashAccounts, useCashTransfers } from "@/hooks/useCashAccounts";
import { useAllPayments } from "@/hooks/usePayments";
import { useAllExpenses } from "@/hooks/useExpenses";
import { useGeneralExpenses } from "@/hooks/useGeneralExpenses";
import { useInvoices } from "@/hooks/useInvoices";
import { useProjects } from "@/hooks/useProjects";
import { useClients } from "@/hooks/useClients";
import { formatIDR, formatDate } from "@/utils/format";
import { buildCashFlowRows, summarizeCashFlow, currentMonthRange, toLocalDateKey } from "@/utils/reportCalculations";
import { computeAccountBalance, summarizeUnassigned, type AccountSources } from "@/utils/cashAccountCalculations";
import { buildReceivables, summarizeAging } from "@/utils/receivableAging";
import { StatCell, StatStrip } from "./StatStrip";

const MONTH_LABEL = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" });

/** Halaman awal Keuangan: posisi kas, piutang, dan arus kas bulan ini dalam satu layar. */
export default function RingkasanKeuanganPage() {
  const { accounts, activeAccounts } = useCashAccounts();
  const { transfers } = useCashTransfers();
  const { payments } = useAllPayments();
  const { expenses: projectExpenses } = useAllExpenses();
  const { expenses: generalExpenses } = useGeneralExpenses();
  const { invoices, allInvoices } = useInvoices();
  const { projects } = useProjects();
  const { clients } = useClients();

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

  const balances = activeAccounts.map((a) => ({ account: a, balance: computeAccountBalance(a, src) }));
  const totalBalance = balances.reduce((s, b) => s + b.balance, 0);
  const unassigned = summarizeUnassigned(src);

  // Piutang: sama dengan halaman Piutang (invoice terkirim, belum lunas, tidak dibatalkan).
  const today = toLocalDateKey(new Date());
  const receivables = buildReceivables(invoices ?? [], { clients: clients ?? [], projects: projects ?? [] }, today);
  const aging = summarizeAging(receivables);
  const overdue = receivables.filter((r) => r.daysLate > 0);

  const { from, to } = currentMonthRange();
  const month = summarizeCashFlow(buildCashFlowRows(src, from, to));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Ringkasan Keuangan</h1>
        <p className="text-sm text-muted mt-0.5">Posisi kas, tagihan yang belum dibayar, dan arus kas bulan ini</p>
      </div>

      {accounts.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-accent-soft border border-line rounded-md px-4 py-3">
          <p className="text-[13px] text-ink">Belum ada akun kas atau bank. Tambahkan akun beserta saldo awalnya supaya saldo bisa dihitung.</p>
          <Link href="/keuangan/kas" className="px-2.5 py-1.5 bg-accent text-white text-[13px] font-medium rounded-md hover:bg-accent-hover transition-colors">
            Atur Kas &amp; Bank
          </Link>
        </div>
      ) : (
        <StatStrip title="Saldo kas & bank">
          <StatCell label="Total saldo" value={formatIDR(totalBalance)} sub={`${activeAccounts.length} akun aktif`} valueClass={totalBalance < 0 ? "text-danger" : "text-ink"} />
          {balances.map(({ account, balance }) => (
            <StatCell key={account.id} label={account.name} value={formatIDR(balance)} valueClass={balance < 0 ? "text-danger" : "text-ink"} />
          ))}
        </StatStrip>
      )}

      {accounts.length > 0 && unassigned.count > 0 && (
        <p className="text-[13px] text-muted">
          <span className="text-warning font-medium">{unassigned.count} transaksi belum punya akun</span>, jadi belum masuk saldo.{" "}
          <Link href="/keuangan/kas" className="text-accent hover:underline">Atur di Kas &amp; Bank</Link>
        </p>
      )}

      <StatStrip title={`Arus kas ${MONTH_LABEL.format(new Date())}`}>
        <StatCell label="Masuk" value={formatIDR(month.totalMasuk)} sub={`${month.count.masuk} pembayaran`} valueClass="text-success" />
        <StatCell label="Keluar" value={formatIDR(month.totalKeluar)} sub={`Project ${formatIDR(month.totalKeluarProject)} · Umum ${formatIDR(month.totalKeluarUmum)}`} valueClass="text-danger" />
        <StatCell label="Bersih" value={formatIDR(month.arusBersih)} valueClass={month.arusBersih < 0 ? "text-danger" : "text-success"} />
      </StatStrip>

      <StatStrip title="Piutang">
        <StatCell label="Belum dibayar" value={formatIDR(aging.total)} sub={`${aging.count} invoice`} />
        <StatCell label="Lewat jatuh tempo" value={formatIDR(aging.overdueTotal)} sub={`${overdue.length} invoice`} valueClass={overdue.length > 0 ? "text-danger" : "text-ink"} />
      </StatStrip>

      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-medium text-muted">Invoice lewat jatuh tempo</h2>
          <Link href="/keuangan/piutang" className="text-xs text-accent hover:underline">Lihat piutang &amp; kirim pengingat</Link>
        </div>
        <div className="bg-white rounded-md border border-line overflow-x-auto">
          {overdue.length === 0 ? (
            <div className="p-6 text-center text-sm text-faint">Tidak ada invoice yang lewat jatuh tempo.</div>
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface">
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Invoice</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Klien</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Jatuh tempo</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted">Sisa tagihan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {overdue.slice(0, 8).map(({ invoice: i, client, daysLate, remaining }) => (
                  <tr key={i.id} className="hover:bg-hover transition-colors">
                    <td className="px-3 py-2">
                      <Link href={`/invoices/${i.id}`} className="font-medium text-ink hover:underline whitespace-nowrap">{i.invoice_number}</Link>
                    </td>
                    <td className="px-3 py-2 text-muted">{client?.name ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="text-ink">{i.due_date ? formatDate(i.due_date) : "—"}</span>
                      <span className="text-danger text-xs ml-1.5">telat {daysLate} hari</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-ink whitespace-nowrap">{formatIDR(remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {overdue.length > 8 && (
            <p className="px-3 py-2 text-xs text-faint border-t border-line">dan {overdue.length - 8} invoice lainnya</p>
          )}
        </div>
      </section>
    </div>
  );
}
