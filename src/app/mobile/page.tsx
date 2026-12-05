"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession, signIn } from "next-auth/react";
import Link from "next/link";
import { BarChart, Bar, Cell, XAxis, Tooltip, ResponsiveContainer } from "recharts";
import MobileNav, { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";
import MonthSwitcher, { currentMonthKey, formatMonth, recentMonthKeys, useMonthSwipe } from "@/components/mobile/MonthSwitcher";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/dictionaries";
// ── Types ──────────────────────────────────────────────────────────────────────
interface Category {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE";
}

interface Transaction {
  id: string;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  description: string | null;
  occurredAt: string;
  category: { id: string; name: string };
}

interface MonthPoint {
  key: string;   // "YYYY-MM"
  month: string; // label
  income: number;
  expenses: number;
}

type SheetMode = null | { type: "add"; direction: "INCOME" | "EXPENSE" } | { type: "edit"; tx: Transaction };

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

// ── Entry Sheet ────────────────────────────────────────────────────────────────
interface SheetProps {
  mode: SheetMode;
  defaultDate: string;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}

function EntrySheet({ mode, defaultDate, categories, onClose, onSaved }: SheetProps) {
  const { t } = useI18n();
  const isEdit = mode?.type === "edit";
  const tx = isEdit ? (mode as { type: "edit"; tx: Transaction }).tx : null;
  const initDir: "INCOME" | "EXPENSE" =
    tx?.direction ?? (mode as { type: "add"; direction: "INCOME" | "EXPENSE" })?.direction ?? "EXPENSE";

  const [direction, setDirection] = useState<"INCOME" | "EXPENSE">(initDir);
  const [amount, setAmount]       = useState(tx ? tx.amount.toFixed(2) : "");
  const [categoryId, setCatId]    = useState(tx?.category.id ?? "");
  const [description, setDesc]    = useState(tx?.description ?? "");
  const [date, setDate]           = useState(
    tx ? tx.occurredAt.slice(0, 10) : defaultDate
  );
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState("");

  const filteredCats = categories.filter((c) => c.direction === direction);

  // reset category when direction changes
  useEffect(() => {
    if (!filteredCats.find((c) => c.id === categoryId)) {
      setCatId(filteredCats[0]?.id ?? "");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction]);

  async function save() {
    setError("");
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return setError(t("Enter a valid amount."));
    if (!categoryId) return setError(t("Select a category."));
    setSaving(true);
    try {
      const url    = isEdit ? `/api/transactions/${tx!.id}` : "/api/transactions";
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amt,
          direction,
          categoryId,
          description: description.trim() || null,
          occurredAt: date,
        }),
      });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error ?? "Failed to save");
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Unknown error"));
    } finally {
      setSaving(false);
    }
  }

  const isExpense = direction === "EXPENSE";

  return (
    <>
      {/* backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* sheet */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-slate-900 rounded-t-3xl px-5 pt-4 pb-8 shadow-2xl"
        style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}>

        {/* drag handle */}
        <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mb-5" />

        {/* direction toggle (only for new entries) */}
        {!isEdit && (
          <div className="flex rounded-2xl overflow-hidden mb-5 border border-slate-700">
            {(["EXPENSE", "INCOME"] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDirection(d)}
                className={`flex-1 py-3 text-base font-bold transition-colors ${
                  direction === d
                    ? d === "EXPENSE"
                      ? "bg-red-500 text-white"
                      : "bg-emerald-500 text-white"
                    : "text-slate-500 bg-slate-800"
                }`}
              >
                {d === "EXPENSE" ? t("− Expense") : t("+ Income")}
              </button>
            ))}
          </div>
        )}

        {/* Amount */}
        <div className={`flex items-center justify-center gap-2 mb-5 px-4 py-4 rounded-2xl ${
          isExpense ? "bg-red-950/40" : "bg-emerald-950/40"
        }`}>
          <span className={`text-3xl font-bold ${isExpense ? "text-red-400" : "text-emerald-400"}`}>€</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
            className={`w-full text-4xl font-bold bg-transparent outline-none text-center ${
              isExpense ? "text-red-300 placeholder-red-900" : "text-emerald-300 placeholder-emerald-900"
            }`}
          />
        </div>

        {/* Category */}
        <div className="mb-3">
          <label className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Category")}</label>
          <div className="flex flex-wrap gap-2">
            {filteredCats.map((c) => (
              <button
                key={c.id}
                onClick={() => setCatId(c.id)}
                className={`px-4 py-2.5 rounded-xl text-base font-medium transition-colors ${
                  categoryId === c.id
                    ? isExpense
                      ? "bg-red-500 text-white"
                      : "bg-emerald-500 text-white"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Note + Date */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div>
            <label className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Note")}</label>
            <input
              type="text"
              placeholder={t("Optional")}
              value={description}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-800 text-slate-200 text-base placeholder-slate-600 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Date")}</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-800 text-slate-200 text-base outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {error && (
          <p className="text-red-400 text-base text-center mb-3">{error}</p>
        )}

        {/* Save */}
        <button
          onClick={save}
          disabled={saving}
          className={`w-full py-4 rounded-2xl text-white font-bold text-lg transition-colors disabled:opacity-50 ${
            isExpense ? "bg-red-500 active:bg-red-600" : "bg-emerald-500 active:bg-emerald-600"
          }`}
        >
          {saving ? t("Saving…") : isEdit ? t("Save Changes") : isExpense ? t("Add Expense") : t("Add Income")}
        </button>
      </div>
    </>
  );
}

// ── Mini Chart ─────────────────────────────────────────────────────────────────
function MiniChart({ data, loading, selected, onSelect }: { data: MonthPoint[]; loading: boolean; selected: string; onSelect: (key: string) => void }) {
  const { t } = useI18n();
  const isEmpty = data.every((d) => d.income === 0 && d.expenses === 0);
  return (
    <div className="mx-4 mt-4 bg-slate-900 rounded-2xl px-4 pt-4 pb-2">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-semibold text-slate-400 uppercase tracking-wider">{t("Last 6 months")}</p>
        <div className="flex gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />{t("Income")}</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />{t("Expenses")}</span>
        </div>
      </div>
      {loading ? (
        <div className="h-44 rounded-xl bg-slate-800 animate-pulse mb-2" />
      ) : isEmpty ? (
        <div className="h-44 flex items-center justify-center text-sm text-slate-600">{t("No data yet")}</div>
      ) : (
        <ResponsiveContainer width="100%" height={144}>
          <BarChart
            data={data}
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            barGap={2}
            onClick={(e) => { const i = Number(e?.activeTooltipIndex); if (data[i]) onSelect(data[i].key); }}
            className="cursor-pointer"
          >
            <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: "rgba(148,163,184,0.08)" }}
              formatter={(value, name) => [`€${Number(value).toFixed(2)}`, name === "income" ? tr("Income") : tr("Expenses")]}
              contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 12, fontSize: 14 }}
              labelStyle={{ color: "#94a3b8" }}
            />
            <Bar dataKey="income" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={14}>
              {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.35} />)}
            </Bar>
            <Bar dataKey="expenses" fill="#ef4444" radius={[4, 4, 0, 0]} maxBarSize={14}>
              {data.map((d) => <Cell key={d.key} fillOpacity={d.key === selected ? 1 : 0.35} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
      {!loading && !isEmpty && <p className="text-xs text-slate-600 text-center pb-1">{t("Tap a month to see it")}</p>}
    </div>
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
  const [deleting, setDeleting]         = useState(false);
  const [chart, setChart]               = useState<MonthPoint[]>([]);
  const [chartLoading, setChartLoading] = useState(true);
  const [month, setMonth]               = useState(currentMonthKey);
  const [summary, setSummary]           = useState({ income: 0, expenses: 0 });
  const [page, setPage]                 = useState(1);
  const [totalPages, setTotalPages]     = useState(1);
  const [loadingMore, setLoadingMore]   = useState(false);
  const swipe = useMonthSwipe(month, changeMonth);

  const PAGE_SIZE = 100;
  const fetchPage = useCallback(async (m: string, p: number) => {
    const res = await fetch(`/api/transactions?month=${m}&limit=${PAGE_SIZE}&page=${p}`);
    if (!res.ok) return null;
    return res.json() as Promise<{ transactions: Transaction[]; totalPages: number; summary: { income: number; expenses: number } }>;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, catRes] = await Promise.all([fetchPage(month, 1), fetch("/api/category")]);
      if (data) {
        setTransactions(data.transactions ?? []);
        setSummary(data.summary ?? { income: 0, expenses: 0 });
        setTotalPages(data.totalPages || 1);
        setPage(1);
      }
      if (catRes.ok) setCategories(await catRes.json());
    } finally {
      setLoading(false);
    }
  }, [month, fetchPage]);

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
        const keys = recentMonthKeys(6);
        const months: Omit<MonthPoint, "key">[] = (json.monthlyChart ?? []).slice(-6);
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
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-6 px-6">
        <div className="text-5xl">💰</div>
        <h1 className="text-2xl font-bold text-white">{t("MoneyMind")}</h1>
        <p className="text-slate-400 text-base text-center">{t("Sign in to track your finances")}</p>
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
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-slate-500 text-base">{t("Loading…")}</div>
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

  const grouped = groupByDate(transactions);
  const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  return (
    <div
      className="min-h-screen bg-slate-950 text-white flex flex-col"
      style={{ paddingBottom: MOBILE_NAV_PADDING }}
    >
      {/* ── Header ── */}
      <div
        className="bg-slate-900 px-5 pt-4 pb-5"
        style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-2xl">💰</span>
            <span className="font-bold text-slate-100">{t("MoneyMind")}</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/mobile/import"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-sm font-semibold active:bg-slate-700"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              {t("Import")}
            </Link>
          </div>
        </div>

        {/* Month navigation */}
        <div className="mb-3">
          <MonthSwitcher month={month} onChange={changeMonth} />
        </div>

        {/* Balance card (swipe to change month) */}
        <div className="bg-slate-800 rounded-2xl px-4 py-4 touch-pan-y" {...swipe}>
          <p className="text-sm text-slate-400 mb-1">
            {isCurrentMonth ? t("Balance this month") : t("Balance in {month}", { month: formatMonth(month) })}
          </p>
          <p className={`text-3xl font-bold tabular-nums ${balance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
            {balance >= 0 ? "+" : ""}€{Math.abs(balance).toFixed(2)}
          </p>
          <div className="flex gap-4 mt-3">
            <div>
              <p className="text-xs text-slate-500 mb-0.5">{t("Income")}</p>
              <p className="text-base font-semibold text-emerald-400 tabular-nums">+€{income.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-0.5">{t("Expenses")}</p>
              <p className="text-base font-semibold text-red-400 tabular-nums">−€{expense.toFixed(2)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Chart ── */}
      <MiniChart data={chart} loading={chartLoading} selected={month} onSelect={changeMonth} />

      {/* ── Transaction List ── */}
      <div className="flex-1 px-4 pt-4">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-2xl bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-4xl mb-3">💸</div>
            <p className="text-slate-500 text-base">
              {isCurrentMonth ? t("No transactions yet") : t("No transactions in {month}", { month: formatMonth(month) })}
            </p>
            <p className="text-slate-600 text-sm mt-1">{t("Tap the buttons below to add one")}</p>
          </div>
        ) : (
          <div className="space-y-5">
            {sortedDates.map((date) => (
              <div key={date}>
                <p className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2 px-1">
                  {formatDateLabel(date)}
                </p>
                <div className="space-y-2">
                  {grouped[date].map((tx) => (
                    <div key={tx.id}>
                      {/* Transaction row */}
                      <div
                        className="flex items-center gap-3 bg-slate-900 rounded-2xl px-4 py-4 active:bg-slate-800 transition-colors"
                        onClick={() => {
                          if (deleteId === tx.id) {
                            setDeleteId(null);
                          } else {
                            setSheet({ type: "edit", tx });
                          }
                        }}
                      >
                        {/* Icon */}
                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-base font-bold ${
                          tx.direction === "INCOME"
                            ? "bg-emerald-950/60 text-emerald-400"
                            : "bg-red-950/60 text-red-400"
                        }`}>
                          {tx.direction === "INCOME" ? "+" : "−"}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-base font-medium text-slate-200 truncate">
                            {tx.description ?? tx.category.name}
                          </p>
                          <p className="text-sm text-slate-500">{tx.category.name}</p>
                        </div>

                        {/* Amount */}
                        <p className={`text-base font-bold tabular-nums shrink-0 ${
                          tx.direction === "INCOME" ? "text-emerald-400" : "text-red-400"
                        }`}>
                          {tx.direction === "INCOME" ? "+" : "−"}€{tx.amount.toFixed(2)}
                        </p>

                        {/* Delete button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteId(deleteId === tx.id ? null : tx.id);
                          }}
                          className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center rounded-xl text-slate-400 active:bg-red-950/50 active:text-red-400"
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
                            className="flex-1 min-h-12 py-3 rounded-xl bg-slate-800 text-slate-300 text-base font-medium active:bg-slate-700"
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
                className="w-full py-3 rounded-2xl bg-slate-900 text-slate-300 text-base font-semibold active:bg-slate-800 disabled:opacity-50"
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

      {/* ── Entry Sheet ── */}
      {sheet && (
        <EntrySheet
          mode={sheet}
          defaultDate={defaultDate}
          categories={categories}
          onClose={() => setSheet(null)}
          onSaved={() => { setSheet(null); load(); loadChart(); }}
        />
      )}
    </div>
  );
}
