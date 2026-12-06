"use client";
import { useGeneralExpenses } from "@/hooks/useGeneralExpenses";
import { DetailTabs, useTabParam } from "@/components/DetailTabs";
import { PengeluaranUmumTable } from "./PengeluaranUmumTable";
import { BiayaProjectTable } from "./BiayaProjectTable";

const TAB_KEYS = ["umum", "project"] as const;

/** Semua uang keluar: biaya umum (kantor, marketing, gaji) dan biaya per proyek. */
export default function PengeluaranPage() {
  const { expenses, loading, refetch } = useGeneralExpenses();
  const [tab, setTab] = useTabParam(TAB_KEYS, "umum");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Pengeluaran</h1>
        <p className="text-sm text-muted mt-0.5">
          Biaya umum kantor dan biaya per proyek dalam satu tempat
        </p>
      </div>
      <DetailTabs
        tabs={[
          { key: "umum", label: "Biaya Umum" },
          { key: "project", label: "Biaya Project" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "umum" ? (
        <PengeluaranUmumTable expenses={expenses ?? []} loading={loading} onRefresh={refetch} />
      ) : (
        <BiayaProjectTable />
      )}
    </div>
  );
}
