"use client";

import { useAppHref } from "@/hooks/useAppHref";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StatCard from "@/components/dashboard/StatCard";
import IncomeExpenseChart from "@/components/dashboard/IncomeExpenseChart";
import PortfolioChart from "@/components/dashboard/PortfolioChart";
import NetWorthChart from "@/components/dashboard/NetWorthChart";
import TopCategoriesChart, { type GroupData } from "@/components/dashboard/TopCategoriesChart";
import AssetAllocationChart from "@/components/dashboard/AssetAllocationChart";
import RecentTransactions from "@/components/dashboard/RecentTransactions";
import { useLivePrices } from "@/hooks/useLivePrices";
import SetupChecklist from "@/components/onboarding/SetupChecklist";
import AllAccountsGlyph from "@/components/layout/AllAccountsGlyph";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
const CLASS_META: Record<string, { label: string; color: string }> = {
  CRYPTO:    { label: "Crypto",    color: "#f7a600" },
  STOCK:     { label: "Stock",     color: "#6366f1" },
  ETF:       { label: "ETF",       color: "#00b897" },
  BOND:      { label: "Bond",      color: "#3b82f6" },
  COMMODITY: { label: "Commodity", color: "#f43f5e" },
  CASH:      { label: "Cash",      color: "#10b981" },
  OTHER:     { label: "Other",     color: "#94a3b8" },
};

interface DashboardData {
  currentMonth: { income: number; expenses: number; savings: number; savingsRate: number };
  monthlyChart: { month: string; income: number; expenses: number; savings: number }[];
  portfolioChart: { month: string; invested: number }[];
  netWorthChart: { month: string; netWorth: number }[];
  topCategories: { name: string; amount: number; percentage: number }[];
  topGroups?: GroupData[];
  insights: { category: string; current: number; previous: number; delta: number }[];
  recentTransactions: {
    id: string; description: string; amount: number;
    direction: "INCOME" | "EXPENSE"; category: string; occurredAt: string;
  }[];
}

interface Holding {
  id: string; symbol: string; assetClass: string;
  platform: string; priceSymbol: string | null;
  quantity: number; avgCost: number; leverage: number | null;
}

function fmt(n: number) {
  return formatMoney(n);
}
function monthLabel(d: Date) {
  return d.toLocaleString(intlLocale(), { month: "long", year: "numeric" });
}
function monthParam(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

export default function DashboardPage() {
  const { t } = useI18n();
  const appHref = useAppHref();
  const [data,       setData]       = useState<DashboardData | null>(null);
  const [holdings,   setHoldings]   = useState<Holding[]>([]);
  const [loading,    setLoading]    = useState(true);
  // Account filter: "" = all accounts. Remembered per browser.
  const [wallets, setWallets] = useState<{ id: string; name: string; icon: string; isDefault: boolean }[]>([]);
  const [walletId, setWalletId] = useState("");
  useEffect(() => {
    try { setWalletId(localStorage.getItem("moneymind:dashboard-wallet") ?? ""); } catch { /* storage unavailable */ }
    fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })).then((d) => setWallets(d.wallets ?? [])).catch(() => {});
  }, []);
  function chooseWallet(id: string) {
    setWalletId(id);
    try { if (id) localStorage.setItem("moneymind:dashboard-wallet", id); else localStorage.removeItem("moneymind:dashboard-wallet"); } catch { /* ignore */ }
  }
  // A remembered account that was deleted falls back to all accounts
  useEffect(() => { if (walletId && wallets.length && !wallets.some((w) => w.id === walletId)) chooseWallet(""); }, [wallets, walletId]);
  const activeWallet = wallets.find((w) => w.id === walletId) ?? null;

  const [activeMonth, setActiveMonth] = useState<Date>(() => {
    const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const isCurrentMonth = monthParam(activeMonth) === monthParam(new Date());

  const prices = useLivePrices(holdings);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch(`/api/dashboard?month=${monthParam(activeMonth)}${walletId ? `&walletId=${encodeURIComponent(walletId)}` : ""}`).then((r) => r.json()),
      fetch("/api/holdings").then((r) => r.json()),
    ])
      .then(([dash, hs]) => { setData(dash); setHoldings(Array.isArray(hs) ? hs : []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeMonth, walletId]);

  // Live portfolio value
  const portfolioValue = useMemo(() => {
    if (holdings.length === 0) return null;
    return holdings.reduce((sum, h) => {
      const key   = (h.priceSymbol || h.symbol).toUpperCase();
      const px    = prices[key];
      const price = px?.price ?? null;
      const lev   = h.leverage ?? 1;
      if (price == null) return sum + h.quantity * h.avgCost;
      if (h.leverage != null) {
        return sum + (h.quantity * h.avgCost) + (price - h.avgCost) * h.quantity * lev;
      }
      return sum + price * h.quantity;
    }, 0);
  }, [holdings, prices]);

  const hasPrices = Object.keys(prices).length > 0;

  // Asset allocation from live prices
  const { allocationData, totalValue } = useMemo(() => {
    const byClass: Record<string, number> = {};
    for (const h of holdings) {
      const key   = (h.priceSymbol || h.symbol).toUpperCase();
      const price = prices[key]?.price ?? h.avgCost;
      const val   = price * h.quantity * Math.abs(h.leverage ?? 1);
      byClass[h.assetClass] = (byClass[h.assetClass] ?? 0) + val;
    }
    const total = Object.values(byClass).reduce((s, v) => s + v, 0);
    const items = Object.entries(byClass).map(([cls, value]) => ({
      name:  CLASS_META[cls]?.label ?? cls,
      color: CLASS_META[cls]?.color ?? "#94a3b8",
      value,
    }));
    return { allocationData: items, totalValue: total };
  }, [holdings, prices]);

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto">
      <SetupChecklist variant="banner" />
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-7">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Dashboard")}</h1>
          <div className="flex items-center gap-2 mt-1">
            <button
              onClick={() => setActiveMonth((m) => addMonths(m, -1))}
              aria-label={t("Previous month")}
              className="p-2 -m-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-600 transition-colors"
            >
              <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <span className="text-sm text-slate-500 dark:text-slate-400 min-w-[130px] text-center">{monthLabel(activeMonth)}</span>
            <button
              onClick={() => setActiveMonth((m) => addMonths(m, 1))}
              disabled={isCurrentMonth}
              aria-label={t("Next month")}
              className="p-2 -m-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            {!isCurrentMonth && (
              <button onClick={() => setActiveMonth(new Date())} className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline ml-1">{t("Today")}</button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
        {wallets.length > 1 && (
          <label className="relative flex items-center text-sm text-slate-500 dark:text-slate-400">
            <span className="sr-only">{t("Account")}</span>
            <AllAccountsGlyph size={15} className="pointer-events-none absolute left-2.5 text-slate-500 dark:text-slate-400" />
            <select value={walletId} onChange={(e) => chooseWallet(e.target.value)} aria-label={t("Account")}
              className="appearance-none h-9 pl-8 pr-8 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:focus-visible:ring-brand-lit transition-colors">
              <option value="">{t("All accounts")}</option>
              {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
            </select>
            <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-2.5 text-slate-500 dark:text-slate-400"><polyline points="6 9 12 15 18 9" /></svg>
          </label>
        )}
        <Link
          href={appHref(`/reports/${monthParam(activeMonth)}`)}
          className="flex items-center gap-2 h-9 px-3 text-sm text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>
          </svg>
          {t("Monthly report")}
        </Link>
        </div>
      </div>

      {activeWallet && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
          <span>{t("Showing only {name}. Investments aren't tied to an account, so they're hidden.", { name: `${activeWallet.icon} ${activeWallet.name}` })}</span>
          <button onClick={() => chooseWallet("")} className="shrink-0 text-xs font-medium hover:underline">{t("Show all accounts")}</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 mb-8 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-[84px] px-5 first:pl-0 py-1"><div className="h-full rounded-md bg-slate-100 dark:bg-slate-900 animate-pulse motion-reduce:animate-none" /></div>
          ))
        ) : (
          <>
            <StatCard title={t("Income")}       value={fmt(data?.currentMonth.income    ?? 0)} accent="green" />
            <StatCard title={t("Expenses")}     value={fmt(data?.currentMonth.expenses  ?? 0)} accent="red" />
            <StatCard
              title={t("Net savings")} value={fmt(data?.currentMonth.savings ?? 0)} accent="blue"
            />
            <StatCard title={t("Savings rate")} value={`${(data?.currentMonth.savingsRate ?? 0).toFixed(1)}%`} accent="purple" subtitle={t("Of total income")} />
          </>
        )}
      </div>

      {/* Spending Insights */}
      {!loading && (data?.insights?.length ?? 0) > 0 && (
        <div className="mb-6">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-2">{t("Spending changes")}</p>
          <ul className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {data!.insights.map((ins) => (
              <li key={ins.category} className="flex items-baseline gap-2 min-w-0">
                <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{ins.category}</span>
                <span className="flex items-center gap-0.5 tabular-nums text-slate-600 dark:text-slate-300">
                  <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round"
                    className={`self-center ${ins.delta > 0 ? "" : "rotate-180"}`}>
                    <polyline points="18 15 12 9 6 15"/>
                  </svg>
                  {ins.delta > 0 ? "+" : ""}{ins.delta}%
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{fmt(ins.previous)} → {fmt(ins.current)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Portfolio Value Banner */}
      {!loading && !activeWallet && holdings.length > 0 && (
        <div className="mb-6 border-t border-slate-200 dark:border-slate-800 pt-5 text-slate-900 dark:text-slate-100 flex items-center gap-16">
          <div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-0.5">{t("Portfolio value")}</p>
            {portfolioValue != null ? (
              <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatMoney(portfolioValue, { currency: "USD" })}</p>
            ) : (
              <div className="h-8 w-36 bg-slate-100 dark:bg-slate-800 rounded animate-pulse mt-1" />
            )}
            <div className="flex items-center gap-1.5 mt-1">
              {hasPrices ? (
                <><span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse motion-reduce:animate-none" /><p className="text-xs text-slate-500 dark:text-slate-400">{t("Live prices")}</p></>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("Loading prices…")}</p>
              )}
            </div>
          </div>
          {allocationData.length > 0 && (
            <div className="hidden md:block">
              <AssetAllocationChart data={allocationData} totalValue={totalValue} />
            </div>
          )}
        </div>
      )}

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-x-10 gap-y-8 mb-8">
        <div className="lg:col-span-2">
          {loading ? <div className="border-t border-slate-200 dark:border-slate-800 pt-5 h-64" /> : <IncomeExpenseChart data={data?.monthlyChart ?? []} />}
        </div>
        <div>
          {loading ? <div className="border-t border-slate-200 dark:border-slate-800 pt-5 h-64" /> : <TopCategoriesChart data={data?.topCategories ?? []} groups={data?.topGroups ?? []} />}
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className={`grid grid-cols-1 gap-x-10 gap-y-8 mb-8 ${activeWallet ? "" : "lg:grid-cols-2"}`}>
        {!activeWallet && (
          <div>
            {loading ? <div className="border-t border-slate-200 dark:border-slate-800 pt-5 h-56" /> : <PortfolioChart data={data?.portfolioChart ?? []} />}
          </div>
        )}
        <div>
          {loading ? <div className="border-t border-slate-200 dark:border-slate-800 pt-5 h-56" /> : <NetWorthChart data={data?.netWorthChart ?? []} accountName={activeWallet ? activeWallet.name : null} />}
        </div>
      </div>

      {/* Recent Transactions */}
      {loading ? (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 h-48" />
      ) : (
        <RecentTransactions transactions={data?.recentTransactions ?? []} />
      )}
    </div>
  );
}
