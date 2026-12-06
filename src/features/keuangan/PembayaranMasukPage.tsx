"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAllPayments } from "@/hooks/usePayments";
import { useInvoices } from "@/hooks/useInvoices";
import { useProjects } from "@/hooks/useProjects";
import { useClients } from "@/hooks/useClients";
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/Pagination";
import { MobileCardList, MobileCard, MobileCardHeader, MobileCardRow } from "@/components/MobileCard";
import { formatIDR, formatDate } from "@/utils/format";
import { isDateInRange, groupSumByKey, sumAmounts } from "@/utils/reportCalculations";
import type { PaymentMethod } from "@/types/db";
import { StatCell, StatStrip } from "./StatStrip";

const METHOD_LABELS: Record<PaymentMethod, string> = {
  transfer: "Transfer",
  cash: "Tunai",
  check: "Cek",
};
const METHODS = Object.keys(METHOD_LABELS) as PaymentMethod[];

/**
 * Semua uang masuk dari pembayaran invoice, lintas proyek dan klien.
 * Pembayaran dicatat dan dihapus dari halaman detail invoice.
 */
export default function PembayaranMasukPage() {
  const router = useRouter();
  const { payments, loading } = useAllPayments();
  const { allInvoices } = useInvoices();
  const { projects } = useProjects();
  const { clients } = useClients();

  const [search, setSearch] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const rows = useMemo(() => {
    const invoiceMap = new Map(allInvoices.map((i) => [i.id, i]));
    const projectMap = new Map(projects.map((p) => [p.id, p]));
    const clientMap = new Map(clients.map((c) => [c.id, c]));
    return payments.map((p) => {
      const invoice = invoiceMap.get(p.invoice_id);
      const project = invoice?.project_id ? projectMap.get(invoice.project_id) : undefined;
      const clientId = invoice?.client_id ?? project?.client_id;
      const client = clientId ? clientMap.get(clientId) : undefined;
      return { payment: p, invoice, project, client };
    });
  }, [payments, allInvoices, projects, clients]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(({ payment, invoice, project, client }) => {
      if (method && payment.payment_method !== method) return false;
      if ((dateFrom || dateTo) && !isDateInRange(payment.payment_date, dateFrom || "0000-01-01", dateTo || "9999-12-31")) return false;
      if (q) {
        const haystack = [invoice?.invoice_number, project?.name, client?.name, payment.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, method, dateFrom, dateTo]);

  const total = sumAmounts(filtered.map((r) => r.payment));
  const byMethod = groupSumByKey(filtered, (r) => r.payment.payment_method, (r) => r.payment.amount);
  const hasFilter = !!(search || method || dateFrom || dateTo);

  const { paged, page, goTo, pageSize, changePageSize, totalPages, from, to, total: totalCount } = usePagination(filtered);

  const emptyText = payments.length === 0
    ? "Belum ada pembayaran. Pembayaran dicatat dari halaman detail invoice."
    : "Tidak ada pembayaran yang cocok dengan filter.";

  const invoiceLink = (invoiceId: string, number?: string) =>
    number ? (
      <Link href={`/invoices/${invoiceId}`} className="font-medium text-ink hover:underline whitespace-nowrap">{number}</Link>
    ) : (
      <span className="text-faint">—</span>
    );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Pembayaran Masuk</h1>
        <p className="text-sm text-muted mt-0.5">
          Semua pembayaran dari klien. Untuk mencatat atau menghapus pembayaran, buka invoice-nya.
        </p>
      </div>

      <StatStrip>
        <StatCell label="Total diterima" value={formatIDR(total)} sub={`${filtered.length} pembayaran`} valueClass="text-success" />
        {METHODS.map((m) => (
          <StatCell
            key={m}
            label={METHOD_LABELS[m]}
            value={formatIDR(byMethod[m] ?? 0)}
            sub={total > 0 ? `${Math.round(((byMethod[m] ?? 0) / total) * 100)}% dari total` : "—"}
          />
        ))}
      </StatStrip>

      {/* Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="pembayaran-cari" className="sr-only">Cari</label>
        <input
          id="pembayaran-cari"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari invoice, klien, proyek…"
          className="border border-line rounded-md px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/25 w-full sm:w-56"
        />
        <label htmlFor="pembayaran-metode" className="sr-only">Metode</label>
        <select
          id="pembayaran-metode"
          value={method}
          onChange={(e) => setMethod(e.target.value as PaymentMethod | "")}
          className="border border-line rounded-md px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/25"
        >
          <option value="">Semua metode</option>
          {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABELS[m]}</option>)}
        </select>
        <div className="flex items-center gap-1.5">
          <label htmlFor="pembayaran-dari" className="text-xs text-muted">Dari</label>
          <input
            id="pembayaran-dari"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="text-xs border border-line rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
          <label htmlFor="pembayaran-sampai" className="text-xs text-muted">Sampai</label>
          <input
            id="pembayaran-sampai"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="text-xs border border-line rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>
        {hasFilter && (
          <button
            onClick={() => { setSearch(""); setMethod(""); setDateFrom(""); setDateTo(""); }}
            className="text-xs text-faint hover:text-muted underline"
          >
            Reset
          </button>
        )}
      </div>

      {/* Tabel (desktop) */}
      <div className="hidden sm:block bg-white rounded-md border border-line overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-faint">Memuat data...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-faint">{emptyText}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface">
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Tanggal</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Invoice</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Proyek / Klien</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Metode</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden lg:table-cell">Catatan</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted">Jumlah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.map(({ payment, invoice, project, client }) => (
                  <tr key={payment.id} className="hover:bg-hover transition-colors">
                    <td className="px-3 py-2 text-ink whitespace-nowrap">{formatDate(payment.payment_date)}</td>
                    <td className="px-3 py-2">{invoiceLink(payment.invoice_id, invoice?.invoice_number)}</td>
                    <td className="px-3 py-2 text-muted">
                      {project ? (
                        <>
                          <span className="font-medium text-ink">{project.name}</span>
                          {client && <span className="text-faint text-xs ml-1">· {client.name}</span>}
                        </>
                      ) : (client?.name ?? "—")}
                    </td>
                    <td className="px-3 py-2 text-muted">{METHOD_LABELS[payment.payment_method] ?? payment.payment_method}</td>
                    <td className="px-3 py-2 text-muted hidden lg:table-cell max-w-[220px] truncate">{payment.notes || "—"}</td>
                    <td className="px-3 py-2 text-right font-medium text-success whitespace-nowrap">{formatIDR(payment.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-surface">
                  <td colSpan={4} className="px-3 py-2 text-xs font-semibold text-ink">Total</td>
                  <td className="hidden lg:table-cell" />
                  <td className="px-3 py-2 text-right text-xs font-semibold text-success whitespace-nowrap">{formatIDR(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          totalPages={totalPages}
          from={from}
          to={to}
          total={totalCount}
          pageSize={pageSize}
          onPageChange={goTo}
          onPageSizeChange={changePageSize}
        />
      </div>

      {/* Kartu (mobile) */}
      <div className="sm:hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-faint bg-white rounded-lg border border-line">Memuat data...</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-faint bg-white rounded-lg border border-line">{emptyText}</div>
        ) : (
          <>
            <MobileCardList>
              {paged.map(({ payment, invoice, project, client }) => (
                <MobileCard key={payment.id} onClick={() => router.push(`/invoices/${payment.invoice_id}`)}>
                  <MobileCardHeader
                    title={formatIDR(payment.amount)}
                    subtitle={<span className="text-xs text-faint">{formatDate(payment.payment_date)} · {METHOD_LABELS[payment.payment_method] ?? payment.payment_method}</span>}
                  />
                  <MobileCardRow label="Invoice">{invoice?.invoice_number ?? "—"}</MobileCardRow>
                  <MobileCardRow label="Proyek">{project?.name ?? "—"}</MobileCardRow>
                  <MobileCardRow label="Klien">{client?.name ?? "—"}</MobileCardRow>
                  {payment.notes && <MobileCardRow label="Catatan">{payment.notes}</MobileCardRow>}
                </MobileCard>
              ))}
            </MobileCardList>
            <div className="mt-3 bg-white rounded-lg border border-line overflow-hidden">
              <Pagination
                page={page}
                totalPages={totalPages}
                from={from}
                to={to}
                total={totalCount}
                pageSize={pageSize}
                onPageChange={goTo}
                onPageSizeChange={changePageSize}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
