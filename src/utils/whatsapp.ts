import { normalizePhone } from "@/utils/clientImport";

/**
 * Link wa.me untuk nomor HP Indonesia, atau null kalau nomornya bukan nomor
 * seluler (WhatsApp cuma jalan di nomor 08…, bukan telepon rumah 021…).
 * `text` opsional: pesan yang langsung terisi di kolom chat.
 */
export function whatsappUrl(phone?: string | null, text?: string): string | null {
  if (!phone) return null;
  const digits = normalizePhone(phone);
  if (!digits.startsWith("08") || digits.length < 10 || digits.length > 13) return null;
  const base = `https://wa.me/62${digits.slice(1)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
