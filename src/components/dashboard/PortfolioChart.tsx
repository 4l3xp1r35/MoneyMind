"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import { useI18n } from "@/components/I18nProvider";
import { tr } from "@/lib/i18n/dictionaries";
import { formatMoney, formatMoneyCompact } from "@/lib/money";
import Panel from "@/components/ui/Panel";
interface DataPoint {
  month: string;
  invested: number;
}

interface Props {
  data: DataPoint[];
}

function formatCurrency(value: number) {
  return formatMoneyCompact(value);
}

export default function PortfolioChart({ data }: Props) {
  const { t } = useI18n();
  const isEmpty = data.every((d) => d.invested === 0);

  return (
    <Panel title={t("Capital invested over time")} description={t("Cumulative net invested from trade history")}>
      {isEmpty ? (
        <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          {t("No trade history yet")}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 10, fill: "var(--chart-ink)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={formatCurrency}
              tick={{ fontSize: 10, fill: "var(--chart-ink)" }}
              axisLine={false}
              tickLine={false}
              width={46}
            />
            <Tooltip
              formatter={(value) => [formatMoney(Number(value)), tr("Invested")]}
              contentStyle={{
                borderRadius: "8px",
                border: "1px solid var(--chart-grid)",
                fontSize: "12px",
              }}
            />
            <Area
              type="monotone"
              dataKey="invested"
              stroke="var(--chart-invest)"
              strokeWidth={2.5}
              fill="var(--chart-invest)" fillOpacity={0.08}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Panel>
  );
}
