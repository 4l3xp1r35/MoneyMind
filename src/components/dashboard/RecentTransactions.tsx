"use client";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
interface Transaction {
  id: string;
  description: string;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  category: string;
  occurredAt: string;
}

interface Props {
  transactions: Transaction[];
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(intlLocale(), {
    day: "2-digit",
    month: "short",
  });
}

export default function RecentTransactions({ transactions }: Props) {
  const { t } = useI18n();
  return (
    <div className="border-t border-slate-200 dark:border-slate-800 pt-5 pb-2">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
          {t("Recent transactions")}
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("Last 8")}</span>
      </div>

      {transactions.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{t("No transactions yet")}</div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b border-slate-100 dark:border-slate-800">
              <th className="pb-2 text-xs font-medium text-slate-500 dark:text-slate-400 pr-4">{t("Date")}</th>
              <th className="pb-2 text-xs font-medium text-slate-500 dark:text-slate-400 pr-4">{t("Description")}</th>
              <th className="pb-2 text-xs font-medium text-slate-500 dark:text-slate-400 pr-4">{t("Category")}</th>
              <th className="pb-2 text-xs font-medium text-slate-500 dark:text-slate-400 text-right">{t("Amount")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
            {transactions.map((tx) => (
              <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                <td className="py-2.5 pr-4 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap">
                  {formatDate(tx.occurredAt)}
                </td>
                <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300 font-medium truncate max-w-[180px]">
                  {tx.description}
                </td>
                <td className="py-2.5 pr-4">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    {tx.category}
                  </span>
                </td>
                <td className={`py-2.5 text-right font-semibold tabular-nums ${
                  tx.direction === "INCOME"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-red-700 dark:text-red-400"
                }`}>
                  {formatMoney(tx.direction === "INCOME" ? tx.amount : -tx.amount, { sign: "always" })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
