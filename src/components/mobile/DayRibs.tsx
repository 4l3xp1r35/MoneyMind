"use client";

import { useI18n } from "@/components/I18nProvider";
import { dateFromKey, formatMoney } from "@/lib/money";
import { intlLocale } from "@/lib/i18n/dictionaries";

export type DailyTotals = Record<string, { income: number; expenses: number }>;

/**
 * The month as a row of ribs, one per day: a rib's height is what was spent that day.
 * Today is lit, days still to come are short dashed stubs, a day with income carries a
 * green mark at its foot. Tapping a rib jumps to that day in the list.
 */
export default function DayRibs({ month, daily, today, loading, onPick }: {
  month: string;            // "YYYY-MM"
  daily: DailyTotals | null;
  today: string;            // "YYYY-MM-DD"
  loading: boolean;
  onPick: (day: string) => void;
}) {
  const { t } = useI18n();
  const [y, m] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const keys = Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const max = Math.max(1, ...keys.map((k) => daily?.[k]?.expenses ?? 0));
  const ticks = [1, 8, 15, 22, days];

  return (
    <div className="mt-4">
      <div role="list" aria-label={t("Spending per day")} aria-busy={loading || undefined}
        className="relative h-28 flex items-end gap-[3px] border-b border-oriente-ink/80 dark:border-slate-400/70">
        {keys.map((k, i) => {
          const d = daily?.[k];
          const spent = d?.expenses ?? 0;
          const future = k > today;
          const isToday = k === today;
          const h = loading ? 12 : future ? 6 : spent > 0 ? Math.max(8, (spent / max) * 100) : 4;
          const day = dateFromKey(k).toLocaleDateString(intlLocale(), { weekday: "long", day: "numeric" });
          const label = future
            ? day
            : `${day}: ${spent ? t("spent {amount}", { amount: formatMoney(spent) }) : t("nothing spent")}${d?.income ? `, ${t("received {amount}", { amount: formatMoney(d.income) })}` : ""}`;
          return (
            <div role="listitem" key={k} className="relative flex-1 h-full flex items-end">
              <button type="button" disabled={future || loading || (!spent && !d?.income)}
                onClick={() => onPick(k)} aria-label={label}
                className="group relative w-full h-full flex items-end rounded-t-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oriente disabled:cursor-default">
                <span aria-hidden style={{ height: `${h}%`, transitionDelay: `${i * 8}ms` }}
                  className={`block w-full rounded-t-[5px] transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    loading ? "bg-slate-300/60 dark:bg-slate-700/60 animate-pulse motion-reduce:animate-none"
                    : future ? "border border-b-0 border-dashed border-slate-300 dark:border-slate-700"
                    : isToday ? "bg-oriente dark:bg-oriente-lit shadow-[0_-6px_16px_-4px_rgb(14_116_144/0.45)] dark:shadow-[0_-6px_18px_-4px_rgb(34_184_214/0.5)]"
                    : "bg-gradient-to-b from-oriente/55 to-oriente/15 border border-b-0 border-oriente/35 group-active:from-oriente/80 dark:from-oriente-lit/45 dark:to-oriente-lit/10 dark:border-oriente-lit/30"
                  }`} />
                {!!d?.income && !future && (
                  <span aria-hidden className="absolute left-1/2 -translate-x-1/2 -bottom-[5px] w-[5px] h-[5px] rounded-full bg-emerald-600 dark:bg-emerald-400 ring-2 ring-white dark:ring-slate-900" />
                )}
              </button>
            </div>
          );
        })}
      </div>
      <div aria-hidden className="relative h-5 mt-1.5 text-xs font-medium tabular-nums text-slate-600 dark:text-slate-400">
        {ticks.map((n) => (
          <span key={n} className="absolute -translate-x-1/2" style={{ left: `${((n - 0.5) / days) * 100}%` }}>{n}</span>
        ))}
      </div>
    </div>
  );
}
