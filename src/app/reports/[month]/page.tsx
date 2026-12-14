"use client";

import { useAppHref } from "@/hooks/useAppHref";
import { use, useEffect, useState } from "react";
import Link from "next/link";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { applyTheme, readTheme } from "@/lib/theme";
interface ReportData {
  currentMonth: { income: number; expenses: number; savings: number; savingsRate: number };
  topCategories: { name: string; amount: number; percentage: number }[];
  recentTransactions: { id: string; description: string; amount: number; direction: "INCOME" | "EXPENSE"; category: string; occurredAt: string }[];
}
interface BudgetItem { categoryName: string; limit: number | null; spent: number; status: string }
interface Holding { symbol: string; name: string; assetClass: string; quantity: number; avgCost: number }

function fmt(n: number) {
  return formatMoney(n);
}
function monthLabel(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleString(intlLocale(), { month: "long", year: "numeric" });
}

export default function ReportPage({ params }: { params: Promise<{ month: string }> }) {
  const { t } = useI18n();
  const appHref = useAppHref();
  const { month } = use(params);
  const [data,     setData]     = useState<ReportData | null>(null);
  const [budget,   setBudget]   = useState<BudgetItem[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [loading,  setLoading]  = useState(true);

  // Paper is white: print in the light theme whatever the screen uses, then restore it
  useEffect(() => {
    const before = () => { document.documentElement.classList.remove("dark"); document.documentElement.style.colorScheme = "light"; };
    const after = () => applyTheme(readTheme());
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);

  useEffect(() => {
    Promise.all([
      fetch(`/api/dashboard?month=${month}`).then((r) => r.json()),
      fetch(`/api/budget?month=${month}`).then((r) => r.json()),
      fetch("/api/holdings").then((r) => r.json()),
    ])
      .then(([d, b, h]) => { setData(d); setBudget(b.items ?? []); setHoldings(Array.isArray(h) ? h : []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [month]);

  const portfolioCost = holdings.reduce((s, h) => s + h.quantity * h.avgCost, 0);

  return (
    <>
      <style>{`@media print { .no-print { display: none !important } body { background: white } }`}</style>

      <div className="max-w-3xl mx-auto p-4 sm:p-8">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3 mb-8 no-print">
          <Link href={appHref("/dashboard")} className="text-slate-500 dark:text-slate-400 hover:text-slate-600 text-sm flex items-center gap-1">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            {t("Dashboard")}
          </Link>
          <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium rounded-lg transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>
            </svg>
            {t("Print / Save PDF")}
          </button>
        </div>

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-700 text-white font-semibold text-xl mb-3">M</div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("MoneyMind Monthly Report")}</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">{monthLabel(month)}</p>
        </div>

        {loading ? (
          <div className="space-y-4">{Array.from({length:4}).map((_,i)=><div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse"/>)}</div>
        ) : (
          <>
            {/* Summary */}
            <section className="mb-8">
              <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">{t("Summary")}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Income",       value: fmt(data?.currentMonth.income    ?? 0), color: "text-emerald-700 dark:text-emerald-400" },
                  { label: "Expenses",     value: fmt(data?.currentMonth.expenses  ?? 0), color: "text-red-700 dark:text-red-400" },
                  { label: "Net savings",  value: fmt(data?.currentMonth.savings   ?? 0), color: "text-slate-900 dark:text-slate-100" },
                  { label: "Savings rate", value: `${(data?.currentMonth.savingsRate ?? 0).toFixed(1)}%`, color: "text-slate-900 dark:text-slate-100" },
                ].map((s) => (
                  <div key={s.label} className="border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">{t(s.label)}</p>
                    <p className={`text-lg font-semibold ${s.color}`}>{s.value}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Top Categories */}
            {(data?.topCategories.length ?? 0) > 0 && (
              <section className="mb-8">
                <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">{t("Top Expense Categories")}</h2>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {data!.topCategories.map((c, i) => (
                    <div key={c.name} className={`flex items-center justify-between px-4 py-3 ${i < data!.topCategories.length - 1 ? "border-b border-slate-100" : ""}`}>
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 w-4">{i + 1}</span>
                        <span className="text-sm text-slate-700 dark:text-slate-200">{c.name}</span>
                        <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mx-2 hidden sm:block">
                          <div className="h-1.5 bg-red-400 rounded-full mm-progress" style={{ width: `${c.percentage}%` }} />
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{fmt(c.amount)}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">{c.percentage}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Budget */}
            {budget.filter((b) => b.limit !== null).length > 0 && (
              <section className="mb-8">
                <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">{t("Budget Overview")}</h2>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {budget.filter((b) => b.limit !== null).map((b, i, arr) => (
                    <div key={b.categoryName} className={`flex items-center justify-between px-4 py-3 ${i < arr.length - 1 ? "border-b border-slate-100" : ""}`}>
                      <span className="text-sm text-slate-700 dark:text-slate-200">{b.categoryName}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-slate-500 dark:text-slate-400">{fmt(b.spent)} / {fmt(b.limit!)}</span>
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${b.status === "over" ? "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400" : b.status === "warning" ? "bg-amber-100 text-amber-600" : "bg-emerald-100 text-emerald-700 dark:text-emerald-400"}`}>
                          {b.status === "over" ? t("Over") : b.status === "warning" ? t("Near limit") : "OK"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Portfolio */}
            {holdings.length > 0 && (
              <section className="mb-8">
                <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">{t("Portfolio (")}{holdings.length}{" "}{t("holdings)")}</h2>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex justify-between items-center">
                  <span className="text-sm text-slate-600 dark:text-slate-400">{t(holdings.length === 1 ? "{n} asset at cost basis" : "{n} assets at cost basis", { n: holdings.length })}</span>
                  <span className="text-lg font-semibold text-slate-800 dark:text-slate-100">{fmt(portfolioCost)}</span>
                </div>
              </section>
            )}

            {/* Recent Transactions */}
            {(data?.recentTransactions.length ?? 0) > 0 && (
              <section>
                <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">{t("Recent transactions")}</h2>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {data!.recentTransactions.map((t, i, arr) => (
                    <div key={t.id} className={`flex items-center justify-between px-4 py-2.5 ${i < arr.length - 1 ? "border-b border-slate-100" : ""}`}>
                      <div className="min-w-0">
                        <p className="text-sm text-slate-700 dark:text-slate-200 truncate">{t.description}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{t.category} · {new Date(t.occurredAt).toLocaleDateString(intlLocale())}</p>
                      </div>
                      <span className={`text-sm font-semibold shrink-0 ml-4 ${t.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                        {t.direction === "INCOME" ? "+" : "-"}{fmt(t.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <p className="text-center text-xs text-slate-300 mt-10">{t("Generated by MoneyMind ·")}{" "}{new Date().toLocaleDateString(intlLocale())}</p>
          </>
        )}
      </div>
    </>
  );
}
