"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useInvoices } from "@/hooks/useInvoices";
import { useClients } from "@/hooks/useClients";
import { useProjects } from "@/hooks/useProjects";
import { useLeads } from "@/hooks/useLeads";
import { useInvoiceReminders } from "@/hooks/useInvoiceReminders";
import { useToast } from "@/components/Toast";
import { WhatsAppIcon } from "@/components/WhatsAppLink";
import { MobileCardList, MobileCard, MobileCardHeader, MobileCardRow } from "@/components/MobileCard";
import { formatIDR, formatDate } from "@/utils/format";
import { toLocalDateKey } from "@/utils/reportCalculations";
import {
  AGING_BUCKETS,
  buildReceivables,
  summarizeAging,
  type AgingBucket,
  type ReceivableRow,
} from "@/utils/receivableAging";
import { exportExcel } from "@/utils/exportExcel";
import { StatCell, StatStrip } from "./StatStrip";
import { ReminderModal } from "./ReminderModal";

const BUCKET_TEXT: Record<AgingBucket, string> = {
  belum: "text-muted",
  "1-30": "text-ink",
  "31-60": "text-warning",
  "61-90": "text-danger",
  "90+": "text-danger",
};

function lateLabel(r: ReceivableRow) {
  if (!r.invoice.due_date) return "Tanpa jatuh tempo";
  return r.daysLate > 0 ? `Telat ${r.daysLate} hari` : "Belum jatuh tempo";
}

/** Daftar tagihan yang belum dibayar, dikelompokkan menurut umur, dengan pengingat WhatsApp. */
export default function PiutangPage() {
  const toast = useToast();
  const { invoices, loading } = useInvoices();
  const { clients } = useClients();
  const { projects } = useProjects();
  const { leads } = useLeads();
  const { lastReminders, refetch: refetchReminders } = useInvoiceReminders();

  const [bucket, setBucket] = useState<AgingBucket | "" | "telat">("");
  const [search, setSearch] = useState("");
  const [reminding, setReminding] = useState<ReceivableRow | null>(null);
  const [exporting, setExporting] = useState(false);

  const today = toLocalDateKey(new Date());
  const rows = useMemo(
    () => buildReceivables(invoices ?? [], { clients: clients ?? [], projects: projects ?? [], leads: leads ?? [] }, today),
    [invoices, clients, projects, leads, today]
  );
  const summary = summarizeAging(rows);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (bucket === "telat" && r.daysLate <= 0) return false;
      if (bucket && bucket !== "telat" && r.bucket !== bucket) return false;
      if (q) {
        const hay = [r.invoice.invoice_number, r.client?.name, r.project?.name].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, bucket, search]);
  const filteredTotal = filtered.reduce((s, r) => s + r.remaining, 0);

  async function handleExport() {
    setExporting(true);
    try {
      await exportExcel(`piutang_${today}`, [
        {
          name: "Piutang",
          title: ["Piutang (tagihan belum dibayar)", `Per ${formatDate(today)}`],
          totalRow: true,
          rows: filtered,
          columns: [
            { header: "Invoice", value: (r: ReceivableRow) => r.invoice.invoice_number, width: 18 },
            { header: "Klien", value: (r: ReceivableRow) => r.client?.name ?? "", width: 24 },
            { header: "Proyek", value: (r: ReceivableRow) => r.project?.name ?? "", width: 24 },
            { header: "Tgl invoice", value: (r: ReceivableRow) => r.invoice.invoice_date, type: "date" },
            { header: "Jatuh tempo", value: (r: ReceivableRow) => r.invoice.due_date, type: "date" },
            { header: "Hari telat", value: (r: ReceivableRow) => r.daysLate, type: "number", width: 10 },
            { header: "Umur", value: (r: ReceivableRow) => AGING_BUCKETS.find((b) => b.key === r.bucket)?.label, width: 18 },
            { header: "Total invoice", value: (r: ReceivableRow) => r.invoice.total_amount, type: "money" },
            { header: "Sudah dibayar", value: (r: ReceivableRow) => r.invoice.paid_amount, type: "money" },
            { header: "Sisa tagihan", value: (r: ReceivableRow) => r.remaining, type: "money" },
            { header: "No. HP klien", value: (r: ReceivableRow) => r.client?.phone ?? "", width: 16 },
          ],
        },
      ]);
    } catch (err: unknown) {
      toast(`Gagal membuat file Excel: ${(err as Error).message}`, "error");
    } finally {
      setExporting(false);
    }
  }

  const lastReminder = (r: ReceivableRow) => {
    const at = lastReminders[r.invoice.id];
    return at ? formatDate(toLocalDateKey(new Date(at))) : "—";
  };

  const emptyText = rows.length === 0 ? "Tidak ada tagihan yang belum dibayar." : "Tidak ada tagihan yang cocok dengan filter.";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Piutang</h1>
          <p className="text-sm text-muted mt-0.5">Invoice terkirim yang belum lunas, dikelompokkan menurut lama telatnya</p>
        </div>
        <button
          onClick={handleExport}
          disabled={exporting || filtered.length === 0}
          className="px-2.5 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors disabled:opacity-50"
        >
          {exporting ? "Menyiapkan..." : "↓ Export Excel"}
        </button>
      </div>

      <StatStrip>
        <StatCell label="Total piutang" value={formatIDR(summary.total)} sub={`${summary.count} invoice`} />
        <StatCell
          label="Sudah lewat jatuh tempo"
          value={formatIDR(summary.overdueTotal)}
          sub={`${summary.overdueCount} invoice`}
          valueClass={summary.overdueCount > 0 ? "text-danger" : "text-ink"}
        />
      </StatStrip>

      <StatStrip title="Umur piutang">
        {AGING_BUCKETS.map((b) => (
          <StatCell
            key={b.key}
            label={b.label}
            value={formatIDR(summary.byBucket[b.key].total)}
            sub={`${summary.byBucket[b.key].count} invoice`}
            valueClass={summary.byBucket[b.key].count > 0 ? BUCKET_TEXT[b.key] : "text-ink"}
          />
        ))}
      </StatStrip>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="piutang-cari" className="sr-only">Cari</label>
        <input
          id="piutang-cari"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari invoice, klien, proyek…"
          className="border border-line rounded-md px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/25 w-full sm:w-56"
        />
        <label htmlFor="piutang-umur" className="sr-only">Umur</label>
        <select
          id="piutang-umur"
          value={bucket}
          onChange={(e) => setBucket(e.target.value as AgingBucket | "" | "telat")}
          className="border border-line rounded-md px-3 py-1.5 text-[13px] bg-white focus:outline-none focus:ring-2 focus:ring-accent/25"
        >
          <option value="">Semua umur</option>
          <option value="telat">Semua yang telat</option>
          {AGING_BUCKETS.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
        </select>
        {(search || bucket) && (
          <button onClick={() => { setSearch(""); setBucket(""); }} className="text-xs text-faint hover:text-muted underline">Reset</button>
        )}
      </div>

      {/* Tabel (desktop) */}
      <div className="hidden sm:block bg-white rounded-md border border-line overflow-x-auto">
        {loading && rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-faint">Memuat data...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-faint">{emptyText}</div>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line bg-surface">
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Invoice</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Klien / Proyek</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Jatuh tempo</th>
                <th className="text-right px-3 py-2 text-xs font-medium text-muted">Sisa tagihan</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden lg:table-cell">Terakhir diingatkan</th>
                <th className="text-right px-3 py-2 text-xs font-medium text-muted">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((r) => (
                <tr key={r.invoice.id} className="hover:bg-hover transition-colors">
                  <td className="px-3 py-2">
                    <Link href={`/invoices/${r.invoice.id}`} className="font-medium text-ink hover:underline whitespace-nowrap">{r.invoice.invoice_number}</Link>
                  </td>
                  <td className="px-3 py-2 text-muted">
                    <span className="font-medium text-ink">{r.client?.name ?? "—"}</span>
                    {r.project && <span className="text-faint text-xs ml-1">· {r.project.name}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="text-ink">{formatDate(r.invoice.due_date)}</span>
                    <span className={`text-xs ml-1.5 ${BUCKET_TEXT[r.bucket]}`}>{lateLabel(r)}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-ink whitespace-nowrap">{formatIDR(r.remaining)}</td>
                  <td className="px-3 py-2 text-muted hidden lg:table-cell whitespace-nowrap">{lastReminder(r)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => setReminding(r)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-line bg-white text-ink text-xs font-medium rounded-md hover:bg-hover transition-colors"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5 text-success" />
                      Ingatkan
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-surface">
                <td colSpan={3} className="px-3 py-2 text-xs font-semibold text-ink">Total ({filtered.length} invoice)</td>
                <td className="px-3 py-2 text-right text-xs font-semibold text-ink font-mono whitespace-nowrap">{formatIDR(filteredTotal)}</td>
                <td className="hidden lg:table-cell" />
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Kartu (mobile) */}
      <div className="sm:hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-faint bg-white rounded-lg border border-line">{loading ? "Memuat data..." : emptyText}</div>
        ) : (
          <MobileCardList>
            {filtered.map((r) => (
              <MobileCard key={r.invoice.id}>
                <MobileCardHeader
                  title={<Link href={`/invoices/${r.invoice.id}`} className="hover:underline">{r.invoice.invoice_number}</Link>}
                  subtitle={<span className={`text-xs ${BUCKET_TEXT[r.bucket]}`}>{lateLabel(r)}</span>}
                  actions={
                    <button
                      onClick={() => setReminding(r)}
                      aria-label={`Ingatkan ${r.invoice.invoice_number} lewat WhatsApp`}
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-line text-success hover:bg-hover"
                    >
                      <WhatsAppIcon className="w-4 h-4" />
                    </button>
                  }
                />
                <MobileCardRow label="Klien">{r.client?.name ?? "—"}</MobileCardRow>
                <MobileCardRow label="Jatuh tempo">{formatDate(r.invoice.due_date)}</MobileCardRow>
                <MobileCardRow label="Sisa">{formatIDR(r.remaining)}</MobileCardRow>
                <MobileCardRow label="Diingatkan">{lastReminder(r)}</MobileCardRow>
              </MobileCard>
            ))}
          </MobileCardList>
        )}
      </div>

      {reminding && (
        <ReminderModal
          row={reminding}
          onClose={() => setReminding(null)}
          onSent={async () => { await refetchReminders(); }}
        />
      )}
    </div>
  );
}
