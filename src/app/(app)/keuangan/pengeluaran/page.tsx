import { Suspense } from "react";
import PengeluaranPage from "@/features/keuangan/PengeluaranPage";

export const metadata = { title: "Pengeluaran – Interior ERP" };

export default function Page() {
  // Tab disimpan di ?tab= (useSearchParams) — butuh Suspense di route statis.
  return (
    <Suspense>
      <PengeluaranPage />
    </Suspense>
  );
}
