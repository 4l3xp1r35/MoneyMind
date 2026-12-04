"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useI18n } from "@/components/I18nProvider";
import { cardCls, eur, monthLabel } from "./shared";

export interface MonthSpend { month: string; charging: number; fuel: number }

/* Categorical slots 1 (blue) and 2 (orange), validated on the app's light (#ffffff) and dark (#0f172a)
   surfaces with the dataviz palette checker — dark mode uses its own stepped values. */
const SERIES = [
  { key: "charging" as const, label: "Charging", cls: "[--c:#2a78d6] dark:[--c:#3987e5]" },
  { key: "fuel" as const, label: "Fuel", cls: "[--c:#eb6834] dark:[--c:#d95926]" },
];

export default function SpendingChart({ data }: { data: MonthSpend[] }) {
  const { t } = useI18n();
  const series = SERIES.filter((s) => data.some((d) => d[s.key] > 0));
  const total = data.reduce((n, d) => n + d.charging + d.fuel, 0);

  return (
    <div className={`${cardCls} p-5`}>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {series.length === 1 ? t(series[0].key === "charging" ? "Charging cost per month" : "Fuel cost per month") : t("Vehicle costs per month")}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{t("Last {n} months · {total} in total", { n: data.length, total: eur(total) })}</p>
        </div>
        {/* Legend (always shown for 2 series), with each series' total as its direct label */}
        {series.length > 1 && (
          <ul className="flex items-center gap-4 text-xs">
            {series.map((s) => (
              <li key={s.key} className={`flex items-center gap-1.5 text-slate-600 dark:text-slate-300 ${s.cls}`}>
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--c)]" aria-hidden />
                {t(s.label)} <span className="text-slate-400 tabular-nums">{eur(data.reduce((n, d) => n + d[s.key], 0))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {total === 0 ? (
        <p className="py-12 text-center text-sm text-slate-400">{t("No costs yet")}</p>
      ) : (
        <div className="h-64 [--surface:#ffffff] dark:[--surface:#0f172a] [--grid:#e2e8f0] dark:[--grid:#1e293b] [--ink:#64748b] dark:[--ink:#94a3b8]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="month" tickFormatter={(k: string) => monthLabel(k, "short")} tick={{ fontSize: 11, fill: "var(--ink)" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k €` : `${Math.round(v)} €`)} tick={{ fontSize: 11, fill: "var(--ink)" }} axisLine={false} tickLine={false} width={54} />
              <Tooltip
                cursor={{ fill: "var(--grid)", opacity: 0.5 }}
                content={({ active, label, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as MonthSpend;
                  return (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1 capitalize">{monthLabel(String(label))}</p>
                      {series.map((s) => (
                        <p key={s.key} className={`flex items-center gap-1.5 text-slate-600 dark:text-slate-300 ${s.cls}`}>
                          <span className="w-2 h-2 rounded-sm bg-[var(--c)]" aria-hidden />
                          {t(s.label)}: <span className="tabular-nums font-medium">{eur(row[s.key])}</span>
                        </p>
                      ))}
                      {series.length > 1 && <p className="mt-1 text-slate-500">{t("Total")}: <span className="tabular-nums font-semibold">{eur(row.charging + row.fuel)}</span></p>}
                    </div>
                  );
                }}
              />
              {series.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} stackId="cost" name={t(s.label)}
                  className={s.cls} fill="var(--c)" stroke="var(--surface)" strokeWidth={2}
                  radius={i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} maxBarSize={36} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
