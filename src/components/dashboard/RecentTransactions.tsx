"use client";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import Panel from "@/components/ui/Panel";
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
    <Panel title={t("Recent transactions")} aside={<span className="text-xs text-slate-500 dark:text-slate-400">{t("Last 8")}</span>}>

      {transactions.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{t("No transactions yet")}</div>
      ) : (
        <table className="m-cards w-full text-sm">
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
                <td className="m-hide py-2.5 pr-4 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap">
                  {formatDate(tx.occurredAt)}
                </td>
                <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300 font-medium max-w-[180px] [.mobile-shell_&]:max-w-none">
                  <span className="block truncate">{tx.description}</span>
                  {/* Phone card: what the hidden columns said, as one meta line */}
                  <span className="hidden [.mobile-shell_&]:block truncate text-[13px] font-normal text-slate-600 dark:text-slate-400">{tx.category} · {formatDate(tx.occurredAt)}</span>
                </td>
                <td className="m-hide py-2.5 pr-4 text-slate-600 dark:text-slate-400 truncate max-w-[160px]">
                  {tx.category}
                </td>
                <td className={`m-end py-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                  tx.direction === "INCOME"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-slate-900 dark:text-slate-100"
                }`}>
                  {formatMoney(tx.direction === "INCOME" ? tx.amount : -tx.amount, { sign: "always" })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
