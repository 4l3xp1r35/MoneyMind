"use client";

import { useI18n } from "@/components/I18nProvider";
import { tr } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import MoreMenu from "@/components/MoreMenu";
import { formatMonth } from "@/components/mobile/MonthSwitcher";
import type { BudgetUnit } from "@/lib/budgetPeriod";
interface BudgetItem {
  categoryId: string;
  categoryName: string;
  /** Archived category still shown for its history */
  archived?: boolean;
  budgetId: string | null;
  amount?: number | null;
  intervalCount?: number;
  intervalUnit?: BudgetUnit;
  oneOff?: boolean;
  periodFrom?: string | null;
  periodTo?: string | null;
  limit: number | null;
  spent: number;
  remaining: number | null;
  percentage: number | null;
  status: "ok" | "warning" | "over" | "unset";
}

interface Props {
  item: BudgetItem;
  onEdit: (item: BudgetItem) => void;
  onDelete: (budgetId: string) => void;
  month: string;
}

const UNIT_LABEL: Record<BudgetUnit, string> = { DAY: "Day(s)", WEEK: "Week(s)", MONTH: "Month(s)", YEAR: "Year(s)" };
const EVERY_ONE: Record<BudgetUnit, string> = { DAY: "Daily", WEEK: "Weekly", MONTH: "Monthly", YEAR: "Yearly" };
const PER_UNIT: Record<BudgetUnit, string> = { DAY: "{amount} per day", WEEK: "{amount} per week", MONTH: "{amount} per month", YEAR: "{amount} per year" };

type T = (k: string, v?: Record<string, string | number>) => string;

/** "jun–ago 2026" or "dez 2026–nov 2027" */
function monthRange(from: string, to: string) {
  if (from === to) return `${formatMonth(from, "short")} ${from.slice(0, 4)}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${formatMonth(from, "short")}–${formatMonth(to, "short")} ${to.slice(0, 4)}`;
  return `${formatMonth(from, "short")} ${from.slice(0, 4)}–${formatMonth(to, "short")} ${to.slice(0, 4)}`;
}

/** Always says how the budget repeats: "Monthly", "Weekly · €10 per week", "Every 3 months · jun–ago 2026", "One-off · dez 2026". */
function periodText(item: BudgetItem, month: string, t: T) {
  if (!item.budgetId) return "";
  if (item.oneOff) return `${t("One-off")} · ${monthRange(month, month)}`;
  const n = item.intervalCount ?? 1, unit = item.intervalUnit ?? "MONTH";
  const every = n === 1 ? t(EVERY_ONE[unit]) : t("Every {n} {unit}", { n, unit: t(UNIT_LABEL[unit]).toLowerCase() });
  if (unit === "DAY" || unit === "WEEK") {
    if (!item.amount) return every;
    const per = n === 1 ? t(PER_UNIT[unit], { amount: formatMoney(item.amount) })
      : t("{amount} every {n} {unit}", { amount: formatMoney(item.amount), n, unit: t(UNIT_LABEL[unit]).toLowerCase() });
    return `${every} · ${per}`;
  }
  const { periodFrom: from, periodTo: to } = item;
  if (from && to && from !== to) return `${every} · ${monthRange(from, to)}`;
  return every;
}

// A budget is a hairline row: the bar and the figure carry the status; colour only when it needs attention
const statusStyles = {
  ok:      { bar: "bg-slate-500 dark:bg-slate-400", text: "text-slate-900 dark:text-slate-100" },
  warning: { bar: "bg-amber-500",                   text: "text-amber-700 dark:text-amber-400" },
  over:    { bar: "bg-red-500",                     text: "text-red-700 dark:text-red-400" },
  unset:   { bar: "bg-slate-300 dark:bg-slate-600", text: "text-slate-900 dark:text-slate-100" },
};

const statusLabel = { ok: "On track", warning: "Approaching", over: "Over budget", unset: "No limit" };

function fmt(n: number) {
  return formatMoney(n);
}

export default function BudgetCard({ item, onEdit, onDelete, month }: Props) {
  const { t } = useI18n();
  const s = statusStyles[item.status];
  const pct = Math.min(item.percentage ?? 0, 100);

  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onEdit(item)}
        aria-label={`${item.categoryName}, ${tr(statusLabel[item.status])}. ${item.budgetId ? t("Edit budget") : t("Set budget")}`}
        className="flex-1 min-w-0 py-3 text-left rounded-lg hover:bg-slate-100/70 dark:hover:bg-white/[0.04] -mx-2 px-2 transition-colors"
      >
        {/* Long names keep at least 8rem; when the amounts don't fit beside them they drop to the next line */}
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="flex-1 basis-32 min-w-0 text-[15px] font-medium text-slate-900 dark:text-slate-100 truncate">{item.categoryName}{item.archived && <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">· {t("archived")}</span>}</span>
          <span className="text-[15px] tabular-nums shrink-0 ml-auto">
            <span className={`font-semibold ${s.text}`}>{fmt(item.spent)}</span>
            {item.limit !== null && <span className="text-slate-600 dark:text-slate-400"> / {fmt(item.limit)}</span>}
          </span>
        </span>
        {item.limit !== null ? (
          <>
            <span className="block h-1 mt-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <span className={`block h-full rounded-full mm-progress ${s.bar}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="block mt-1.5 text-[13px] tabular-nums text-slate-600 dark:text-slate-400">
              {item.remaining !== null && item.remaining >= 0 && t("{amount} left", { amount: fmt(item.remaining) })}
              {item.remaining !== null && item.remaining < 0 && (
                <span className="text-red-700 dark:text-red-400">{t("{amount} over", { amount: fmt(Math.abs(item.remaining)) })}</span>
              )}
              {item.status === "warning" && <> · {tr(statusLabel.warning)}</>}
              {periodText(item, month, t) && <> · {periodText(item, month, t)}</>}
            </span>
          </>
        ) : (
          <span className="block mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">{t("Set limit →")}</span>
        )}
      </button>
      {!item.budgetId ? <span aria-hidden className="w-11 shrink-0" /> : (
        <MoreMenu label={t("Budget options")} items={[
          { label: t("Edit budget"), onSelect: () => onEdit(item) },
          { label: t("Remove budget"), onSelect: () => onDelete(item.budgetId!), danger: true },
        ]} />
      )}
    </li>
  );
}
