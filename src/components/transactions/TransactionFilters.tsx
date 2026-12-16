"use client";

import { useI18n } from "@/components/I18nProvider";
import { categoryFits, isUncategorizedName } from "@/lib/categories";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/dictionaries";
interface Category {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE" | "BOTH";
  archivedAt?: string | null;
}

export type Period = "month" | "30d" | "3m" | "12m" | "ytd" | "lastYear" | "custom" | "all";

/** categoryId value for "still to categorize" (the "Unknown" bucket): sent as `uncategorized=true`. */
export const UNCATEGORIZED_FILTER = "__uncategorized";

export interface Filters {
  search: string;
  direction: "" | "INCOME" | "EXPENSE";
  categoryId: string;
  period: Period;
  month: string; // YYYY-MM, used when period = "month"
  from: string;  // YYYY-MM-DD, used for the range presets and "custom"
  to: string;
}

interface Props {
  filters: Filters;
  categories: Category[];
  onChange: (f: Filters) => void;
  onReset: () => void;
}

const PERIOD_LABELS: Record<Period, string> = {
  month: "Month",
  "30d": "Last 30 days",
  "3m": "Last 3 months",
  "12m": "Last 12 months",
  ytd: "This year",
  lastYear: "Last year",
  custom: "Custom range",
  all: "All time",
};

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Date range a preset stands for, as of today. */
function presetRange(p: Period): { from: string; to: string } {
  const now = new Date();
  const today = ymd(now);
  switch (p) {
    case "30d": { const d = new Date(now); d.setDate(d.getDate() - 29); return { from: ymd(d), to: today }; }
    case "3m":  { const d = new Date(now); d.setMonth(d.getMonth() - 3); d.setDate(d.getDate() + 1); return { from: ymd(d), to: today }; }
    case "12m": { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1); return { from: ymd(d), to: today }; }
    case "ytd": return { from: `${now.getFullYear()}-01-01`, to: today };
    case "lastYear": return { from: `${now.getFullYear() - 1}-01-01`, to: `${now.getFullYear() - 1}-12-31` };
    default: return { from: "", to: "" };
  }
}

/** Query params for the selected period (month, from/to, or nothing for all time). */
export function periodParams(f: Filters): Record<string, string> {
  if (f.period === "all") return {};
  if (f.period === "month") return f.month ? { month: f.month } : {};
  const out: Record<string, string> = {};
  if (f.from) out.from = f.from;
  if (f.to) out.to = f.to;
  return out;
}

/** Human label for the selected period, e.g. "1 Jan 2026 – 4 Dec 2026". */
export function periodLabel(f: Filters): string {
  const fmtDay = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" });
  if (f.period === "all") return tr("All time");
  if (f.period === "month") {
    if (!f.month) return tr("All time");
    const [y, m] = f.month.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(intlLocale(), { month: "long", year: "numeric" });
  }
  if (f.from && f.to) return `${fmtDay(f.from)} – ${fmtDay(f.to)}`;
  if (f.from) return tr("From {date}", { date: fmtDay(f.from) });
  if (f.to) return tr("Until {date}", { date: fmtDay(f.to) });
  return tr("All time");
}

export function defaultFilters(): Filters {
  return {
    search: "",
    direction: "",
    categoryId: "",
    period: "month",
    month: currentMonth(),
    from: "",
    to: "",
  };
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const controlCls =
  "py-2 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500";

export default function TransactionFilters({ filters, categories, onChange, onReset }: Props) {
  const { t } = useI18n();
  function set(key: keyof Filters, value: string) {
    onChange({ ...filters, [key]: value });
  }

  const visibleCategories =
    filters.direction
      ? categories.filter((c) => categoryFits(c, filters.direction as "INCOME" | "EXPENSE"))
      : categories;

  const hasActiveFilters =
    filters.search || filters.direction || filters.categoryId ||
    filters.period !== "month" || filters.month !== currentMonth();

  function setPeriod(p: Period) {
    if (p === "month") onChange({ ...filters, period: p, month: filters.month || currentMonth() });
    else if (p === "custom") {
      // Start the custom range from whatever is on screen now
      const seed = filters.period === "month" && filters.month
        ? (() => { const [y, m] = filters.month.split("-").map(Number); return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }; })()
        : { from: filters.from, to: filters.to };
      onChange({ ...filters, period: p, ...seed });
    }
    else onChange({ ...filters, period: p, ...presetRange(p) });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Search */}
      <div className="relative flex-1 min-w-[180px]">
        <svg
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
          width="14" height="14" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          placeholder={t("Search description…")}
          value={filters.search}
          onChange={(e) => set("search", e.target.value)}
          className="w-full pl-8 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 placeholder-slate-600 dark:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
        />
      </div>

      {/* Direction pills */}
      <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-sm">
        {([["", "All"], ["INCOME", "Income"], ["EXPENSE", "Expenses"]] as const).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => {
              set("direction", val);
              // reset category when direction changes
              onChange({ ...filters, direction: val, categoryId: "" });
            }}
            className={`px-3 py-2 font-medium transition-colors ${
              filters.direction === val
                ? val === "INCOME"
                  ? "bg-emerald-700 text-white"
                  : val === "EXPENSE"
                  ? "bg-red-600 text-white"
                  : "bg-slate-700 text-white"
                : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {/* Category */}
      <select
        aria-label={t("Category")}
        value={filters.categoryId}
        onChange={(e) => set("categoryId", e.target.value)}
        className="py-2 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
      >
        <option value="">{t("All categories")}</option>
        <option value={UNCATEGORIZED_FILTER}>{t("To categorize")}</option>
        {visibleCategories.filter((c) => !isUncategorizedName(c.name)).map((c) => (
          <option key={c.id} value={c.id}>{c.archivedAt ? `${c.name} (${t("archived")})` : c.name}</option>
        ))}
      </select>

      {/* Period */}
      <div className="flex flex-wrap items-center gap-2">
        <select value={filters.period} onChange={(e) => setPeriod(e.target.value as Period)} className={controlCls} aria-label={t("Period")}>
          {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
            <option key={p} value={p}>{tr(PERIOD_LABELS[p])}</option>
          ))}
        </select>

        {filters.period === "month" && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => set("month", shiftMonth(filters.month || currentMonth(), -1))}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-600" aria-label={t("Previous month")}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <input type="month" aria-label={t("Month")} value={filters.month} onChange={(e) => set("month", e.target.value)} className={controlCls} />
            <button type="button" onClick={() => set("month", shiftMonth(filters.month || currentMonth(), 1))}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-600" aria-label={t("Next month")}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        )}

        {filters.period !== "month" && filters.period !== "all" && (
          <div className="flex items-center gap-1.5">
            {/* Editing a preset's dates turns it into a custom range */}
            <input type="date" value={filters.from} max={filters.to || undefined}
              onChange={(e) => onChange({ ...filters, period: "custom", from: e.target.value })}
              className={controlCls} aria-label={t("From")} />
            <span className="text-slate-500 dark:text-slate-400 text-sm">–</span>
            <input type="date" value={filters.to} min={filters.from || undefined}
              onChange={(e) => onChange({ ...filters, period: "custom", to: e.target.value })}
              className={controlCls} aria-label={t("To")} />
          </div>
        )}
      </div>

      {/* Reset */}
      {hasActiveFilters && (
        <button
          type="button"
          onClick={onReset}
          className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 underline underline-offset-2 transition-colors"
        >
          {t("Reset")}
        </button>
      )}
    </div>
  );
}
