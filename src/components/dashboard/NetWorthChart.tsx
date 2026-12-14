"use client";

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

import { useI18n } from "@/components/I18nProvider";
import { tr } from "@/lib/i18n/dictionaries";
import { formatMoney, formatMoneyCompact } from "@/lib/money";
interface Props {
  data: { month: string; netWorth: number }[];
  /** Name of the account when the dashboard shows a single account (its balance over time). */
  accountName?: string | null;
}

function formatCurrency(value: number) {
  return formatMoneyCompact(value);
}

export default function NetWorthChart({ data, accountName }: Props) {
  const { t } = useI18n();
  const isEmpty = data.every((d) => d.netWorth === 0);

  return (
    <div className="border-t border-slate-200 dark:border-slate-800 pt-5 pb-2">
      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 mb-0.5">{accountName ? t("Balance of {name}", { name: accountName }) : t("Net worth over time")}</h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{accountName ? t("End-of-month balance, transfers included") : t("Cumulative savings + portfolio cost basis")}</p>
      {isEmpty ? (
        <div className="h-48 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">{t("No data yet")}</div>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--chart-ink)" }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={formatCurrency} tick={{ fontSize: 10, fill: "var(--chart-ink)" }} axisLine={false} tickLine={false} width={46} />
            <Tooltip
              formatter={(v) => [formatMoney(Number(v)), tr("Net Worth")]}
              contentStyle={{ borderRadius: "8px", border: "1px solid var(--chart-grid)", fontSize: "12px" }}
            />
            <Area type="monotone" dataKey="netWorth" stroke="var(--chart-in)" strokeWidth={2.5} fill="var(--chart-in)" fillOpacity={0.08} dot={false} activeDot={{ r: 4 }} />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
