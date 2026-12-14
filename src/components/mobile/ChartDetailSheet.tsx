"use client";

import { BarChart, Bar, Cell, XAxis, ResponsiveContainer } from "recharts";
import Sheet from "@/components/mobile/Sheet";
import { formatMonth } from "@/components/mobile/MonthSwitcher";
import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";

/** DESIGN.md tokens for chart marks: ledger-green-chart (3.7:1 on white, 4.3:1 on slate-900) and outflow-red. */
const CHART_INCOME = "#059669";
const CHART_EXPENSES = "#ef4444";

export interface MonthPoint {
  key: string;   // "YYYY-MM"
  month: string; // label
  income: number;
  expenses: number;
}

/**
 * 12-month detail: totals, a bigger chart and a row per month (tap a bar or row to open that month).
 * Loaded on demand (next/dynamic) so the home screen doesn't ship the chart library.
 * The chart is a visual summary; the month list below carries the same figures as real buttons.
 */
export default function ChartDetailSheet({ data, selected, onPick, onClose }: { data: MonthPoint[]; selected: string; onPick: (key: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const income = data.reduce((n, d) => n + d.income, 0);
  const expenses = data.reduce((n, d) => n + d.expenses, 0);
  const active = data.filter((d) => d.income || d.expenses);
  const saved = income - expenses;
  const rate = income > 0 ? Math.round((saved / income) * 100) : null;
  const worst = active.reduce<MonthPoint | null>((w, d) => (!w || d.expenses > w.expenses ? d : w), null);

  return (
    <Sheet onClose={onClose} title={t("Last 12 months")}>
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-2">
          {[
            { label: t("Income"), value: formatMoney(income), tone: "text-emerald-700 dark:text-emerald-400" },
            { label: t("Expenses"), value: formatMoney(expenses), tone: "text-red-700 dark:text-red-400" },
            { label: t("Saved"), value: formatMoney(saved), tone: saved >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-700 dark:text-red-400", sub: rate !== null ? t("{n}% of income", { n: rate }) : undefined },
            { label: t("Average expenses / month"), value: formatMoney(active.length ? expenses / active.length : 0), tone: "text-slate-900 dark:text-slate-100" },
          ].map((c) => (
            <div key={c.label} className="rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 px-4 py-3">
              <dt className="text-sm text-slate-600 dark:text-slate-400">{c.label}</dt>
              <dd className={`text-lg font-semibold tabular-nums ${c.tone}`}>{c.value}</dd>
              {c.sub && <dd className="text-sm text-slate-600 dark:text-slate-400">{c.sub}</dd>}
            </div>
          ))}
        </dl>

        {/* Axis labels take currentColor, so they follow the theme */}
        <div aria-hidden className="rounded-2xl bg-slate-200/40 dark:bg-slate-800/40 px-2 pt-3 pb-1 select-none text-slate-600 dark:text-slate-400">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }} barGap={1} accessibilityLayer={false}
              onClick={(e) => { const i = Number(e?.activeTooltipIndex); if (data[i]) onPick(data[i].key); }}>
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: "currentColor" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <Bar dataKey="income" fill={CHART_INCOME} radius={[3, 3, 0, 0]} maxBarSize={10}>
                {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.55} />)}
              </Bar>
              <Bar dataKey="expenses" fill={CHART_EXPENSES} radius={[3, 3, 0, 0]} maxBarSize={10}>
                {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.55} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        {worst && <p className="text-sm text-slate-600 dark:text-slate-400 text-center -mt-2">{t("Month with most expenses: {month} ({amount})", { month: formatMonth(worst.key), amount: formatMoney(worst.expenses) })}</p>}

        <ul className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl bg-slate-200/40 dark:bg-slate-800/40 overflow-hidden">
          {[...data].reverse().map((d) => {
            const bal = d.income - d.expenses;
            return (
              <li key={d.key}>
                <button onClick={() => onPick(d.key)} aria-current={d.key === selected ? "date" : undefined}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-slate-300/60 dark:active:bg-slate-700/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${d.key === selected ? "bg-slate-300/40 dark:bg-slate-700/40" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-semibold text-slate-900 dark:text-slate-100 capitalize">{formatMonth(d.key)}</p>
                    <p className="text-sm tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-400">{formatMoney(d.income, { sign: "always" })}</span> <span aria-hidden className="text-slate-600 dark:text-slate-400">·</span> <span className="text-red-700 dark:text-red-400">{formatMoney(-d.expenses)}</span>
                    </p>
                  </div>
                  <p className={`text-base font-semibold tabular-nums ${bal >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-700 dark:text-red-400"}`}>{formatMoney(bal, { sign: "always" })}</p>
                  <span aria-hidden className="text-lg text-slate-600 dark:text-slate-400">›</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}
