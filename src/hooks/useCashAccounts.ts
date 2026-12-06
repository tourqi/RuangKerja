"use client";
import { useMemo } from "react";
import type { CashAccount, CashTransfer } from "@/types/db";
import { getCashAccounts, getCashTransfers } from "@/services/cashAccounts";
import { defaultAccountId } from "@/utils/cashAccountCalculations";
import { useFetch } from "./useFetch";

/** `accounts`: semua akun. `activeAccounts`: untuk pilihan di form. `defaultId`: terpilih otomatis di form. */
export function useCashAccounts() {
  const { data: accounts, loading, error, refetch } = useFetch<CashAccount[]>("cash-accounts", getCashAccounts, []);
  const activeAccounts = useMemo(() => accounts.filter((a) => a.is_active), [accounts]);
  const defaultId = useMemo(() => defaultAccountId(accounts), [accounts]);
  return { accounts, activeAccounts, defaultId, loading, error, refetch };
}

export function useCashTransfers() {
  const { data: transfers, loading, error, refetch } = useFetch<CashTransfer[]>("cash-transfers", getCashTransfers, []);
  return { transfers, loading, error, refetch };
}
