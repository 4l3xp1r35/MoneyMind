"use client";

import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

import { useI18n } from "@/components/I18nProvider";
import { tr } from "@/lib/i18n/dictionaries";
import { formatMoney, formatMoneyCompact } from "@/lib/money";
interface MonthData {
  month: string;
  income: number;
  expenses: number;
  savings: number;
}

interface Props {
  data: MonthData[];
}

function formatCurrency(value: number) {
  return formatMoneyCompact(value);
}

export default function IncomeExpenseChart({ data }: Props) {
  const { t } = useI18n();
  const isEmpty = data.every((d) => d.income === 0 && d.expenses === 0);

  return (
    <div className="border-t border-slate-200 dark:border-slate-800 pt-5 pb-2">
      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 mb-4">
        {t("Income and expenses, last 12 months")}
      </h2>
      {isEmpty ? (
        <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          {t("No transaction data yet")}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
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
              formatter={(value, name) => [
                formatMoney(Number(value)),
                tr(name === "income" ? "Income" : name === "expenses" ? "Expenses" : "Savings"),
              ]}
              contentStyle={{
                borderRadius: "8px",
                border: "1px solid var(--chart-grid)",
                fontSize: "12px",
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }}
              iconType="circle"
              iconSize={7}
              formatter={(value) =>
                tr(value === "income" ? "Income" : value === "expenses" ? "Expenses" : "Savings")
              }
            />
            <Area
              type="monotone"
              dataKey="income"
              stroke="var(--chart-in)"
              strokeWidth={2}
              fill="var(--chart-in)" fillOpacity={0.03}
              dot={false}
              activeDot={{ r: 4 }}
            />
            <Area
              type="monotone"
              dataKey="expenses"
              stroke="var(--chart-out)"
              strokeWidth={2}
              fill="none"
              dot={false}
              activeDot={{ r: 4 }}
            />
            <Line
              type="monotone"
              dataKey="savings"
              stroke="var(--chart-ink)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
              activeDot={{ r: 3 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
