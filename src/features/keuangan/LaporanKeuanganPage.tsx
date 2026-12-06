"use client";
import { useGeneralExpenses } from "@/hooks/useGeneralExpenses";
import { useAllExpenses } from "@/hooks/useExpenses";
import { useAllPayments } from "@/hooks/usePayments";
import { useInvoices } from "@/hooks/useInvoices";
import { useProjects } from "@/hooks/useProjects";
import { useClients } from "@/hooks/useClients";
import { useApprovedRabTotals } from "@/hooks/useRab";
import { DetailTabs, useTabParam } from "@/components/DetailTabs";
import { getProjectValue as computeProjectValue } from "@/utils/projectValue";
import { LaporanKeuangan } from "./LaporanKeuangan";
import { LabaRugiProject } from "./LabaRugiProject";
import { LabaRugiPerusahaan } from "./LabaRugiPerusahaan";

const TAB_KEYS = ["aruskas", "labarugi", "project"] as const;

export default function LaporanKeuanganPage() {
  const { expenses: generalExpenses } = useGeneralExpenses();
  const { expenses: projectExpenses } = useAllExpenses();
  const { payments } = useAllPayments();
  // `invoices` sudah tanpa invoice yang dibatalkan; `allInvoices` hanya untuk mencari nomor/klien pembayaran.
  const { invoices, allInvoices } = useInvoices();
  const { projects } = useProjects();
  const { clients } = useClients();
  const { totals: rabTotals } = useApprovedRabTotals();
  const [tab, setTab] = useTabParam(TAB_KEYS, "aruskas");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Laporan Keuangan</h1>
        <p className="text-sm text-muted mt-0.5">
          Arus kas, laba rugi bulanan, dan laba per project
        </p>
      </div>
      <DetailTabs
        tabs={[
          { key: "aruskas", label: "Arus Kas" },
          { key: "labarugi", label: "Laba Rugi" },
          { key: "project", label: "Laba per Project" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "aruskas" ? (
        <LaporanKeuangan
          payments={payments ?? []}
          projectExpenses={projectExpenses ?? []}
          generalExpenses={generalExpenses ?? []}
          invoices={allInvoices ?? []}
          projects={projects ?? []}
          clients={clients ?? []}
        />
      ) : tab === "labarugi" ? (
        <LabaRugiPerusahaan
          payments={payments ?? []}
          invoices={invoices ?? []}
          projectExpenses={projectExpenses ?? []}
          generalExpenses={generalExpenses ?? []}
        />
      ) : (
        <LabaRugiProject
          projects={projects ?? []}
          expenses={projectExpenses ?? []}
          invoices={invoices ?? []}
          clients={clients ?? []}
          getProjectValue={(p) => computeProjectValue(p, rabTotals)}
        />
      )}
    </div>
  );
}
