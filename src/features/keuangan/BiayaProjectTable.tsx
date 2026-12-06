"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAllExpenses } from "@/hooks/useExpenses";
import { useProjects } from "@/hooks/useProjects";
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/Pagination";
import { MobileCardList, MobileCard, MobileCardHeader, MobileCardRow } from "@/components/MobileCard";
import { formatIDR, formatDate } from "@/utils/format";
import { groupSumByKey, sumAmounts } from "@/utils/reportCalculations";
import type { ExpenseCategory } from "@/types/db";
import { StatCell, StatStrip } from "./StatStrip";

const KATEGORI_LABEL: Record<ExpenseCategory, string> = {
  material: "Material",
  jasa: "Jasa",
  transport: "Transport",
  lainnya: "Lainnya",
};
const KATEGORI_ALL = Object.keys(KATEGORI_LABEL) as ExpenseCategory[];

/**
 * Biaya semua proyek dalam satu daftar. Biaya proyek tetap ditambah dan diubah
 * dari halaman detail proyek, supaya selalu tercatat di proyek yang benar.
 */
export function BiayaProjectTable() {
  const router = useRouter();
  const { expenses, loading } = useAllExpenses();
  const { projects } = useProjects();

  const [search, setSearch] = useState("");
  const [kategori, setKategori] = useState<ExpenseCategory | "">("");
  const [projectId, setProjectId] = useState("");

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const projectOptions = useMemo(() => {
    const used = new Set(expenses.map((e) => e.project_id));
    return projects.filter((p) => used.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [expenses, projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (kategori && e.kategori !== kategori) return false;
      if (projectId && e.project_id !== projectId) return false;
      if (q) {
        const haystack = [e.deskripsi, e.vendor, projectMap.get(e.project_id)?.name].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, kategori, projectId, search, projectMap]);

  const total = sumAmounts(filtered.map((e) => ({ amount: e.jumlah })));
  const byKategori = groupSumByKey(filtered, (e) => e.kategori, (e) => e.jumlah);
  const hasFilter = !!(search || kategori || projectId);

  const { paged, page, goTo, pageSize, changePageSize, totalPages, from, to, total: totalCount } = usePagination(filtered);

  const emptyText = expenses.length === 0
    ? "Belum ada biaya project. Biaya dicatat dari halaman detail proyek."
    : "Tidak ada biaya yang cocok dengan filter.";

  return (
    <div className="space-y-4">
      <StatStrip>
        <StatCell label="Total biaya project" value={formatIDR(total)} sub={`${filtered.length} transaksi`} />
        {KATEGORI_ALL.map((k) => (
          <StatCell
            key={k}
            label={KATEGORI_LABEL[k]}
            value={formatIDR(byKategori[k] ?? 0)}
            sub={total > 0 ? `${Math.round(((byKategori[k] ?? 0) / total) * 100)}% dari total` : "—"}
          />
        ))}
      </StatStrip>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="biaya-project-cari" className="sr-only">Cari</label>
        <input
          id="biaya-project-cari"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari deskripsi, vendor, proyek…"
          className="border border-line rounded-md px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/25 w-full sm:w-56"
        />
        <label htmlFor="biaya-project-proyek" className="sr-only">Proyek</label>
        <select
          id="biaya-project-proyek"
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="border border-line rounded-md px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/25 max-w-[220px]"
        >
          <option value="">Semua proyek</option>
          {projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label htmlFor="biaya-project-kategori" className="sr-only">Kategori</label>
        <select
          id="biaya-project-kategori"
          value={kategori}
          onChange={(e) => setKategori(e.target.value as ExpenseCategory | "")}
          className="border border-line rounded-md px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/25"
        >
          <option value="">Semua kategori</option>
          {KATEGORI_ALL.map((k) => <option key={k} value={k}>{KATEGORI_LABEL[k]}</option>)}
        </select>
        {hasFilter && (
          <button
            onClick={() => { setSearch(""); setKategori(""); setProjectId(""); }}
            className="text-xs text-faint hover:text-muted underline"
          >
            Reset
          </button>
        )}
        <span className="ml-auto text-xs text-muted">Tambah atau ubah biaya dari halaman detail proyek.</span>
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
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Proyek</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Deskripsi</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted">Kategori</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden md:table-cell">Vendor</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted">Jumlah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.map((e) => {
                  const project = projectMap.get(e.project_id);
                  return (
                    <tr key={e.id} className="hover:bg-hover transition-colors">
                      <td className="px-3 py-2 text-ink whitespace-nowrap">{formatDate(e.tanggal)}</td>
                      <td className="px-3 py-2">
                        {project ? (
                          <Link href={`/projects/${project.id}?tab=pengeluaran`} className="font-medium text-ink hover:underline">
                            {project.name}
                          </Link>
                        ) : "—"}
                      </td>
                      <td className="px-3 py-2 text-ink max-w-[240px] truncate">{e.deskripsi}</td>
                      <td className="px-3 py-2 text-muted">{KATEGORI_LABEL[e.kategori] ?? e.kategori}</td>
                      <td className="px-3 py-2 text-muted hidden md:table-cell">{e.vendor || "—"}</td>
                      <td className="px-3 py-2 text-right font-medium text-ink whitespace-nowrap">{formatIDR(e.jumlah)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-surface">
                  <td colSpan={4} className="px-3 py-2 text-xs font-semibold text-ink">Total</td>
                  <td className="hidden md:table-cell" />
                  <td className="px-3 py-2 text-right text-xs font-semibold text-ink whitespace-nowrap">{formatIDR(total)}</td>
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
              {paged.map((e) => (
                <MobileCard key={e.id} onClick={() => router.push(`/projects/${e.project_id}?tab=pengeluaran`)}>
                  <MobileCardHeader
                    title={e.deskripsi}
                    subtitle={<span className="text-xs text-faint">{formatDate(e.tanggal)} · {KATEGORI_LABEL[e.kategori] ?? e.kategori}</span>}
                  />
                  <MobileCardRow label="Proyek">{projectMap.get(e.project_id)?.name ?? "—"}</MobileCardRow>
                  {e.vendor && <MobileCardRow label="Vendor">{e.vendor}</MobileCardRow>}
                  <MobileCardRow label="Jumlah">{formatIDR(e.jumlah)}</MobileCardRow>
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
