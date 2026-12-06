"use client";
import type { Client, Invoice, Project, ProjectExpense } from "@/types/db";
import { computeProjectProfitLoss } from "@/utils/profitLossCalculations";
import { groupSumByKey } from "@/utils/reportCalculations";
import { formatIDR } from "@/utils/format";
import { StatusDot, PROJECT_STATUS_TONE } from "@/components/ui/StatusDot";
import Link from "next/link";
import { StatCell, StatStrip } from "./StatStrip";

const KATEGORI_LABELS: Record<string, string> = {
  material: "Material",
  jasa: "Jasa",
  transport: "Transport",
  lainnya: "Lainnya",
};

const marginClass = (m: number) => (m < 0 ? "text-danger" : m < 20 ? "text-warning" : "text-success");

/**
 * Laba rugi per proyek (berbasis kas, seluruh waktu): uang yang sudah diterima
 * dikurangi biaya proyek. Biaya umum kantor tidak dibebankan ke proyek.
 */
export function LabaRugiProject({
  projects,
  expenses,
  invoices,
  clients,
  getProjectValue,
}: {
  projects: Project[];
  expenses: ProjectExpense[];
  invoices: Invoice[];
  clients: Client[];
  getProjectValue: (p: Project) => number;
}) {
  const { rows, totals } = computeProjectProfitLoss(projects, expenses, invoices, getProjectValue);
  const { totalNilai, totalTerkumpul, totalPengeluaran, totalLaba, totalMargin } = totals;
  const expenseByCategory = groupSumByKey(expenses, (e) => e.kategori, (e) => e.jumlah);
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const merugi = rows.filter((r) => r.laba < 0).length;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">
        Seluruh waktu, berbasis uang yang sudah diterima. Belum dikurangi biaya umum kantor.
      </p>

      <StatStrip>
        <StatCell label="Total terkumpul" value={formatIDR(totalTerkumpul)} sub={`dari ${formatIDR(totalNilai)} nilai kontrak`} />
        <StatCell label="Biaya project" value={formatIDR(totalPengeluaran)} sub={`${rows.length} project`} />
        <StatCell
          label="Laba project"
          value={formatIDR(totalLaba)}
          sub={`margin ${totalMargin}%`}
          valueClass={totalLaba < 0 ? "text-danger" : "text-success"}
        />
        <StatCell
          label="Project merugi"
          value={String(merugi)}
          sub={merugi > 0 ? "perlu perhatian" : "tidak ada"}
          valueClass={merugi > 0 ? "text-danger" : "text-ink"}
        />
      </StatStrip>

      {expenses.length > 0 && (
        <StatStrip title="Biaya project per kategori">
          {Object.entries(KATEGORI_LABELS).map(([k, label]) => {
            const jumlah = expenseByCategory[k] ?? 0;
            const pct = totalPengeluaran > 0 ? Math.round((jumlah / totalPengeluaran) * 100) : 0;
            return <StatCell key={k} label={label} value={formatIDR(jumlah)} sub={`${pct}% dari total`} />;
          })}
        </StatStrip>
      )}

      <div className="bg-white rounded-md border border-line overflow-hidden">
        <div className="px-4 py-3 border-b border-line">
          <h3 className="text-sm font-semibold text-ink">Laba rugi per project</h3>
        </div>
        {rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-faint">
            Belum ada pembayaran atau biaya yang terhubung ke project.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface">
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Project</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden sm:table-cell">Status</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted">Terkumpul</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted">Biaya</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted">Laba</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted hidden md:table-cell">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ project: p, terkumpul, pengeluaran, laba, margin }) => {
                  const cl = p.client_id ? clientMap.get(p.client_id) : undefined;
                  return (
                    <tr key={p.id} className="hover:bg-hover">
                      <td className="px-3 py-2">
                        <Link href={`/projects/${p.id}`} className="font-medium text-ink hover:underline">{p.name}</Link>
                        {cl && <p className="text-xs text-faint">{cl.name}</p>}
                      </td>
                      <td className="px-3 py-2 hidden sm:table-cell">
                        <StatusDot tone={PROJECT_STATUS_TONE[p.status] ?? "neutral"}>{p.status}</StatusDot>
                      </td>
                      <td className="px-3 py-2 text-right text-ink whitespace-nowrap">{formatIDR(terkumpul)}</td>
                      <td className="px-3 py-2 text-right text-ink whitespace-nowrap">{formatIDR(pengeluaran)}</td>
                      <td className={`px-3 py-2 text-right font-medium whitespace-nowrap ${laba < 0 ? "text-danger" : "text-success"}`}>
                        {formatIDR(laba)}
                      </td>
                      <td className="px-3 py-2 text-right hidden md:table-cell">
                        {margin !== null ? <span className={`font-medium ${marginClass(margin)}`}>{margin}%</span> : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-surface">
                  <td className="px-3 py-2 text-xs font-semibold text-ink">Total</td>
                  <td className="hidden sm:table-cell" />
                  <td className="px-3 py-2 text-right text-xs font-semibold text-ink whitespace-nowrap">{formatIDR(totalTerkumpul)}</td>
                  <td className="px-3 py-2 text-right text-xs font-semibold text-ink whitespace-nowrap">{formatIDR(totalPengeluaran)}</td>
                  <td className={`px-3 py-2 text-right text-xs font-semibold whitespace-nowrap ${totalLaba < 0 ? "text-danger" : "text-success"}`}>
                    {formatIDR(totalLaba)}
                  </td>
                  <td className="px-3 py-2 text-right text-xs font-semibold hidden md:table-cell">
                    <span className={marginClass(totalMargin)}>{totalMargin}%</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
