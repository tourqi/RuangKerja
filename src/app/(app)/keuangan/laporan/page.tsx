import { Suspense } from "react";
import LaporanKeuanganPage from "@/features/keuangan/LaporanKeuanganPage";

export const metadata = { title: "Laporan Keuangan – Interior ERP" };

export default function Page() {
  // Tab disimpan di ?tab= (useSearchParams) — butuh Suspense di route statis.
  return (
    <Suspense>
      <LaporanKeuanganPage />
    </Suspense>
  );
}
