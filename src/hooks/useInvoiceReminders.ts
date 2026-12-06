"use client";
import { getLastInvoiceReminders } from "@/services/activityLog";
import { useFetch } from "./useFetch";

/** invoice_id → waktu pengingat WhatsApp terakhir. */
export function useInvoiceReminders() {
  const { data: lastReminders, loading, error, refetch } = useFetch<Record<string, string>>(
    "invoice-reminders",
    getLastInvoiceReminders,
    {}
  );
  return { lastReminders, loading, error, refetch };
}
