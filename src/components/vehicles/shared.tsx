import { intlLocale } from "@/lib/i18n/dictionaries";

export type Energy = "ELECTRIC" | "GASOLINE" | "DIESEL" | "LPG" | "HYBRID";

export interface Vehicle {
  id: string; name: string; energy: Energy; kwhPrice: number;
  sessions: number; totalKwh: number; totalMinutes: number;
  refuels: number; totalLiters: number; totalFuelCost: number;
}
export interface Session { id: string; startAt: string; endAt: string | null; durationMin: number; energyKwh: number; cardNo: string | null; source: string }
/** `liters` is null on refuels linked from Transactions until filled in. */
export interface FuelEntry { id: string; date: string; liters: number | null; totalCost: number; description: string | null; odometerKm: number | null; station: string | null; source: string; transactionId: string | null }
export interface Reading { id: string; date: string; km: number }
export interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" }
export interface Wallet { id: string; name: string; icon: string; isDefault: boolean }

export const ENERGY_META: Record<Energy, { label: string; icon: string; charging: boolean; fuel: boolean }> = {
  ELECTRIC: { label: "Electric", icon: "⚡", charging: true, fuel: false },
  GASOLINE: { label: "Gasoline", icon: "⛽", charging: false, fuel: true },
  DIESEL:   { label: "Diesel", icon: "⛽", charging: false, fuel: true },
  LPG:      { label: "LPG", icon: "⛽", charging: false, fuel: true },
  HYBRID:   { label: "Plug-in hybrid", icon: "🔌", charging: true, fuel: true },
};

export const eur = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(n);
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
export const btnCls = "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white transition-colors disabled:opacity-50";
export const ghostCls = "px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50";
export const labelCls = "block text-xs font-medium text-slate-500 mb-1";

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

export function SafeStat({ label, value, sub, accent = false }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3">
      <p className="text-xs text-slate-500 uppercase tracking-wide font-medium mb-0.5">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${accent ? "text-emerald-600 dark:text-emerald-400" : "text-slate-800 dark:text-slate-100"}`}>{value}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}
