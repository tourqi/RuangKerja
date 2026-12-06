"use client";
import { useMemo } from "react";
import type { Invoice } from "@/types/db";
import { getInvoices } from "@/services/invoices";
import { activeInvoices } from "@/utils/invoiceCalculations";
import { useFetch } from "./useFetch";

/**
 * `invoices`: tanpa invoice yang dibatalkan — dipakai untuk semua total, piutang,
 * laporan, dan status lunas. `allInvoices`: termasuk yang dibatalkan — hanya untuk
 * daftar/detail invoice yang memang perlu menampilkannya.
 */
export function useInvoices() {
  const { data: allInvoices, loading, error, refetch } = useFetch<Invoice[]>("invoices", getInvoices, []);
  const invoices = useMemo(() => activeInvoices(allInvoices), [allInvoices]);
  return { invoices, allInvoices, loading, error, refetch };
}
