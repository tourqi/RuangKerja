"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useInvoices } from "@/hooks/useInvoices";
import { useClients } from "@/hooks/useClients";
import { useProjects } from "@/hooks/useProjects";
import { useLeads } from "@/hooks/useLeads";
import { useToast } from "@/components/Toast";
import { MultiSelect } from "@/components/MultiSelect";
import type { InvoiceStatus } from "@/types/db";
import { deleteInvoice, updateInvoice } from "@/services/invoices";
import { isManualInvoiceStatus, isActiveInvoice, canCancelInvoice, canDeleteInvoice } from "@/utils/invoiceCalculations";
import type { Invoice } from "@/types/db";
import { CancelInvoiceModal } from "./CancelInvoiceModal";
import { useAuth } from "@/context/AuthContext";
import { usePagination } from "@/hooks/usePagination";
import { useAllRabs, useApprovedRabTotals } from "@/hooks/useRab";
import {
  INVOICE_STATUS_COLORS,
  INVOICE_STATUS_LABELS,
  INVOICE_STATUSES,
  toOptions,
} from "@/constants/options";
import { formatRupiah, formatDate } from "@/utils/format";
import { getProjectValue as computeProjectValue } from "@/utils/projectValue";
import { InvoiceFormModal } from "./InvoiceFormModal";
import { DeleteConfirmModal } from "@/components/DeleteConfirmModal";
import { ActionDropdown, type ActionMenuItem } from "@/components/ActionDropdown";
import Pagination from "@/components/Pagination";
import { MobileCardList, MobileCard, MobileCardHeader, MobileCardRow, MobileCardIconButton, EyeIcon, TrashIcon } from "@/components/MobileCard";

export default function InvoicesTable() {
  const router = useRouter();
  const { invoices, allInvoices, loading, refetch } = useInvoices();
  const { clients } = useClients();
  const { projects } = useProjects();
  const { leads } = useLeads();
  const { rabs } = useAllRabs();
  const { totals: rabTotals } = useApprovedRabTotals();
  const { user } = useAuth();

  const getProjectValue = (p: { lead_id?: string; value?: number }) => computeProjectValue(p, rabTotals);
  const toast = useToast();

  const [filterSearch, setFilterSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterClientId, setFilterClientId] = useState<string[]>([]);
  const [filterProjectId, setFilterProjectId] = useState<string[]>([]);
  const [filterRabId, setFilterRabId] = useState<string[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  const availableRabs = filterProjectId.length === 0
    ? rabs
    : (() => {
        const selectedLeadIds = new Set(
          projects.filter(p => filterProjectId.includes(p.id)).map(p => p.lead_id).filter(Boolean) as string[]
        );
        return rabs.filter(r => selectedLeadIds.has(r.lead_id));
      })();

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState<Invoice | null>(null);

  const paidPerProject = invoices.reduce<Record<string, number>>((acc, inv) => {
    if (inv.project_id) acc[inv.project_id] = (acc[inv.project_id] ?? 0) + inv.paid_amount;
    return acc;
  }, {});
  const unpaidProjects = projects.filter(
    (p) => !getProjectValue(p) || (paidPerProject[p.id] ?? 0) < getProjectValue(p)
  );

  // Invoice yang dibatalkan disembunyikan, kecuali difilter "Dibatalkan" secara eksplisit.
  const filtered = allInvoices.filter((inv) => {
    if (filterStatus.length === 0 && !isActiveInvoice(inv)) return false;
    if (filterStatus.length > 0 && !filterStatus.includes(inv.status)) return false;
    if (filterClientId.length > 0 && !filterClientId.includes(inv.client_id ?? "")) return false;
    if (filterProjectId.length > 0 && !filterProjectId.includes(inv.project_id ?? "")) return false;
    if (filterRabId.length > 0 && !filterRabId.includes(inv.rab_id ?? "")) return false;
    if (filterSearch.trim()) {
      const q = filterSearch.toLowerCase();
      const projectName = projects.find(p => p.id === inv.project_id)?.name?.toLowerCase() ?? "";
      const rabName = rabs.find(r => r.id === inv.rab_id)?.nama?.toLowerCase() ?? "";
      if (!projectName.includes(q) && !rabName.includes(q)) return false;
    }
    return true;
  });

  const { paged, page, goTo, pageSize, changePageSize, totalPages, from, to, total } = usePagination(filtered, 20);

  const handleProjectFilterChange = (v: string[]) => {
    setFilterProjectId(v);
    if (v.length > 0) {
      const newLeadIds = new Set(
        projects.filter(p => v.includes(p.id)).map(p => p.lead_id).filter(Boolean) as string[]
      );
      const validRabIds = new Set(rabs.filter(r => newLeadIds.has(r.lead_id)).map(r => r.id));
      setFilterRabId(prev => prev.filter(id => validRabIds.has(id)));
    }
    goTo(1);
  };

  async function handleStatusChange(id: string, status: InvoiceStatus) {
    try {
      await updateInvoice(id, { status });
      await refetch();
      toast("Status diperbarui", "success");
    } catch (err: unknown) {
      toast(`Gagal memperbarui status: ${(err as Error).message}`, "error");
    }
  }

  async function handleDelete() {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await deleteInvoice(deletingId);
      await refetch();
      toast("Invoice draft dihapus", "success");
    } catch (err: unknown) {
      toast(`Gagal menghapus: ${(err as Error).message}`, "error");
    } finally {
      setDeleting(false);
      setDeletingId(null);
    }
  }

  // Ringkasan tidak pernah menghitung invoice yang dibatalkan.
  const filteredActive = filtered.filter(isActiveInvoice);
  const totalTagihan = filteredActive.reduce((s, i) => s + i.total_amount, 0);
  const totalLunas = filteredActive.reduce((s, i) => s + i.paid_amount, 0);
  const totalOutstanding = totalTagihan - totalLunas;

  const rowActions = (inv: Invoice): ActionMenuItem[] => [
    {
      key: "detail",
      label: "Detail",
      href: `/invoices/${inv.id}`,
      icon: (
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
      ),
    },
    ...(isActiveInvoice(inv)
      ? [{
          key: "print",
          label: "Cetak",
          href: `/invoices/${inv.id}/print`,
          target: "_blank",
          icon: (
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
          ),
        } as ActionMenuItem]
      : []),
    ...(canCancelInvoice(inv)
      ? [{
          key: "cancel",
          label: "Batalkan",
          danger: true,
          icon: (
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
          ),
          onClick: () => setCancelling(inv),
        } as ActionMenuItem]
      : []),
    ...(canDeleteInvoice(inv)
      ? [{
          key: "delete",
          label: "Hapus draft",
          danger: true,
          icon: (
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          ),
          onClick: () => setDeletingId(inv.id),
        } as ActionMenuItem]
      : []),
  ];

  const statusControl = (inv: Invoice) =>
    inv.status === "cancelled" ? (
      <span className={`inline-block text-xs font-medium px-2 py-1 rounded-full ${INVOICE_STATUS_COLORS[inv.status]}`}>
        {INVOICE_STATUS_LABELS[inv.status]}
      </span>
    ) : (
      <select
        value={inv.status}
        aria-label={`Status ${inv.invoice_number}`}
        onChange={(e) => handleStatusChange(inv.id, e.target.value as InvoiceStatus)}
        className={`text-xs font-medium px-2 py-1 rounded-full border-0 outline-none cursor-pointer ${INVOICE_STATUS_COLORS[inv.status]}`}
      >
        {INVOICE_STATUSES.filter((s) => s !== "cancelled").map((s) => (
          <option key={s} value={s} disabled={!isManualInvoiceStatus(s) && s !== inv.status}>{INVOICE_STATUS_LABELS[s]}</option>
        ))}
      </select>
    );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Invoice</h1>
          <p className="text-sm text-muted mt-1">Kelola tagihan dan pembayaran klien</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-2.5 py-1.5 bg-accent text-white text-[13px] font-medium rounded-md hover:bg-accent-hover transition-colors"
        >
          + Buat Invoice
        </button>
      </div>

      {/* Ringkasan */}
      <div className="flex flex-wrap gap-px bg-line border border-line rounded-md overflow-hidden mb-4">
        {[
          { label: "Total tagihan", value: totalTagihan, sub: `${filtered.length} invoice`, danger: false },
          { label: "Sudah dibayar", value: totalLunas, sub: totalTagihan > 0 ? `${Math.round((totalLunas / totalTagihan) * 100)}% dari tagihan` : "—", danger: false },
          { label: "Belum dibayar", value: totalOutstanding, sub: `${filtered.filter((i) => i.status !== "paid").length} invoice belum lunas`, danger: totalOutstanding > 0 },
        ].map((c) => (
          <div key={c.label} className="bg-white px-4 py-3 flex-1 min-w-[150px]">
            <p className="text-xs text-muted">{c.label}</p>
            <p className={`font-mono text-lg font-medium mt-0.5 truncate ${c.danger ? "text-danger" : "text-ink"}`}>{formatRupiah(c.value)}</p>
            <p className="text-[11.5px] text-faint mt-0.5">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 mb-3">
        <div className="relative">
          <svg className="w-4 h-4 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={filterSearch}
            onChange={e => { setFilterSearch(e.target.value); goTo(1); }}
            placeholder="Cari project / RAB..."
            className="pl-8 pr-3 py-1.5 border border-line rounded-md text-[13px] text-ink placeholder:text-faint focus:ring-2 focus:ring-accent/25 outline-none w-full sm:w-52"
          />
        </div>
        <MultiSelect
          placeholder="Semua Status"
          options={toOptions(INVOICE_STATUSES, INVOICE_STATUS_LABELS)}
          value={filterStatus}
          onChange={(v) => { setFilterStatus(v); goTo(1); }}
          className="w-full sm:w-44"
        />
        <MultiSelect
          placeholder="Semua Client"
          options={clients.map((c) => ({ value: c.id, label: c.name ?? c.id }))}
          value={filterClientId}
          onChange={(v) => { setFilterClientId(v); goTo(1); }}
          className="w-full sm:w-52"
        />
        <MultiSelect
          placeholder="Semua Project"
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
          value={filterProjectId}
          onChange={handleProjectFilterChange}
          className="w-full sm:w-52"
        />
        <MultiSelect
          placeholder={filterProjectId.length > 0 ? `RAB (${availableRabs.length})` : "Semua RAB"}
          options={availableRabs.map((r) => ({ value: r.id, label: r.nama }))}
          value={filterRabId}
          onChange={(v) => { setFilterRabId(v); goTo(1); }}
          className="w-full sm:w-52"
        />
      </div>

      {/* Table (desktop) */}
      <div className="hidden sm:block bg-white rounded-md border border-line overflow-hidden">
        {loading ? (
          <div className="divide-y divide-line">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-14 px-4 flex items-center gap-4 animate-pulse">
                <div className="h-3 bg-hover rounded w-32" />
                <div className="h-3 bg-hover rounded w-24" />
                <div className="h-3 bg-hover rounded w-20 ml-auto" />
              </div>
            ))}
          </div>
        ) : paged.length === 0 ? (
          <div className="py-16 text-center text-sm text-faint">
            {filtered.length === 0 && invoices.length > 0 ? "Tidak ada invoice yang sesuai filter" : "Belum ada invoice"}
          </div>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line bg-surface">
                <th className="text-left px-3 py-2 text-xs font-medium text-muted w-10"><span className="sr-only">Aksi</span></th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">No. Invoice</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Project / Client</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden xl:table-cell">RAB</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden lg:table-cell">Tgl Invoice</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted hidden md:table-cell">Jatuh Tempo</th>
                <th className="text-right px-3 py-2 text-xs font-medium text-muted">Total</th>
                <th className="text-right px-3 py-2 text-xs font-medium text-muted hidden sm:table-cell">Terbayar</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-muted">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paged.map((inv: import("@/types/db").Invoice) => {
                const client = clients.find((c) => c.id === inv.client_id);
                const outstanding = inv.total_amount - inv.paid_amount;
                return (
                  <tr key={inv.id} className="hover:bg-hover transition-colors cursor-pointer" onDoubleClick={() => router.push(`/invoices/${inv.id}`)}>
                    <td className="px-3 py-2" onDoubleClick={(e) => e.stopPropagation()}>
                      <ActionDropdown align="left" items={rowActions(inv)} />
                    </td>
                    <td className="px-3 py-2">
                      <Link href={`/invoices/${inv.id}`} className="font-medium text-ink hover:underline whitespace-nowrap">
                        {inv.invoice_number}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {(() => {
                        const project = projects.find((p) => p.id === inv.project_id);
                        if (project) return <><span className="font-medium text-ink">{project.name}</span>{client && <span className="text-faint text-xs ml-1">· {client.name}</span>}</>;
                        return client?.name ?? "—";
                      })()}
                    </td>
                    <td className="px-3 py-2 hidden xl:table-cell">
                      {inv.rab_id ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-accent-soft text-accent font-medium">
                          {rabs.find((r) => r.id === inv.rab_id)?.nama ?? "RAB"}
                        </span>
                      ) : (
                        <span className="text-faint text-xs">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted whitespace-nowrap hidden lg:table-cell">
                      {inv.invoice_date ? formatDate(inv.invoice_date) : "—"}
                    </td>
                    <td className="px-3 py-2 text-muted whitespace-nowrap hidden md:table-cell">
                      {inv.due_date ? formatDate(inv.due_date) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-ink">
                      {formatRupiah(inv.total_amount)}
                    </td>
                    <td className="px-3 py-2 text-right hidden sm:table-cell">
                      <span className={outstanding > 0 ? "text-danger" : "text-success"}>
                        {formatRupiah(inv.paid_amount)}
                      </span>
                    </td>
                    <td className="px-3 py-2" onDoubleClick={(e) => e.stopPropagation()}>
                      {statusControl(inv)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <Pagination
          page={page}
          totalPages={totalPages}
          from={from}
          to={to}
          total={total}
          pageSize={pageSize}
          onPageChange={goTo}
          onPageSizeChange={changePageSize}
        />
      </div>

      {/* Cards (mobile) */}
      <div className="sm:hidden">
        {loading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-40 bg-white rounded-lg border border-line animate-pulse" />
            ))}
          </div>
        ) : paged.length === 0 ? (
          <div className="py-16 text-center text-sm text-faint bg-white rounded-lg border border-line">
            {filtered.length === 0 && invoices.length > 0 ? "Tidak ada invoice yang sesuai filter" : "Belum ada invoice"}
          </div>
        ) : (
          <>
            <MobileCardList>
              {paged.map((inv: import("@/types/db").Invoice) => {
                const client = clients.find((c) => c.id === inv.client_id);
                const project = projects.find((p) => p.id === inv.project_id);
                const outstanding = inv.total_amount - inv.paid_amount;
                return (
                  <MobileCard key={inv.id} onClick={() => router.push(`/invoices/${inv.id}`)}>
                    <MobileCardHeader
                      title={inv.invoice_number}
                      subtitle={
                        <span className="text-xs text-faint">
                          {project ? project.name : client?.name ?? "—"}
                          {project && client && <> · {client.name}</>}
                        </span>
                      }
                      actions={
                        <>
                          <MobileCardIconButton title="Detail" onClick={() => router.push(`/invoices/${inv.id}`)}><EyeIcon /></MobileCardIconButton>
                          {canDeleteInvoice(inv) && (
                            <MobileCardIconButton title="Hapus draft" danger onClick={() => setDeletingId(inv.id)}><TrashIcon /></MobileCardIconButton>
                          )}
                        </>
                      }
                    />
                    {inv.rab_id && (
                      <MobileCardRow label="RAB">
                        {rabs.find((r) => r.id === inv.rab_id)?.nama ?? "RAB"}
                      </MobileCardRow>
                    )}
                    <MobileCardRow label="Tgl Invoice">
                      {inv.invoice_date ? formatDate(inv.invoice_date) : "—"}
                    </MobileCardRow>
                    <MobileCardRow label="Jatuh Tempo">
                      {inv.due_date ? formatDate(inv.due_date) : "—"}
                    </MobileCardRow>
                    <MobileCardRow label="Total">{formatRupiah(inv.total_amount)}</MobileCardRow>
                    <MobileCardRow label="Terbayar">
                      <span className={outstanding > 0 ? "text-danger" : "text-success"}>
                        {formatRupiah(inv.paid_amount)}
                      </span>
                    </MobileCardRow>
                    <div className="flex items-center justify-between gap-3 pt-2 text-sm" onClick={(e) => e.stopPropagation()}>
                      <span className="text-faint">Status</span>
                      {statusControl(inv)}
                    </div>
                  </MobileCard>
                );
              })}
            </MobileCardList>
            <div className="mt-3 bg-white rounded-lg border border-line overflow-hidden">
              <Pagination
                page={page}
                totalPages={totalPages}
                from={from}
                to={to}
                total={total}
                pageSize={pageSize}
                onPageChange={goTo}
                onPageSizeChange={changePageSize}
              />
            </div>
          </>
        )}
      </div>

      {showAdd && (
        <InvoiceFormModal
          projects={projects}
          clients={clients}
          leads={leads}
          unpaidProjects={unpaidProjects}
          userId={user?.id}
          onSaved={async () => { await refetch(); setShowAdd(false); }}
          onClose={() => setShowAdd(false)}
        />
      )}

      {deletingId && (
        <DeleteConfirmModal
          title="Hapus invoice draft?"
          description="Invoice draft ini belum pernah dibayar dan akan dihapus permanen. Invoice yang sudah terkirim tidak bisa dihapus, hanya dibatalkan."
          saving={deleting}
          onConfirm={handleDelete}
          onClose={() => setDeletingId(null)}
        />
      )}

      {cancelling && (
        <CancelInvoiceModal
          invoiceId={cancelling.id}
          invoiceNumber={cancelling.invoice_number}
          onCancelled={async () => { await refetch(); setCancelling(null); }}
          onClose={() => setCancelling(null)}
        />
      )}
    </div>
  );
}
