import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";

export type Energy = "ELECTRIC" | "GASOLINE" | "DIESEL" | "LPG" | "HYBRID";

export interface Vehicle {
  id: string; name: string; energy: Energy; kwhPrice: number;
  /** Last tyre change: odometer value and day ("YYYY-MM-DD"), when known */
  tiresKm: number | null; tiresDate: string | null;
  sessions: number; totalKwh: number; totalMinutes: number;
  /** Sum of each session's cost (paid, or kWh × the tariff of its day) */
  totalChargingCost: number;
  refuels: number; totalLiters: number; totalFuelCost: number;
}
/** What the vehicle form submits; the tyre fields only when editing. */
export interface VehicleInput { name: string; energy: Energy; tiresKm?: number | null; tiresDate?: string | null }
/** `cost` = what was paid (`paid`, if typed in) or kWh × the tariff of that day. */
export interface Session { id: string; startAt: string; endAt: string | null; durationMin: number; energyKwh: number; cardNo: string | null; source: string; cost: number; paid: number | null }
/** `liters` is null on refuels linked from Transactions until filled in. */
export interface FuelEntry { id: string; date: string; liters: number | null; totalCost: number; description: string | null; odometerKm: number | null; station: string | null; source: string; transactionId: string | null }
export interface Reading { id: string; date: string; km: number }
export interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }
export interface Wallet { id: string; name: string; icon: string; isDefault: boolean }

export const ENERGY_META: Record<Energy, { label: string; icon: string; charging: boolean; fuel: boolean }> = {
  ELECTRIC: { label: "Electric", icon: "⚡", charging: true, fuel: false },
  GASOLINE: { label: "Gasoline", icon: "⛽", charging: false, fuel: true },
  DIESEL:   { label: "Diesel", icon: "⛽", charging: false, fuel: true },
  LPG:      { label: "LPG", icon: "⛽", charging: false, fuel: true },
  HYBRID:   { label: "Plug-in hybrid", icon: "🔌", charging: true, fuel: true },
};

export const eur = (n: number) => formatMoney(n);
export const num = (n: number, d = 2) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: d }).format(n);
export const kwh = (n: number) => `${num(n)} kWh`;
export const liters = (n: number) => `${num(n)} L`;
export const km = (n: number) => `${num(n, 0)} km`;
export const dateTime = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const dateOnly = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" });
export const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
export const monthKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
export const monthLabel = (key: string, style: "long" | "short" = "long") => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(intlLocale(), style === "long" ? { month: "long", year: "numeric" } : { month: "short", year: "2-digit" });
};
export const toDateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "YYYY-MM-DD" from a date input → ISO at local noon (avoids the date shifting across time zones). */
export const dateInputToIso = (v: string) => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d, 12, 0).toISOString(); };

export const cardCls = "bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm";
export const inputCls = "px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
export const btnCls = "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50";
export const ghostCls = "px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50";
export const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";

/** All odometer points (manual readings + km typed at refuels), oldest first. */
export function odometerPoints(readings: Reading[], fuel: FuelEntry[]): { t: number; km: number }[] {
  return [
    ...readings.map((r) => ({ t: new Date(r.date).getTime(), km: r.km })),
    ...fuel.filter((f) => f.odometerKm !== null).map((f) => ({ t: new Date(f.date).getTime(), km: f.odometerKm as number })),
  ].sort((a, b) => a.t - b.t || a.km - b.km);
}

/** Km driven per month: last reading of the month minus the last reading before it. */
export function kmByMonth(points: { t: number; km: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  let prev: number | null = null;
  const lastInMonth = new Map<string, number>();
  for (const p of points) lastInMonth.set(monthKey(new Date(p.t).toISOString()), p.km);
  const firstInMonth = new Map<string, number>();
  for (const p of points) { const k = monthKey(new Date(p.t).toISOString()); if (!firstInMonth.has(k)) firstInMonth.set(k, p.km); }
  for (const [k, last] of [...lastInMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const start = prev ?? firstInMonth.get(k)!;
    out.set(k, Math.max(0, last - start));
    prev = last;
  }
  return out;
}

/** One line with the last tyre change and the km driven on those tyres. Nothing when never recorded. */
export function TiresInfo({ vehicle, lastKm, className = "" }: { vehicle: Vehicle; lastKm: number | null; className?: string }) {
  const { t } = useI18n();
  if (vehicle.tiresKm === null) return null;
  return (
    <p className={`text-sm text-slate-500 dark:text-slate-400 ${className}`}>
      {[
        t("Tyres changed at {km}", { km: km(vehicle.tiresKm) }),
        vehicle.tiresDate && dateOnly(dateInputToIso(vehicle.tiresDate)),
        lastKm !== null && lastKm > vehicle.tiresKm && t("{km} ago", { km: km(lastKm - vehicle.tiresKm) }),
      ].filter(Boolean).join(" · ")}
    </p>
  );
}

export function SafeStat({ label, value, sub, accent = false }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3">
      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-0.5">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${accent ? "text-emerald-700 dark:text-emerald-400" : "text-slate-800 dark:text-slate-100"}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Row actions & bulk delete ────────────────────────────────────────────────

const EditIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
);
const TrashIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4h6v2" /></svg>
);

/** 40×40 touch-friendly row action, always visible. */
export function IconButton({ kind, label, onClick, disabled }: { kind: "edit" | "delete"; label: string; onClick: () => void; disabled?: boolean }) {
  const color = kind === "delete"
    ? "text-slate-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 focus-visible:text-red-600"
    : "text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 focus-visible:text-emerald-600";
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}
      className={`inline-flex items-center justify-center w-10 h-10 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-40 ${color}`}>
      {kind === "delete" ? <TrashIcon /> : <EditIcon />}
    </button>
  );
}

export const checkboxCls = "w-5 h-5 rounded border-slate-300 dark:border-slate-600 accent-emerald-500 cursor-pointer";

/** Selected row ids; ids that disappear from the list are dropped automatically. */
export function useSelection(ids: string[]) {
  const key = ids.join(",");
  const idSet = useMemo(() => new Set(ids), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => idSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [idSet]);
  const allSelected = ids.length > 0 && selected.size === ids.length;
  return {
    selected,
    allSelected,
    someSelected: selected.size > 0 && !allSelected,
    toggle: (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    toggleAll: () => setSelected(allSelected ? new Set() : new Set(ids)),
    clear: () => setSelected(new Set()),
  };
}

/** DELETE `url` for the selected ids (body) or for everything (?all=1). Returns the error text, if any. */
export async function bulkDelete(url: string, target: string[] | "all"): Promise<string | null> {
  const res = target === "all"
    ? await fetch(`${url}${url.includes("?") ? "&" : "?"}all=1`, { method: "DELETE" })
    : await fetch(url, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: target }) });
  if (res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return (data as { error?: string }).error ?? "Unknown error";
}

/** Toolbar above a list: "N selected · Delete selected · Clear" + "Delete all". */
export function BulkBar({ t, total, selectedCount, busy, onDeleteSelected, onDeleteAll, onClear }: {
  t: (k: string, v?: Record<string, string | number>) => string;
  total: number; selectedCount: number; busy: boolean;
  onDeleteSelected: () => void; onDeleteAll: () => void; onClear: () => void;
}) {
  if (total === 0) return null;
  const danger = "inline-flex items-center gap-1.5 min-h-10 px-3 text-sm font-medium rounded-lg transition-colors disabled:opacity-40";
  return (
    <div className="flex items-center gap-2 flex-wrap px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
      {selectedCount > 0 ? (
        <>
          <span className="text-sm text-slate-600 dark:text-slate-300 font-medium">{t("{n} selected", { n: selectedCount })}</span>
          <button type="button" onClick={onDeleteSelected} disabled={busy} className={`${danger} bg-red-600 hover:bg-red-700 text-white`}>
            <TrashIcon /> {t("Delete selected")}
          </button>
          <button type="button" onClick={onClear} disabled={busy} className="min-h-10 px-3 text-sm text-slate-500 dark:text-slate-400 hover:underline">{t("Clear selection")}</button>
        </>
      ) : (
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("Tick rows to delete several at once.")}</span>
      )}
      <button type="button" onClick={onDeleteAll} disabled={busy}
        className={`${danger} ml-auto border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40`}>
        {t("Delete all ({n})", { n: total })}
      </button>
    </div>
  );
}

/**
 * Same top card for every way of adding data (charging, refuels): title + one line of help on the left,
 * buttons on the right — the main import first, the other options after, "+ Add" by hand last.
 */
export function ActionCard({ icon, title, description, children }: { icon: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <div className={`${cardCls} p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{icon} {title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
      </div>
      <div className="flex gap-2 flex-wrap shrink-0">{children}</div>
    </div>
  );
}

/** Title strip at the top of a list card. */
export function ListTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-medium text-slate-500 dark:text-slate-400 px-4 py-3 border-b border-slate-100 dark:border-slate-800">{children}</p>;
}
