import type { ReactNode } from "react";

/** Satu sel di strip angka bergaris tipis (lihat DESIGN.md → Deretan angka). */
export function StatCell({
  label,
  value,
  sub,
  valueClass = "text-ink",
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
}) {
  return (
    <div className="bg-white px-4 py-3 flex-1 min-w-[150px]">
      <p className="text-xs text-muted">{label}</p>
      <p className={`font-mono text-lg font-medium mt-0.5 truncate ${valueClass}`}>{value}</p>
      {sub && <p className="text-[11.5px] text-faint mt-0.5">{sub}</p>}
    </div>
  );
}

export function StatStrip({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      {title && <h3 className="text-xs font-medium text-muted">{title}</h3>}
      <div className="flex flex-wrap gap-px bg-line border border-line rounded-md overflow-hidden">{children}</div>
    </section>
  );
}
