"use client";

import { useState, useEffect, useCallback } from "react";
import TransactionSheet, { type SheetMode } from "@/components/mobile/TransactionSheet";
import TransferEditor from "@/components/transactions/TransferEditor";
import { useSession, signIn } from "next-auth/react";
import Link from "next/link";
import { BarChart, Bar, Cell, XAxis, ResponsiveContainer } from "recharts";
import MobileNav, { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";
import Sheet from "@/components/mobile/Sheet";
import CategoryManagerSheet from "@/components/mobile/CategoryManagerSheet";
import MonthSwitcher, { currentMonthKey, formatMonth, recentMonthKeys, useMonthSwipe } from "@/components/mobile/MonthSwitcher";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/dictionaries";
// ── Types ──────────────────────────────────────────────────────────────────────
interface Category {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE" | "BOTH";
}

interface WalletRef { id: string; name: string; icon: string }

interface Wallet extends WalletRef { isDefault: boolean; balance: number }

interface Transaction {
  id: string;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  description: string | null;
  occurredAt: string;
  category: { id: string; name: string };
  isTransfer?: boolean;
  transferId?: string | null;
  wallet?: WalletRef | null;
  /** Other account of a transfer */
  transferPeer?: WalletRef | null;
  debt?: { id: string; name: string } | null;
  debtRole?: "INCREASE" | "DECREASE" | null;
  _count?: { attachments: number };
}

const WALLET_FILTER_KEY = "mm.mobile.wallet";

interface MonthPoint {
  key: string;   // "YYYY-MM"
  month: string; // label
  income: number;
  expenses: number;
}


// ── Helpers ────────────────────────────────────────────────────────────────────
function formatDateLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return tr("Today");
  if (d.toDateString() === yesterday.toDateString()) return tr("Yesterday");
  return d.toLocaleDateString(intlLocale(), { weekday: "short", day: "2-digit", month: "short" });
}

function groupByDate(txs: Transaction[]) {
  const map: Record<string, Transaction[]> = {};
  for (const tx of txs) {
    const key = tx.occurredAt.slice(0, 10);
    (map[key] ??= []).push(tx);
  }
  return map;
}

// ── Mini Chart ─────────────────────────────────────────────────────────────────
/** Last 6 months on the home screen; tapping it opens the 12-month detail. */
function MiniChart({ data, loading, selected, onOpen }: { data: MonthPoint[]; loading: boolean; selected: string; onOpen: () => void }) {
  const { t } = useI18n();
  const isEmpty = data.every((d) => d.income === 0 && d.expenses === 0);
  const clickable = !loading && !isEmpty;
  return (
    <div role={clickable ? "button" : undefined} tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? onOpen : undefined} onKeyDown={(e) => { if (clickable && (e.key === "Enter" || e.key === " ")) onOpen(); }}
      className="mx-4 mt-4 bg-white dark:bg-slate-900 rounded-2xl px-4 pt-4 pb-2 select-none [-webkit-tap-highlight-color:transparent] active:bg-slate-200/60 dark:active:bg-slate-800/80 focus:outline-none">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{t("Last 6 months")}</p>
        <div className="flex gap-3 text-xs text-slate-500 dark:text-slate-500">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />{t("Income")}</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />{t("Expenses")}</span>
        </div>
      </div>
      {loading ? (
        <div className="h-44 rounded-xl bg-slate-200/60 dark:bg-slate-800 animate-pulse mb-2" />
      ) : isEmpty ? (
        <div className="h-44 flex items-center justify-center text-sm text-slate-400 dark:text-slate-600">{t("No data yet")}</div>
      ) : (
        <ResponsiveContainer width="100%" height={144}>
          <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barGap={2} accessibilityLayer={false}>
            <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
            <Bar dataKey="income" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={14}>
              {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.35} />)}
            </Bar>
            <Bar dataKey="expenses" fill="#ef4444" radius={[4, 4, 0, 0]} maxBarSize={14}>
              {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.35} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
      {clickable && <p className="text-xs text-slate-400 dark:text-slate-600 text-center pb-1">{t("Tap the chart for the detail")} ›</p>}
    </div>
  );
}

/** 12-month detail: totals, a bigger chart and a row per month (tap a bar or row to open that month). */
function ChartDetailSheet({ data, selected, onPick, onClose }: { data: MonthPoint[]; selected: string; onPick: (key: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const eur = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
  const income = data.reduce((n, d) => n + d.income, 0);
  const expenses = data.reduce((n, d) => n + d.expenses, 0);
  const active = data.filter((d) => d.income || d.expenses);
  const saved = income - expenses;
  const rate = income > 0 ? Math.round((saved / income) * 100) : null;
  const worst = active.reduce<MonthPoint | null>((w, d) => (!w || d.expenses > w.expenses ? d : w), null);

  return (
    <Sheet onClose={onClose} title={t("Last 12 months")}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: t("Income"), value: eur(income), tone: "text-emerald-600 dark:text-emerald-400" },
            { label: t("Expenses"), value: eur(expenses), tone: "text-red-600 dark:text-red-400" },
            { label: t("Saved"), value: eur(saved), tone: saved >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-600 dark:text-red-400", sub: rate !== null ? t("{n}% of income", { n: rate }) : undefined },
            { label: t("Average expenses / month"), value: eur(active.length ? expenses / active.length : 0), tone: "text-slate-900 dark:text-slate-100" },
          ].map((c) => (
            <div key={c.label} className="rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 px-4 py-3">
              <p className="text-xs text-slate-500 dark:text-slate-500">{c.label}</p>
              <p className={`text-lg font-bold tabular-nums ${c.tone}`}>{c.value}</p>
              {c.sub && <p className="text-xs text-slate-500 dark:text-slate-500">{c.sub}</p>}
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-slate-200/40 dark:bg-slate-800/40 px-2 pt-3 pb-1 select-none">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }} barGap={1} accessibilityLayer={false}
              onClick={(e) => { const i = Number(e?.activeTooltipIndex); if (data[i]) onPick(data[i].key); }}>
              <XAxis dataKey="month" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} interval={0} />
              <Bar dataKey="income" fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={10}>
                {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.5} />)}
              </Bar>
              <Bar dataKey="expenses" fill="#ef4444" radius={[3, 3, 0, 0]} maxBarSize={10}>
                {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.5} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        {worst && <p className="text-sm text-slate-500 dark:text-slate-500 text-center -mt-2">{t("Month with most expenses: {month} ({amount})", { month: formatMonth(worst.key), amount: eur(worst.expenses) })}</p>}

        <ul className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl bg-slate-200/40 dark:bg-slate-800/40 overflow-hidden">
          {[...data].reverse().map((d) => {
            const bal = d.income - d.expenses;
            return (
              <li key={d.key}>
                <button onClick={() => onPick(d.key)} className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-slate-300/60 dark:active:bg-slate-700/60 ${d.key === selected ? "bg-slate-300/40 dark:bg-slate-700/40" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-semibold text-slate-900 dark:text-slate-100 capitalize">{formatMonth(d.key)}</p>
                    <p className="text-sm tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">+{eur(d.income)}</span> <span className="text-slate-400 dark:text-slate-600">·</span> <span className="text-red-600 dark:text-red-400">−{eur(d.expenses)}</span>
                    </p>
                  </div>
                  <p className={`text-base font-bold tabular-nums ${bal >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-600 dark:text-red-400"}`}>{bal >= 0 ? "+" : "−"}{eur(Math.abs(bal))}</p>
                  <span className="text-xl text-slate-400 dark:text-slate-600">›</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function MobilePage() {
  const { t } = useI18n();
  const { data: session, status } = useSession();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories]     = useState<Category[]>([]);
  const [loading, setLoading]           = useState(true);
  const [sheet, setSheet]               = useState<SheetMode>(null);
  const [deleteId, setDeleteId]         = useState<string | null>(null);
  const [transferId, setTransferId]     = useState<string | null>(null); // transfer open for view/edit
  const [deleting, setDeleting]         = useState(false);
  const [chart, setChart]               = useState<MonthPoint[]>([]); // last 12 months (the home chart shows 6)
  const [chartDetail, setChartDetail]   = useState(false);
  const [chartLoading, setChartLoading] = useState(true);
  const [month, setMonth]               = useState(currentMonthKey);
  const [summary, setSummary]           = useState({ income: 0, expenses: 0 });
  const [page, setPage]                 = useState(1);
  const [totalPages, setTotalPages]     = useState(1);
  const [loadingMore, setLoadingMore]   = useState(false);
  const [wallets, setWallets]           = useState<Wallet[]>([]);
  // "" = all accounts; remembered on this device
  const [walletFilter, setWalletFilter] = useState(() => { try { return localStorage.getItem(WALLET_FILTER_KEY) ?? ""; } catch { return ""; } });
  const [accountSheet, setAccountSheet] = useState(false);
  const [catSheet, setCatSheet]         = useState(false);
  // search across all months (debounced)
  const [searchOpen, setSearchOpen]     = useState(false);
  const [search, setSearch]             = useState("");
  const [query, setQuery]               = useState("");
  const [resultCount, setResultCount]   = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim().slice(0, 100)), 350);
    return () => clearTimeout(id);
  }, [search]);
  const swipe = useMonthSwipe(month, changeMonth);

  function chooseWallet(id: string) {
    setWalletFilter(id);
    setAccountSheet(false);
    setDeleteId(null);
    try { localStorage.setItem(WALLET_FILTER_KEY, id); } catch { /* private mode */ }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const PAGE_SIZE = 100;
  // Searching looks through every month; otherwise the list shows the selected month
  const fetchPage = useCallback(async (m: string, p: number) => {
    const wq = walletFilter ? `&walletId=${encodeURIComponent(walletFilter)}` : "";
    const scope = query ? `search=${encodeURIComponent(query)}` : `month=${m}`;
    const res = await fetch(`/api/transactions?${scope}&limit=${PAGE_SIZE}&page=${p}${wq}`);
    if (!res.ok) return null;
    return res.json() as Promise<{ transactions: Transaction[]; total: number; totalPages: number; summary: { income: number; expenses: number } }>;
  }, [walletFilter, query]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, catRes, walletRes] = await Promise.all([fetchPage(month, 1), fetch("/api/category"), fetch("/api/wallets")]);
      if (walletRes.ok) {
        const list: Wallet[] = (await walletRes.json()).wallets ?? [];
        setWallets(list);
        // A remembered account that no longer exists → back to all accounts
        if (walletFilter && !list.some((w) => w.id === walletFilter)) chooseWallet("");
      }
      if (data) {
        setTransactions(data.transactions ?? []);
        setSummary(data.summary ?? { income: 0, expenses: 0 });
        setTotalPages(data.totalPages || 1);
        setResultCount(data.total ?? 0);
        setPage(1);
      }
      if (catRes.ok) setCategories(await catRes.json());
    } finally {
      setLoading(false);
    }
  }, [month, fetchPage, walletFilter]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const data = await fetchPage(month, page + 1);
      if (data) { setTransactions((txs) => [...txs, ...(data.transactions ?? [])]); setPage(page + 1); }
    } finally { setLoadingMore(false); }
  }

  function changeMonth(m: string) {
    setDeleteId(null);
    setMonth(m);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const loadChart = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard");
      if (res.ok) {
        const json = await res.json();
        const months: Omit<MonthPoint, "key">[] = (json.monthlyChart ?? []).slice(-12);
        const keys = recentMonthKeys(months.length);
        setChart(months.map(({ month, income, expenses }, i) => ({ key: keys[i], month, income, expenses })));
      }
    } finally {
      setChartLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated") load();
  }, [status, load]);

  useEffect(() => {
    if (status === "authenticated") loadChart();
  }, [status, loadChart]);

  async function handleDelete(id: string) {
    setDeleting(true);
    try {
      await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      setDeleteId(null);
      load();
      loadChart();
    } finally {
      setDeleting(false);
    }
  }

  // ── not logged in ────────────────────────────────────────────────────────────
  if (status === "unauthenticated") {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-6 px-6">
        <div className="text-5xl">💰</div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t("MoneyMind")}</h1>
        <p className="text-slate-500 dark:text-slate-400 text-base text-center">{t("Sign in to track your finances")}</p>
        <button
          onClick={() => signIn(undefined, { callbackUrl: "/mobile" })}
          className="w-full max-w-xs py-4 rounded-2xl bg-emerald-500 text-white font-bold text-lg active:bg-emerald-600"
        >
          {t("Sign In")}
        </button>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-slate-500 dark:text-slate-500 text-base">{t("Loading…")}</div>
      </div>
    );
  }

  // ── month summary ────────────────────────────────────────────────────────────
  const isCurrentMonth = month === currentMonthKey();
  const income  = summary.income;
  const expense = summary.expenses;
  const balance = income - expense;
  // New entries default to today, or to the last day of the month being viewed
  const defaultDate = isCurrentMonth
    ? new Date().toISOString().slice(0, 10)
    : (() => { const [y, m] = month.split("-").map(Number); return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; })();

  const activeWallet = wallets.find((w) => w.id === walletFilter) ?? null;
  const totalBalance = wallets.reduce((s, w) => s + w.balance, 0);
  const defaultWallet = wallets.find((w) => w.isDefault) ?? wallets[0];
  const eur = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR" }).format(n);

  const grouped = groupByDate(transactions);
  const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  return (
    <div
      className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col"
      style={{ paddingBottom: MOBILE_NAV_PADDING }}
    >
      {/* ── Header ── */}
      <div
        className="bg-white dark:bg-slate-900 px-5 pt-4 pb-5"
        style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-2xl">💰</span>
            <span className="font-bold text-slate-900 dark:text-slate-100">{t("MoneyMind")}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { if (searchOpen) { setSearch(""); setQuery(""); } setSearchOpen((v) => !v); }} aria-label={t("Search")}
              className={`w-11 h-11 rounded-xl flex items-center justify-center ${searchOpen ? "bg-emerald-500 text-white" : "bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.5" y2="16.5" /></svg>
            </button>
            <button onClick={() => setCatSheet(true)} aria-label={t("Manage categories")}
              className="w-11 h-11 rounded-xl flex items-center justify-center bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>
            </button>
            <Link
              href="/mobile/import"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-semibold active:bg-slate-300/70 dark:active:bg-slate-700"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              {t("Import")}
            </Link>
          </div>
        </div>

        {/* Account switcher */}
        <button onClick={() => setAccountSheet(true)}
          className="w-full flex items-center gap-3 mb-3 px-4 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800 active:bg-slate-300/70 dark:active:bg-slate-700 text-left">
          <span className="w-11 h-11 rounded-xl bg-slate-300/70 dark:bg-slate-700 flex items-center justify-center text-2xl shrink-0">{activeWallet?.icon ?? "🏦"}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Account")}</span>
            <span className="block text-base font-bold text-slate-900 dark:text-slate-100 truncate">{activeWallet?.name ?? t("All accounts")}</span>
          </span>
          <span className="text-right shrink-0">
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Balance")}</span>
            <span className={`block text-base font-bold tabular-nums ${(activeWallet?.balance ?? totalBalance) >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-600 dark:text-red-400"}`}>{eur(activeWallet?.balance ?? totalBalance)}</span>
          </span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500 dark:text-slate-500 shrink-0"><polyline points="6 9 12 15 18 9" /></svg>
        </button>

        {searchOpen && (
          <div className="mb-3">
            <input autoFocus type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Search description in every month…")} aria-label={t("Search")}
              className="w-full px-4 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-base placeholder-slate-400 dark:placeholder-slate-500 outline-none focus:ring-2 focus:ring-emerald-500" />
            {query && !loading && (
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 px-1">
                {t(resultCount === 1 ? "{n} result" : "{n} results", { n: resultCount })}
                {" · "}<span className="text-emerald-600 dark:text-emerald-400">+€{income.toFixed(2)}</span>{" · "}<span className="text-red-600 dark:text-red-400">−€{expense.toFixed(2)}</span>
              </p>
            )}
          </div>
        )}

        {!query && (<>
        {/* Month navigation */}
        <div className="mb-3">
          <MonthSwitcher month={month} onChange={changeMonth} />
        </div>

        {/* Balance card (swipe to change month) */}
        <div className="bg-slate-200/60 dark:bg-slate-800 rounded-2xl px-4 py-4 touch-pan-y" {...swipe}>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">
            {isCurrentMonth ? t("Balance this month") : t("Balance in {month}", { month: formatMonth(month) })}
          </p>
          <p className={`text-3xl font-bold tabular-nums ${balance >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
            {balance >= 0 ? "+" : ""}€{Math.abs(balance).toFixed(2)}
          </p>
          <div className="flex gap-4 mt-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-500 mb-0.5">{t("Income")}</p>
              <p className="text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">+€{income.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-500 mb-0.5">{t("Expenses")}</p>
              <p className="text-base font-semibold text-red-600 dark:text-red-400 tabular-nums">−€{expense.toFixed(2)}</p>
            </div>
          </div>
        </div>
        </>)}
      </div>

      {/* ── Chart ── */}
      {!query && <MiniChart data={chart.slice(-6)} loading={chartLoading} selected={month} onOpen={() => setChartDetail(true)} />}
      {chartDetail && (
        <ChartDetailSheet data={chart} selected={month} onClose={() => setChartDetail(false)}
          onPick={(m) => { setChartDetail(false); changeMonth(m); }} />
      )}

      {/* ── Transaction List ── */}
      <div className="flex-1 px-4 pt-4">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-4xl mb-3">💸</div>
            <p className="text-slate-500 dark:text-slate-500 text-base">
              {query ? t("No transactions match “{q}”", { q: query }) : isCurrentMonth ? t("No transactions yet") : t("No transactions in {month}", { month: formatMonth(month) })}
            </p>
            {activeWallet && <p className="text-slate-500 dark:text-slate-500 text-sm mt-1">{activeWallet.icon} {activeWallet.name}</p>}
            <p className="text-slate-400 dark:text-slate-600 text-sm mt-1">{t("Tap the buttons below to add one")}</p>
          </div>
        ) : (
          <div className="space-y-5">
            {sortedDates.map((date) => (
              <div key={date}>
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-500 uppercase tracking-wider mb-2 px-1">
                  {formatDateLabel(date)}
                </p>
                <div className="space-y-2">
                  {grouped[date].map((tx) => (
                    <div key={tx.id}>
                      {/* Transaction row */}
                      <div
                        className="flex items-center gap-3 bg-white dark:bg-slate-900 rounded-2xl px-4 py-4 active:bg-slate-200/60 dark:active:bg-slate-800 transition-colors"
                        onClick={() => {
                          if (deleteId === tx.id) setDeleteId(null);
                          else if (tx.isTransfer) { if (tx.transferId) setTransferId(tx.transferId); }
                          else setSheet({ type: "edit", tx });
                        }}
                      >
                        {/* Icon */}
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-base font-bold ${
                          tx.isTransfer ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                          : tx.direction === "INCOME"
                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400"
                            : "bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400"
                        }`}>
                          {tx.isTransfer ? "⇄" : tx.direction === "INCOME" ? "+" : "−"}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-base font-medium text-slate-800 dark:text-slate-200 truncate">
                            {tx.description ?? tx.category.name}
                            {(tx._count?.attachments ?? 0) > 0 && <span className="ml-1 text-slate-500 dark:text-slate-500">📎</span>}
                          </p>
                          <p className="text-sm text-slate-500 dark:text-slate-500 truncate">
                            {(() => {
                              const own = tx.wallet ?? defaultWallet ?? null;
                              if (tx.isTransfer) {
                                const from = tx.direction === "EXPENSE" ? own : tx.transferPeer;
                                const to = tx.direction === "EXPENSE" ? tx.transferPeer : own;
                                return `${t("Transfer")} · ${from?.icon ?? ""} ${from?.name ?? "?"} → ${to?.icon ?? ""} ${to?.name ?? "?"}`;
                              }
                              // With one account selected the account is obvious; otherwise show it
                              const base = !walletFilter && own && wallets.length > 1 ? `${tx.category.name} · ${own.icon} ${own.name}` : tx.category.name;
                              return tx.debt ? `${base} · ${tx.debtRole === "INCREASE" ? "↑" : "↓"} ${tx.debt.name}` : base;
                            })()}
                          </p>
                        </div>

                        {/* Amount */}
                        <p className={`text-base font-bold tabular-nums shrink-0 ${
                          tx.isTransfer ? "text-slate-700 dark:text-slate-300" : tx.direction === "INCOME" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                        }`}>
                          {tx.direction === "INCOME" ? "+" : "−"}€{tx.amount.toFixed(2)}
                        </p>

                        {/* Delete button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteId(deleteId === tx.id ? null : tx.id);
                          }}
                          className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 active:bg-red-50 dark:active:bg-red-950/50 active:text-red-600 dark:active:text-red-400"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
                          </svg>
                        </button>
                      </div>

                      {/* Delete confirm */}
                      {deleteId === tx.id && (
                        <div className="flex gap-2 mt-1 px-1">
                          <button
                            onClick={() => handleDelete(tx.id)}
                            disabled={deleting}
                            className="flex-1 min-h-12 py-3 rounded-xl bg-red-500 text-white text-base font-bold active:bg-red-600 disabled:opacity-50"
                          >
                            {deleting ? t("Deleting…") : t("Delete")}
                          </button>
                          <button
                            onClick={() => setDeleteId(null)}
                            className="flex-1 min-h-12 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-base font-medium active:bg-slate-300/70 dark:active:bg-slate-700"
                          >
                            {t("Cancel")}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {page < totalPages && (
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="w-full py-3 rounded-2xl bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-base font-semibold active:bg-slate-200/60 dark:active:bg-slate-800 disabled:opacity-50"
              >
                {loadingMore ? t("Loading…") : t("Load more")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Bottom bar: quick actions + section tabs ── */}
      <MobileNav>
        <button
          onClick={() => setSheet({ type: "add", direction: "EXPENSE" })}
          className="flex-1 py-4 rounded-2xl bg-red-500 text-white font-bold text-lg active:bg-red-600 transition-colors"
        >
          {t("− Expense")}
        </button>
        <button
          onClick={() => setSheet({ type: "add", direction: "INCOME" })}
          className="flex-1 py-4 rounded-2xl bg-emerald-500 text-white font-bold text-lg active:bg-emerald-600 transition-colors"
        >
          {t("+ Income")}
        </button>
      </MobileNav>

      {catSheet && (
        <CategoryManagerSheet categories={categories} onChange={(list) => setCategories(list as Category[])} onClose={() => setCatSheet(false)} />
      )}

      {/* ── Entry Sheet ── */}
      {sheet && (
        <TransactionSheet
          mode={sheet}
          defaultDate={defaultDate}
          categories={categories}
          wallets={wallets}
          defaultWalletId={walletFilter || defaultWallet?.id || ""}
          onClose={() => setSheet(null)}
          onSaved={() => { setSheet(null); load(); loadChart(); }}
        />
      )}

      {/* ── Transfer: both sides, view / edit / delete ── */}
      {transferId && (
        <Sheet onClose={() => setTransferId(null)} title={`⇄ ${t("Transfer")}`}>
          <TransferEditor transferId={transferId} variant="sheet"
            onSaved={() => { setTransferId(null); load(); }}
            onDeleted={() => { setTransferId(null); load(); loadChart(); }} />
        </Sheet>
      )}

      {/* ── Account picker ── */}
      {accountSheet && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={() => setAccountSheet(false)} />
          <div className="fixed bottom-0 left-0 right-0 z-50 max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl px-5 pt-4 shadow-2xl"
            style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}>
            <div className="w-12 h-1.5 bg-slate-300/70 dark:bg-slate-700 rounded-full mx-auto mb-4" />
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-3">{t("Show transactions from")}</p>
            <div className="space-y-2">
              {[{ id: "", icon: "🏦", name: t("All accounts"), balance: totalBalance }, ...wallets].map((w) => {
                const active = walletFilter === w.id;
                return (
                  <button key={w.id || "all"} onClick={() => chooseWallet(w.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left border-2 transition-colors ${active ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30" : "border-transparent bg-slate-200/60 dark:bg-slate-800 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
                    <span className="w-11 h-11 rounded-xl bg-slate-300/70 dark:bg-slate-700 flex items-center justify-center text-2xl shrink-0">{w.icon}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-base font-bold text-slate-900 dark:text-slate-100 truncate">{w.name}</span>
                      {"isDefault" in w && w.isDefault && <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Default account")}</span>}
                    </span>
                    <span className={`text-base font-bold tabular-nums shrink-0 ${w.balance >= 0 ? "text-slate-800 dark:text-slate-200" : "text-red-600 dark:text-red-400"}`}>{eur(w.balance)}</span>
                    {active && <span className="text-emerald-600 dark:text-emerald-400 text-xl shrink-0">✓</span>}
                  </button>
                );
              })}
            </div>
            <Link href="/wallets" className="mt-4 block text-center text-sm font-semibold text-slate-500 dark:text-slate-400 py-3">{t("Manage accounts")} ›</Link>
          </div>
        </>
      )}
    </div>
  );
}
