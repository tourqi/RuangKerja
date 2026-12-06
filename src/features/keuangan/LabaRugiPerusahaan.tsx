"use client";
import { useMemo, useState } from "react";
import type { GeneralExpense, Invoice, Payment, ProjectExpense } from "@/types/db";
import {
  availableYears,
  buildProfitLoss,
  marginPct,
  sumOf,
  type RevenueBasis,
} from "@/utils/companyProfitLoss";
import { exportExcel } from "@/utils/exportExcel";
import { toLocalDateKey } from "@/utils/reportCalculations";
import { formatIDR } from "@/utils/format";
import { useToast } from "@/components/Toast";
import { StatCell, StatStrip } from "./StatStrip";

const COGS_LABELS: Record<string, string> = { material: "Material", jasa: "Jasa", transport: "Transport", lainnya: "Lainnya" };
const OPEX_LABELS: Record<string, string> = { operasional: "Operasional", marketing: "Marketing & Iklan", gaji: "Gaji & SDM", lainnya: "Lainnya" };
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const BASIS_NOTE: Record<RevenueBasis, string> = {
  kas: "Pendapatan dihitung saat uang diterima (tanggal pembayaran).",
  tagihan: "Pendapatan dihitung saat invoice diterbitkan (tanggal invoice), walau belum dibayar. Draft dan invoice yang dibatalkan tidak dihitung.",
};

type LineKind = "pendapatan" | "detail" | "subtotal" | "hasil";
interface Line {
  label: string;
  values: number[];
  kind: LineKind;
  /** Baris biaya ditampilkan sebagai pengurang. */
  negative?: boolean;
}

const fmtPct = (v: number | null) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);
/** Angka ringkas untuk sel tabel bulanan. */
const cell = (v: number) => (v === 0 ? "—" : formatIDR(v));

/** Laba rugi perusahaan per bulan: pendapatan − biaya proyek (HPP) − beban umum. */
export function LabaRugiPerusahaan({
  payments,
  invoices,
  projectExpenses,
  generalExpenses,
}: {
  payments: Payment[];
  invoices: Invoice[];
  projectExpenses: ProjectExpense[];
  generalExpenses: GeneralExpense[];
}) {
  const toast = useToast();

  const currentYear = new Date().getFullYear();
  const src = useMemo(
    () => ({ payments, invoices, projectExpenses, generalExpenses }),
    [payments, invoices, projectExpenses, generalExpenses]
  );
  const years = useMemo(() => availableYears(src, currentYear), [src, currentYear]);
  const [year, setYear] = useState(currentYear);
  const [basis, setBasis] = useState<RevenueBasis>("kas");
  const [exporting, setExporting] = useState(false);

  const report = useMemo(
    () => buildProfitLoss(src, year, basis, { cogs: Object.keys(COGS_LABELS), opex: Object.keys(OPEX_LABELS) }),
    [src, year, basis]
  );

  // Bulan setelah bulan ini (tahun berjalan) belum terjadi: tampil kosong.
  const thisMonth = toLocalDateKey(new Date()).slice(0, 7);
  const isFuture = (m: string) => m > thisMonth;

  const label = (labels: Record<string, string>, k: string) => labels[k] ?? k;
  const lines: Line[] = [
    { label: "Pendapatan", values: report.revenue, kind: "pendapatan" },
    ...Object.entries(report.cogsByKategori).map(([k, v]): Line => ({ label: `Biaya proyek · ${label(COGS_LABELS, k)}`, values: v, kind: "detail", negative: true })),
    { label: "Total biaya proyek (HPP)", values: report.cogs, kind: "subtotal", negative: true },
    { label: "Laba kotor", values: report.grossProfit, kind: "hasil" },
    ...Object.entries(report.opexByKategori).map(([k, v]): Line => ({ label: `Beban umum · ${label(OPEX_LABELS, k)}`, values: v, kind: "detail", negative: true })),
    { label: "Total beban umum", values: report.opex, kind: "subtotal", negative: true },
    { label: "Laba bersih", values: report.netProfit, kind: "hasil" },
  ];

  const totalRevenue = sumOf(report.revenue);
  const totalCogs = sumOf(report.cogs);
  const totalGross = sumOf(report.grossProfit);
  const totalOpex = sumOf(report.opex);
  const totalNet = sumOf(report.netProfit);
  const profitClass = (v: number) => (v < 0 ? "text-danger" : v > 0 ? "text-success" : "text-ink");

  async function handleExport() {
    setExporting(true);
    try {
      type Row = Line | { label: string; values: (number | null)[]; kind: "margin" };
      const marginRow = (labelText: string, profit: number[]): Row => ({
        label: labelText,
        values: report.months.map((_, i) => marginPct(profit[i], report.revenue[i])),
        kind: "margin",
      });
      const rows: Row[] = [
        ...lines,
        marginRow("Margin kotor (%)", report.grossProfit),
        marginRow("Margin bersih (%)", report.netProfit),
      ];
      await exportExcel(`laba_rugi_${year}_${basis}`, [
        {
          name: `Laba Rugi ${year}`,
          title: [`Laporan Laba Rugi ${year}`, `Dasar pendapatan: ${basis === "kas" ? "kas (saat diterima)" : "tagihan (saat invoice terbit)"}`],
          rows,
          columns: [
            { header: "Keterangan", value: (r: Row) => r.label, width: 32 },
            ...report.months.map((m, i) => ({
              header: `${BULAN[i]} ${year}`,
              value: (r: Row) => r.values[i],
              type: "number" as const,
              width: 14,
            })),
            {
              header: "Total",
              value: (r: Row) =>
                r.kind === "margin"
                  ? marginPct(r.label.includes("kotor") ? totalGross : totalNet, totalRevenue)
                  : sumOf(r.values as number[]),
              type: "number",
              width: 16,
            },
          ],
        },
      ]);
    } catch (err: unknown) {
      toast(`Gagal membuat file Excel: ${(err as Error).message}`, "error");
    } finally {
      setExporting(false);
    }
  }

  const basisBtn = (b: RevenueBasis, text: string) => (
    <button
      type="button"
      onClick={() => setBasis(b)}
      aria-pressed={basis === b}
      className={`px-2.5 py-1.5 text-[13px] font-medium transition-colors ${basis === b ? "bg-ink text-white" : "bg-white text-ink hover:bg-hover"}`}
    >
      {text}
    </button>
  );

  const rowClass: Record<LineKind, string> = {
    pendapatan: "font-medium text-ink",
    detail: "text-muted",
    subtotal: "font-medium text-ink",
    hasil: "font-semibold text-ink bg-surface",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="labarugi-tahun" className="text-xs text-muted">Tahun</label>
        <select
          id="labarugi-tahun"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="border border-line rounded-md px-3 py-1.5 text-[13px] bg-white focus:outline-none focus:ring-2 focus:ring-accent/25"
        >
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="text-xs text-muted ml-2">Pendapatan</span>
        <div role="group" aria-label="Dasar pendapatan" className="inline-flex border border-line rounded-md overflow-hidden divide-x divide-line">
          {basisBtn("kas", "Saat diterima")}
          {basisBtn("tagihan", "Saat ditagih")}
        </div>
        <button
          onClick={handleExport}
          disabled={exporting}
          className="ml-auto px-2.5 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors disabled:opacity-50"
        >
          {exporting ? "Menyiapkan..." : "↓ Export Excel"}
        </button>
      </div>
      <p className="text-xs text-muted">{BASIS_NOTE[basis]} Biaya dihitung dari tanggal pengeluaran.</p>

      <StatStrip title={`Total ${year}`}>
        <StatCell label="Pendapatan" value={formatIDR(totalRevenue)} />
        <StatCell label="Biaya proyek (HPP)" value={formatIDR(totalCogs)} />
        <StatCell label="Laba kotor" value={formatIDR(totalGross)} sub={`margin ${fmtPct(marginPct(totalGross, totalRevenue))}`} valueClass={profitClass(totalGross)} />
        <StatCell label="Beban umum" value={formatIDR(totalOpex)} />
        <StatCell label="Laba bersih" value={formatIDR(totalNet)} sub={`margin ${fmtPct(marginPct(totalNet, totalRevenue))}`} valueClass={profitClass(totalNet)} />
      </StatStrip>

      <div className="bg-white rounded-md border border-line overflow-x-auto">
        <table className="w-full text-[13px] min-w-[1100px]">
          <thead>
            <tr className="border-b border-line bg-surface">
              <th className="sticky left-0 bg-surface text-left px-3 py-2 text-xs font-medium text-muted min-w-[220px]">Keterangan</th>
              {report.months.map((m, i) => (
                <th key={m} className="text-right px-3 py-2 text-xs font-medium text-muted whitespace-nowrap">{BULAN[i]}</th>
              ))}
              <th className="text-right px-3 py-2 text-xs font-medium text-muted">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map((line) => {
              const total = sumOf(line.values);
              const tone = (v: number) => (line.kind === "hasil" && v < 0 ? "text-danger" : "");
              return (
                <tr key={line.label} className={rowClass[line.kind]}>
                  <td className={`sticky left-0 px-3 py-2 whitespace-nowrap ${line.kind === "hasil" ? "bg-surface" : "bg-white"} ${line.kind === "detail" ? "pl-6" : ""}`}>
                    {line.label}
                  </td>
                  {line.values.map((v, i) => (
                    <td key={report.months[i]} className={`px-3 py-2 text-right font-mono whitespace-nowrap ${tone(v)}`}>
                      {isFuture(report.months[i]) ? "" : cell(v)}
                    </td>
                  ))}
                  <td className={`px-3 py-2 text-right font-mono whitespace-nowrap ${tone(total)}`}>{cell(total)}</td>
                </tr>
              );
            })}
            <tr className="text-faint">
              <td className="sticky left-0 bg-white px-3 py-2 text-xs">Margin bersih</td>
              {report.months.map((m, i) => (
                <td key={m} className="px-3 py-2 text-right text-xs whitespace-nowrap">
                  {isFuture(m) ? "" : fmtPct(marginPct(report.netProfit[i], report.revenue[i]))}
                </td>
              ))}
              <td className="px-3 py-2 text-right text-xs whitespace-nowrap">{fmtPct(marginPct(totalNet, totalRevenue))}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-faint">
        Laporan sederhana tanpa penyusutan, pajak, atau utang. Biaya proyek dibebankan di bulan pengeluarannya, bukan saat proyek selesai.
      </p>
    </div>
  );
}
