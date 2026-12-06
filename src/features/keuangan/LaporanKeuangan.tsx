"use client";
import { useState, useMemo } from "react";
import { DetailTabs } from "@/components/DetailTabs";
import type { Payment, ProjectExpense, GeneralExpense, Invoice, Project, Client } from "@/types/db";
import {
  buildCashFlowRows,
  summarizeCashFlow,
  currentMonthRange,
  withRunningBalance,
} from "@/utils/reportCalculations";
import { formatIDR, formatDate } from "@/utils/format";
import { exportExcel } from "@/utils/exportExcel";
import { useToast } from "@/components/Toast";
import { StatCell, StatStrip } from "./StatStrip";

const fmt = (v: number) => formatIDR(v);
const fmtDate = (d: string) => formatDate(d);
const pctOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

const METHOD_LABELS: Record<string, string> = {
  transfer: "Transfer",
  cash: "Tunai",
  check: "Cek",
};

const PROJECT_KATEGORI_LABELS: Record<string, string> = {
  material: "Material",
  jasa: "Jasa",
  transport: "Transport",
  lainnya: "Lainnya",
};

const GENERAL_KATEGORI_LABELS: Record<string, string> = {
  operasional: "Operasional",
  marketing: "Marketing",
  gaji: "Gaji & SDM",
  lainnya: "Lainnya",
};

type Tab = "arus-kas" | "pemasukan" | "pengeluaran";

interface Props {
  payments: Payment[];
  projectExpenses: ProjectExpense[];
  generalExpenses: GeneralExpense[];
  invoices: Invoice[];
  projects: Project[];
  clients: Client[];
}

/** Rincian per kategori/metode: nominal + porsi dari total kelompoknya. */
function BreakdownStrip({
  title,
  labels,
  values,
  total,
}: {
  title: string;
  labels: Record<string, string>;
  values: Record<string, number>;
  total: number;
}) {
  return (
    <StatStrip title={`${title} · ${fmt(total)}`}>
      {Object.entries(labels).map(([key, label]) => {
        const value = values[key] ?? 0;
        return <StatCell key={key} label={label} value={fmt(value)} sub={`${pctOf(value, total)}% dari total`} />;
      })}
    </StatStrip>
  );
}

export function LaporanKeuangan({
  payments,
  projectExpenses,
  generalExpenses,
  invoices,
  projects,
  clients,
}: Props) {
  const { from: defaultFrom, to: defaultTo } = currentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(defaultTo);
  const [tab, setTab] = useState<Tab>("arus-kas");
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  const rows = useMemo(
    () =>
      buildCashFlowRows(
        { payments, projectExpenses, generalExpenses, invoices, projects, clients },
        dateFrom,
        dateTo
      ),
    [payments, projectExpenses, generalExpenses, invoices, projects, clients, dateFrom, dateTo]
  );
  const summary = useMemo(() => summarizeCashFlow(rows), [rows]);
  const { totalMasuk, totalKeluarProject, totalKeluarUmum, totalKeluar, arusBersih, count, byKategori } = summary;

  const visibleRows = useMemo(() => {
    if (tab === "pemasukan") return rows.filter((r) => r.kind === "masuk");
    if (tab === "pengeluaran") return rows.filter((r) => r.kind !== "masuk");
    return rows;
  }, [rows, tab]);
  const visibleRowsWithBalance = useMemo(() => withRunningBalance(visibleRows), [visibleRows]);

  const kategoriLabel = (kind: string, key: string) =>
    kind === "masuk"
      ? METHOD_LABELS[key] ?? key
      : kind === "keluar-umum"
      ? GENERAL_KATEGORI_LABELS[key] ?? key
      : PROJECT_KATEGORI_LABELS[key] ?? key;

  const kindLabel = (kind: string) =>
    kind === "masuk" ? "Pemasukan" : kind === "keluar-project" ? "Biaya Project" : "Biaya Umum";

  async function handleExport() {
    setExporting(true);
    try {
      const periode = `Periode ${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
      type Line = { label: string; value: number };
      const kategoriLines = (kind: "masuk" | "keluar-project" | "keluar-umum"): Line[] =>
        Object.entries(byKategori[kind]).map(([k, v]) => ({ label: `${kindLabel(kind)} · ${kategoriLabel(kind, k)}`, value: v }));
      const ringkasan: Line[] = [
        { label: "Pemasukan", value: totalMasuk },
        { label: "Biaya Project", value: totalKeluarProject },
        { label: "Biaya Umum", value: totalKeluarUmum },
        { label: "Total Pengeluaran", value: totalKeluar },
        { label: "Arus Kas Bersih", value: arusBersih },
        ...kategoriLines("masuk"),
        ...kategoriLines("keluar-project"),
        ...kategoriLines("keluar-umum"),
      ];
      type Row = (typeof visibleRowsWithBalance)[number];
      await exportExcel(`laporan_arus_kas_${dateFrom}_${dateTo}`, [
        {
          name: "Ringkasan",
          title: ["Laporan Arus Kas", periode],
          rows: ringkasan,
          columns: [
            { header: "Keterangan", value: (r: Line) => r.label, width: 36 },
            { header: "Jumlah", value: (r: Line) => r.value, type: "money", width: 18 },
          ],
        },
        {
          name: "Transaksi",
          title: ["Transaksi Arus Kas", periode],
          totalRow: true,
          rows: withRunningBalance(rows),
          columns: [
            { header: "Tanggal", value: (r: Row) => r.date, type: "date" },
            { header: "Jenis", value: (r: Row) => kindLabel(r.kind), width: 14 },
            { header: "Keterangan", value: (r: Row) => r.desc, width: 32 },
            { header: "Referensi", value: (r: Row) => r.ref, width: 22 },
            { header: "Kategori", value: (r: Row) => kategoriLabel(r.kind, r.kategori), width: 16 },
            { header: "Masuk", value: (r: Row) => (r.isInflow ? r.amount : null), type: "money" },
            { header: "Keluar", value: (r: Row) => (r.isInflow ? null : r.amount), type: "money" },
            { header: "Saldo berjalan", value: (r: Row) => r.balance, type: "number", width: 16 },
          ],
        },
      ]);
    } catch (err: unknown) {
      toast(`Gagal membuat file Excel: ${(err as Error).message}`, "error");
    } finally {
      setExporting(false);
    }
  }

  const filterSection = (
    <div className="bg-white rounded-md border border-line p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold text-muted">Periode:</span>
        <div className="flex items-center gap-2">
          <label htmlFor="laporan-keuangan-dari" className="text-xs text-muted">Dari</label>
          <input id="laporan-keuangan-dari"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="text-xs border border-line rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="laporan-keuangan-sampai" className="text-xs text-muted">Sampai</label>
          <input id="laporan-keuangan-sampai"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="text-xs border border-line rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>
        <button
          onClick={() => { setDateFrom(defaultFrom); setDateTo(defaultTo); }}
          className="text-xs text-faint hover:text-muted underline"
        >
          Bulan ini
        </button>
        <button
          onClick={handleExport}
          disabled={exporting || rows.length === 0}
          className="ml-auto px-2.5 py-1.5 border border-line bg-white text-ink text-[13px] font-medium rounded-md hover:bg-hover transition-colors disabled:opacity-50"
        >
          {exporting ? "Menyiapkan..." : "↓ Export Excel"}
        </button>
      </div>
    </div>
  );

  const summaryStrip = (
    <StatStrip>
      <StatCell label="Pemasukan" value={fmt(totalMasuk)} sub={`${count.masuk} transaksi`} valueClass="text-success" />
      <StatCell label="Biaya Project" value={fmt(totalKeluarProject)} sub={`${count["keluar-project"]} transaksi`} />
      <StatCell label="Biaya Umum" value={fmt(totalKeluarUmum)} sub={`${count["keluar-umum"]} transaksi`} />
      <StatCell
        label="Arus Kas Bersih"
        value={fmt(arusBersih)}
        sub={arusBersih >= 0 ? "Surplus" : "Defisit"}
        valueClass={arusBersih >= 0 ? "text-success" : "text-danger"}
      />
    </StatStrip>
  );

  const barChart = (totalMasuk > 0 || totalKeluar > 0) && (
    <div className="bg-white rounded-md border border-line p-5">
      <p className="text-xs font-semibold text-muted mb-3">Perbandingan Pemasukan vs Pengeluaran</p>
      <div className="space-y-2.5">
        {[
          { label: "Pemasukan", value: totalMasuk, color: "bg-success" },
          { label: "Biaya Project", value: totalKeluarProject, color: "bg-warning" },
          { label: "Biaya Umum", value: totalKeluarUmum, color: "bg-danger" },
        ].map(({ label, value, color }) => {
          const max = Math.max(totalMasuk, totalKeluar);
          return (
            <div key={label}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-ink">{label}</span>
                <span className="text-muted">{fmt(value)}</span>
              </div>
              <div className="h-2.5 bg-hover rounded-full overflow-hidden">
                <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pctOf(value, max)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const tabs = (
    <DetailTabs<Tab>
      tabs={[
        { key: "arus-kas", label: "Semua" },
        { key: "pemasukan", label: "Pemasukan" },
        { key: "pengeluaran", label: "Pengeluaran" },
      ]}
      active={tab}
      onChange={setTab}
    />
  );

  const breakdown =
    tab === "pemasukan" ? (
      <BreakdownStrip title="Per metode pembayaran" labels={METHOD_LABELS} values={byKategori.masuk} total={totalMasuk} />
    ) : tab === "pengeluaran" ? (
      <div className="space-y-4">
        <BreakdownStrip
          title="Biaya project per kategori"
          labels={PROJECT_KATEGORI_LABELS}
          values={byKategori["keluar-project"]}
          total={totalKeluarProject}
        />
        <BreakdownStrip
          title="Biaya umum per kategori"
          labels={GENERAL_KATEGORI_LABELS}
          values={byKategori["keluar-umum"]}
          total={totalKeluarUmum}
        />
      </div>
    ) : null;

  const table = (
    <div className="bg-white rounded-md border border-line overflow-hidden">
      <div className="p-4 border-b border-line flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {tab === "arus-kas" ? "Detail Arus Kas" : tab === "pemasukan" ? "Detail Pemasukan" : "Detail Pengeluaran"}
          </h3>
          <p className="text-xs text-faint mt-0.5">
            {fmtDate(dateFrom)} &ndash; {fmtDate(dateTo)}
          </p>
        </div>
        <span className="text-xs text-faint">{visibleRows.length} transaksi</span>
      </div>

      {visibleRows.length === 0 ? (
        <div className="p-10 text-center text-sm text-faint">
          Tidak ada transaksi pada periode yang dipilih.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface">
                <th className="text-left py-3 px-4 text-xs font-semibold text-muted w-10">No</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-muted">Tanggal</th>
                {tab !== "pemasukan" && (
                  <th className="text-left py-3 px-4 text-xs font-semibold text-muted">Jenis</th>
                )}
                <th className="text-left py-3 px-4 text-xs font-semibold text-muted">Keterangan</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-muted hidden sm:table-cell">Ref</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-muted hidden md:table-cell">
                  {tab === "pemasukan" ? "Metode" : tab === "pengeluaran" ? "Kategori" : "Kategori / Metode"}
                </th>
                {tab === "arus-kas" ? (
                  <>
                    <th className="text-right py-3 px-4 text-xs font-semibold text-success">Masuk</th>
                    <th className="text-right py-3 px-4 text-xs font-semibold text-danger">Keluar</th>
                    <th className="text-right py-3 px-4 text-xs font-semibold text-muted hidden lg:table-cell">Saldo</th>
                  </>
                ) : (
                  <th className="text-right py-3 px-4 text-xs font-semibold text-muted">Jumlah</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleRowsWithBalance.map((row, idx) => {
                const isMasuk = row.kind === "masuk";
                const isUmum = row.kind === "keluar-umum";
                return (
                  <tr key={row.kind + row.id} className="hover:bg-hover">
                    <td className="py-2.5 px-4 text-xs text-faint">{idx + 1}</td>
                    <td className="py-2.5 px-4 text-xs text-ink whitespace-nowrap">{fmtDate(row.date)}</td>
                    {tab !== "pemasukan" && (
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            isMasuk ? "tone-success" : isUmum ? "tone-danger" : "tone-warning"
                          }`}
                        >
                          {isMasuk ? "Pemasukan" : isUmum ? "Biaya Umum" : "Biaya Project"}
                        </span>
                      </td>
                    )}
                    <td className="py-2.5 px-4 text-xs text-ink max-w-[180px] truncate">{row.desc}</td>
                    <td className="py-2.5 px-4 text-xs text-muted hidden sm:table-cell truncate max-w-[120px]">{row.ref}</td>
                    <td className="py-2.5 px-4 text-xs text-muted hidden md:table-cell">{kategoriLabel(row.kind, row.kategori)}</td>
                    {tab === "arus-kas" ? (
                      <>
                        <td className="py-2.5 px-4 text-right text-xs font-semibold whitespace-nowrap">
                          {isMasuk ? <span className="text-success">{fmt(row.amount)}</span> : <span className="text-faint">—</span>}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-semibold whitespace-nowrap">
                          {!isMasuk ? <span className="text-danger">{fmt(row.amount)}</span> : <span className="text-faint">—</span>}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-semibold whitespace-nowrap hidden lg:table-cell">
                          <span className={row.balance >= 0 ? "text-ink" : "text-danger"}>{fmt(row.balance)}</span>
                        </td>
                      </>
                    ) : (
                      <td className="py-2.5 px-4 text-right text-xs font-semibold whitespace-nowrap">
                        <span className={isMasuk ? "text-success" : "text-danger"}>{fmt(row.amount)}</span>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line bg-surface">
                <td colSpan={tab === "pemasukan" ? 3 : 4} className="py-3 px-4 text-xs font-semibold text-ink">
                  Total
                </td>
                <td className="hidden sm:table-cell" />
                <td className="hidden md:table-cell" />
                {tab === "arus-kas" ? (
                  <>
                    <td className="py-3 px-4 text-right text-xs font-semibold text-success whitespace-nowrap">{fmt(totalMasuk)}</td>
                    <td className="py-3 px-4 text-right text-xs font-semibold text-danger whitespace-nowrap">{fmt(totalKeluar)}</td>
                    <td className={`py-3 px-4 text-right text-xs font-semibold whitespace-nowrap hidden lg:table-cell ${arusBersih >= 0 ? "text-success" : "text-danger"}`}>
                      {fmt(arusBersih)}
                    </td>
                  </>
                ) : (
                  <td className="py-3 px-4 text-right text-xs font-semibold whitespace-nowrap">
                    <span className={tab === "pemasukan" ? "text-success" : "text-danger"}>
                      {fmt(tab === "pemasukan" ? totalMasuk : totalKeluar)}
                    </span>
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {filterSection}
      {summaryStrip}
      {barChart}
      {tabs}
      {breakdown}
      {table}
    </div>
  );
}
