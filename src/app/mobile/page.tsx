"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import TransactionSheet, { type SavedInfo, type SheetMode } from "@/components/mobile/TransactionSheet";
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
import { dateFromKey, formatMoney, localDateKey } from "@/lib/money";
import { useOnline } from "@/hooks/useOnline";
import { OUTBOX_EVENT, flushOutbox, readOutbox, removeFromOutbox, retryOutboxEntry, type OutboxEntry } from "@/lib/outbox";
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
/** How long a deleted transaction can be brought back before the delete is sent */
const UNDO_MS = 6000;

interface MonthPoint {
  key: string;   // "YYYY-MM"
  month: string; // label
  income: number;
  expenses: number;
}


// ── Helpers ────────────────────────────────────────────────────────────────────
function formatDateLabel(key: string) {
  // A local calendar day: new Date("YYYY-MM-DD") would be UTC midnight, i.e. the day before west of UTC
  const d = dateFromKey(key);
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
function MiniChart({ data, loading, failed, selected, onOpen, onRetry }: { data: MonthPoint[]; loading: boolean; failed: boolean; selected: string; onOpen: () => void; onRetry: () => void }) {
  const { t } = useI18n();
  const isEmpty = data.every((d) => d.income === 0 && d.expenses === 0);
  const clickable = !loading && !failed && !isEmpty;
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
      ) : failed ? (
        <div className="h-44 flex flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">{t("Couldn't load the chart.")}</p>
          <button onClick={(e) => { e.stopPropagation(); onRetry(); }}
            className="min-h-11 px-4 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-200 active:bg-slate-300/70 dark:active:bg-slate-700">{t("Try again")}</button>
        </div>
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
      {clickable && <p className="text-sm font-medium text-slate-600 dark:text-slate-400 text-center pb-1">{t("See the last 12 months")} ›</p>}
    </div>
  );
}

/** 12-month detail: totals, a bigger chart and a row per month (tap a bar or row to open that month). */
function ChartDetailSheet({ data, selected, onPick, onClose }: { data: MonthPoint[]; selected: string; onPick: (key: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const eur = (n: number) => formatMoney(n);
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
            { label: t("Income"), value: eur(income), tone: "text-emerald-700 dark:text-emerald-400" },
            { label: t("Expenses"), value: eur(expenses), tone: "text-red-700 dark:text-red-400" },
            { label: t("Saved"), value: eur(saved), tone: saved >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-700 dark:text-red-400", sub: rate !== null ? t("{n}% of income", { n: rate }) : undefined },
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
                      <span className="text-emerald-700 dark:text-emerald-400">{formatMoney(d.income, { sign: "always" })}</span> <span className="text-slate-400 dark:text-slate-600">·</span> <span className="text-red-700 dark:text-red-400">{formatMoney(-d.expenses)}</span>
                    </p>
                  </div>
                  <p className={`text-base font-bold tabular-nums ${bal >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-700 dark:text-red-400"}`}>{formatMoney(bal, { sign: "always" })}</p>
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
  const [chartFailed, setChartFailed]   = useState(false);
  // Why the list couldn't load: shown instead of a misleading "no transactions"
  const [loadError, setLoadError]       = useState<null | "offline" | "failed">(null);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [deleteError, setDeleteError]   = useState("");
  const online = useOnline();
  // Delete with undo: the row disappears at once, the request goes out after UNDO_MS
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  const pendingRef = useRef<{ tx: Transaction; timer: ReturnType<typeof setTimeout> } | null>(null);
  // Short message above the bottom bar (with Undo while a delete is pending)
  const [notice, setNotice] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null);
  // Row to scroll to and mark briefly after it was saved
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // New entries saved on this phone while offline, waiting to be sent
  const [outbox, setOutbox] = useState<OutboxEntry[]>([]);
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
    if (!res.ok) throw new Error(`transactions ${res.status}`);
    return res.json() as Promise<{ transactions: Transaction[]; total: number; totalPages: number; summary: { income: number; expenses: number } }>;
  }, [walletFilter, query]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, catRes, walletRes] = await Promise.all([fetchPage(month, 1), fetch("/api/category"), fetch("/api/wallets")]);
      // Accounts and categories are needed to add entries, so their failure is a load failure too
      if (!walletRes.ok || !catRes.ok) throw new Error("accounts/categories");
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
      setLoadError(null);
      setLoadMoreFailed(false);
    } catch {
      setLoadError(navigator.onLine ? "failed" : "offline");
    } finally {
      setLoading(false);
    }
  }, [month, fetchPage, walletFilter]);

  async function loadMore() {
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const data = await fetchPage(month, page + 1);
      if (data) { setTransactions((txs) => [...txs, ...(data.transactions ?? [])]); setPage(page + 1); }
    } catch {
      setLoadMoreFailed(true);
    } finally { setLoadingMore(false); }
  }

  function changeMonth(m: string) {
    setDeleteId(null);
    setMonth(m);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const loadChart = useCallback(async () => {
    setChartLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      setChartFailed(!res.ok);
      if (res.ok) {
        const json = await res.json();
        const months: Omit<MonthPoint, "key">[] = (json.monthlyChart ?? []).slice(-12);
        const keys = recentMonthKeys(months.length);
        setChart(months.map(({ month, income, expenses }, i) => ({ key: keys[i], month, income, expenses })));
      }
    } catch {
      setChartFailed(true);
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

  // Back online after a failed load → fetch again without making the user ask
  useEffect(() => {
    if (online && status === "authenticated" && loadError) { load(); loadChart(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  /** `ms: null` keeps it until replaced (a pending delete hides it when it is sent). */
  function showNotice(text: string, action?: { label: string; run: () => void }, ms: number | null = 4000) {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice({ text, action });
    noticeTimer.current = ms === null ? null : setTimeout(() => setNotice(null), ms);
  }

  /** Confirms a save in words (amount, category, and the day when it is outside this month) and shows the row. */
  function confirmSaved(info: SavedInfo) {
    setSheet(null);
    load();
    loadChart();
    if (info.isEdit) { showNotice(t("Changes saved")); if (info.id) setHighlightId(info.id); return; }
    const amount = formatMoney(info.direction === "INCOME" ? info.amount : -info.amount, { sign: "always" });
    const inView = info.occurredAt.slice(0, 7) === month && !query;
    const text = inView
      ? t("{amount} added to {category}", { amount, category: info.categoryName })
      : t("{amount} added to {category} on {date}", { amount, category: info.categoryName,
          date: dateFromKey(info.occurredAt).toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" }) });
    const id = info.id;
    if (inView && id) setHighlightId(id);
    showNotice(text, id ? { label: t("Undo"), run: () => void undoAdd(id) } : undefined, UNDO_MS);
  }

  async function undoAdd(id: string) {
    setNotice(null);
    try {
      const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error();
      showNotice(t("Entry removed"));
    } catch {
      showNotice(t("Couldn't undo. Open the entry to delete it."));
    }
    load();
    loadChart();
  }

  /** Sends a delete; on failure the row comes back with a message. */
  async function sendDelete(tx: Transaction) {
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, { method: "DELETE" });
      // 404: already gone (e.g. deleted on another device), which is the outcome the user wanted
      if (!res.ok && res.status !== 404) {
        showNotice(res.status === 401 ? t("Your session has expired. Sign in again to delete.") : t("Couldn't delete “{name}”. It's back in the list.", { name: tx.description ?? tx.category.name }));
      }
    } catch {
      showNotice(t("Couldn't reach MoneyMind, so “{name}” wasn't deleted. Try again when you're online.", { name: tx.description ?? tx.category.name }));
    }
    load();
    loadChart();
  }

  /** Sends a pending delete now (another delete started, or the user is leaving the page). */
  function commitPendingDelete() {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingRef.current = null;
    setPendingDelete(null);
    void sendDelete(p.tx);
  }

  function undoDelete() {
    const p = pendingRef.current;
    if (p) clearTimeout(p.timer);
    pendingRef.current = null;
    setPendingDelete(null);
    setNotice(null);
  }

  async function handleDelete(id: string) {
    const tx = transactions.find((x) => x.id === id);
    if (!tx) return;
    setDeleteError("");
    // Transfers have two sides; they are deleted at once, without undo
    if (tx.isTransfer) {
      if (!navigator.onLine) { setDeleteError(t("You're offline. Delete again when you're back online.")); return; }
      setDeleting(true);
      try {
        const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
        if (!res.ok && res.status !== 404) {
          setDeleteError(res.status === 401 ? t("Your session has expired. Sign in again to delete.") : t("Couldn't delete this transaction. Try again."));
          return;
        }
        setDeleteId(null);
        load();
        loadChart();
      } catch {
        setDeleteError(t("Couldn't reach MoneyMind. Check your connection and try again."));
      } finally {
        setDeleting(false);
      }
      return;
    }
    if (!navigator.onLine) { setDeleteError(t("You're offline. Delete again when you're back online.")); return; }
    commitPendingDelete();
    setDeleteId(null);
    const timer = setTimeout(() => { pendingRef.current = null; setPendingDelete(null); setNotice(null); void sendDelete(tx); }, UNDO_MS);
    pendingRef.current = { tx, timer };
    setPendingDelete(tx);
    showNotice(t("Deleted “{name}”", { name: tx.description ?? tx.category.name }), { label: t("Undo"), run: undoDelete }, null);
  }

  // Leaving the page (or the app going to the background) sends a pending delete right away
  useEffect(() => {
    const flush = () => {
      const p = pendingRef.current;
      if (!p) return;
      clearTimeout(p.timer);
      pendingRef.current = null;
      void fetch(`/api/transactions/${p.tx.id}`, { method: "DELETE", keepalive: true });
    };
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onHide); flush(); };
  }, []);

  // Bring a just-saved row into view once the reloaded list contains it
  useEffect(() => {
    if (!highlightId || loading) return;
    const el = document.getElementById(`tx-${highlightId}`);
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    const id = setTimeout(() => setHighlightId(null), 2000);
    return () => clearTimeout(id);
  }, [highlightId, loading, transactions]);

  // Entries waiting on this phone; when one is sent, reload so it appears in the list and totals
  useEffect(() => {
    let waiting = readOutbox().filter((e) => !e.error).length;
    setOutbox(readOutbox());
    const onChange = () => {
      const list = readOutbox();
      const nowWaiting = list.filter((e) => !e.error).length;
      setOutbox(list);
      if (nowWaiting < waiting && status === "authenticated") {
        load();
        loadChart();
        if (nowWaiting === 0) showNotice(t("Entries saved offline have been sent."));
      }
      waiting = nowWaiting;
    };
    window.addEventListener(OUTBOX_EVENT, onChange);
    return () => window.removeEventListener(OUTBOX_EVENT, onChange);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, load, loadChart]);

  // ── not logged in ────────────────────────────────────────────────────────────
  if (status === "unauthenticated") {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-6 px-6">
        <div className="text-5xl">💰</div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t("MoneyMind")}</h1>
        <p className="text-slate-500 dark:text-slate-400 text-base text-center">{t("Sign in to track your finances")}</p>
        <button
          onClick={() => signIn(undefined, { callbackUrl: "/mobile" })}
          className="w-full max-w-xs py-4 rounded-2xl bg-emerald-700 text-white font-bold text-lg active:bg-emerald-800"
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
  // A delete waiting for its undo window is already out of the list and the totals
  const pendingAmt = pendingDelete && !pendingDelete.isTransfer ? pendingDelete.amount : 0;
  const income  = summary.income - (pendingDelete?.direction === "INCOME" ? pendingAmt : 0);
  const expense = summary.expenses - (pendingDelete?.direction === "EXPENSE" ? pendingAmt : 0);
  const balance = income - expense;
  // New entries default to today, or to the last day of the month being viewed
  const defaultDate = isCurrentMonth
    ? localDateKey()
    : (() => { const [y, m] = month.split("-").map(Number); return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; })();

  const rawDefaultWallet = wallets.find((w) => w.isDefault) ?? wallets[0];
  const pendingWalletId = pendingDelete ? pendingDelete.wallet?.id ?? rawDefaultWallet?.id : undefined;
  const shownWallets = pendingAmt
    ? wallets.map((w) => w.id === pendingWalletId ? { ...w, balance: w.balance + (pendingDelete!.direction === "INCOME" ? -pendingAmt : pendingAmt) } : w)
    : wallets;
  const activeWallet = shownWallets.find((w) => w.id === walletFilter) ?? null;
  const totalBalance = shownWallets.reduce((s, w) => s + w.balance, 0);
  const defaultWallet = shownWallets.find((w) => w.isDefault) ?? shownWallets[0];
  const eur = (n: number) => formatMoney(n);

  const visibleTransactions = pendingDelete ? transactions.filter((x) => x.id !== pendingDelete.id) : transactions;
  const grouped = groupByDate(visibleTransactions);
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
        {!online && (
          <p role="status" className="mb-3 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-sm font-medium text-amber-800 dark:text-amber-300">
            {t("You're offline. You can look around, but new entries can't be saved until you reconnect.")}
          </p>
        )}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-2xl">💰</span>
            <span className="font-bold text-slate-900 dark:text-slate-100">{t("MoneyMind")}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { if (searchOpen) { setSearch(""); setQuery(""); } setSearchOpen((v) => !v); }} aria-label={t("Search")}
              className={`w-11 h-11 rounded-xl flex items-center justify-center ${searchOpen ? "bg-emerald-700 text-white" : "bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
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
            <span className={`block text-base font-bold tabular-nums ${(activeWallet?.balance ?? totalBalance) >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-700 dark:text-red-400"}`}>{eur(activeWallet?.balance ?? totalBalance)}</span>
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
                {" · "}<span className="text-emerald-700 dark:text-emerald-400">{formatMoney(income, { sign: "always" })}</span>{" · "}<span className="text-red-700 dark:text-red-400">{formatMoney(-expense)}</span>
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
            {isCurrentMonth ? t("Net this month") : t("Net in {month}", { month: formatMonth(month) })}
          </p>
          <p className={`text-3xl font-bold tabular-nums ${balance >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
            {loadError ? "—" : formatMoney(balance, { sign: balance > 0 ? "always" : "auto" })}
          </p>
          <div className="flex gap-4 mt-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-500 mb-0.5">{t("Income")}</p>
              <p className="text-base font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">{loadError ? "—" : formatMoney(income, { sign: "always" })}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-500 mb-0.5">{t("Expenses")}</p>
              <p className="text-base font-semibold text-red-700 dark:text-red-400 tabular-nums">{loadError ? "—" : formatMoney(-expense)}</p>
            </div>
          </div>
        </div>
        </>)}
      </div>

      {/* ── Chart ── */}
      {!query && <MiniChart data={chart.slice(-6)} loading={chartLoading} failed={chartFailed} selected={month} onOpen={() => setChartDetail(true)} onRetry={loadChart} />}
      {chartDetail && (
        <ChartDetailSheet data={chart} selected={month} onClose={() => setChartDetail(false)}
          onPick={(m) => { setChartDetail(false); changeMonth(m); }} />
      )}

      {/* ── Transaction List ── */}
      <div className="flex-1 px-4 pt-4">
        {outbox.length > 0 && !query && (
          <section aria-labelledby="outbox-title" className="mb-5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 px-4 py-3">
            <h2 id="outbox-title" className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              {online ? t("Sending entries saved on this phone…") : t("Saved on this phone, waiting for a connection")}
            </h2>
            <p className="text-sm text-amber-800 dark:text-amber-300/90">{t("Not yet included in the totals above.")}</p>
            <ul className="mt-2 divide-y divide-amber-200/70 dark:divide-amber-900/60">
              {outbox.map((e) => (
                <li key={e.id} className="py-2.5">
                  <div className="flex items-baseline gap-3">
                    <p className="flex-1 min-w-0 truncate text-base font-medium text-slate-900 dark:text-slate-100">
                      {e.payload.description || e.categoryName}
                      <span className="block text-sm font-normal text-slate-600 dark:text-slate-400 truncate">{e.categoryName} · {formatDateLabel(e.payload.occurredAt)}</span>
                    </p>
                    <p className={`shrink-0 text-base font-bold tabular-nums ${e.payload.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                      {formatMoney(e.payload.direction === "INCOME" ? e.payload.amount : -e.payload.amount, { sign: "always" })}
                    </p>
                  </div>
                  {e.error && (
                    <div className="mt-2">
                      <p role="alert" className="text-sm text-red-700 dark:text-red-400">{e.error}</p>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => { retryOutboxEntry(e.id); void flushOutbox({ refused: t("The server didn't accept this entry. Its account or category may have been deleted.") }); }}
                          className="min-h-11 px-4 rounded-xl bg-white dark:bg-slate-900 text-sm font-semibold text-slate-800 dark:text-slate-200 active:bg-slate-200/60 dark:active:bg-slate-800">{t("Try again")}</button>
                        <button onClick={() => removeFromOutbox(e.id)}
                          className="min-h-11 px-4 rounded-xl text-sm font-semibold text-red-700 dark:text-red-400 active:bg-red-100 dark:active:bg-red-950/50">{t("Discard")}</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : loadError ? (
          <div role="alert" className="text-center py-16 px-4">
            <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {loadError === "offline" ? t("You're offline") : t("Couldn't load your transactions")}
            </p>
            <p className="text-base text-slate-600 dark:text-slate-400 mt-1">
              {loadError === "offline" ? t("They'll load as soon as you reconnect.") : t("Your data is safe. This is a connection or server problem.")}
            </p>
            <button onClick={() => { load(); loadChart(); }}
              className="mt-5 min-h-12 px-6 rounded-xl bg-white dark:bg-slate-900 text-base font-semibold text-slate-800 dark:text-slate-200 active:bg-slate-200/60 dark:active:bg-slate-800">
              {t("Try again")}
            </button>
          </div>
        ) : visibleTransactions.length === 0 && outbox.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-4xl mb-3">💸</div>
            <p className="text-slate-500 dark:text-slate-500 text-base">
              {query ? t("No transactions match “{q}”", { q: query }) : isCurrentMonth ? t("No transactions yet") : t("No transactions in {month}", { month: formatMonth(month) })}
            </p>
            {activeWallet && <p className="text-slate-500 dark:text-slate-500 text-sm mt-1">{activeWallet.icon} {activeWallet.name}</p>}
            {!query && <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">{t("Add one with − Expense or + Income below.")}</p>}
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
                      <div id={`tx-${tx.id}`}
                        className={`flex items-center gap-3 bg-white dark:bg-slate-900 rounded-2xl px-4 py-4 active:bg-slate-200/60 dark:active:bg-slate-800 transition-shadow duration-500 ${highlightId === tx.id ? "ring-2 ring-emerald-500" : "ring-0"}`}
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
                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400"
                            : "bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400"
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
                              return tx.debt ? `${base} · ${tx.debtRole === "INCREASE" ? t("increases {name}", { name: tx.debt.name }) : t("reduces {name}", { name: tx.debt.name })}` : base;
                            })()}
                          </p>
                        </div>

                        {/* Amount */}
                        <p className={`text-base font-bold tabular-nums shrink-0 ${
                          tx.isTransfer ? "text-slate-700 dark:text-slate-300" : tx.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"
                        }`}>
                          {formatMoney(tx.direction === "INCOME" ? tx.amount : -tx.amount, { sign: "always" })}
                        </p>

                        {/* Delete button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteError("");
                            // Plain entries go at once (with Undo); transfers, which can't be undone, ask first
                            if (tx.isTransfer) setDeleteId(deleteId === tx.id ? null : tx.id);
                            else { setDeleteId(tx.id); void handleDelete(tx.id); }
                          }}
                          aria-label={t("Delete “{name}”", { name: tx.description ?? tx.category.name })}
                          className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 active:bg-red-50 dark:active:bg-red-950/50 active:text-red-600 dark:active:text-red-400"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
                          </svg>
                        </button>
                      </div>

                      {/* Delete confirm */}
                      {deleteId === tx.id && deleteError && (
                        <p role="alert" className="mt-1 px-2 text-base text-red-700 dark:text-red-400">{deleteError}</p>
                      )}
                      {deleteId === tx.id && tx.isTransfer && (
                        <div className="flex gap-2 mt-1 px-1">
                          <button
                            onClick={() => handleDelete(tx.id)}
                            disabled={deleting}
                            className="flex-1 min-h-12 py-3 rounded-xl bg-red-600 text-white text-base font-bold active:bg-red-700 disabled:opacity-50"
                          >
                            {deleting ? t("Deleting…") : t("Delete transfer")}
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
                {loadingMore ? t("Loading…") : loadMoreFailed ? t("Couldn't load more. Try again") : t("Load more")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Notice above the bottom bar ── */}
      <div aria-live="polite" className="fixed inset-x-4 z-30 pointer-events-none" style={{ bottom: "calc(10.5rem + env(safe-area-inset-bottom))" }}>
        {notice && (
          <div className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-slate-900 dark:bg-slate-100 pl-4 pr-2 py-2 min-h-14 shadow-xl">
            <p className="flex-1 min-w-0 text-base text-white dark:text-slate-900 line-clamp-2">{notice.text}</p>
            {notice.action && (
              <button onClick={notice.action.run} className="shrink-0 min-h-11 px-4 rounded-xl text-base font-bold text-emerald-400 dark:text-emerald-700 active:bg-white/10 dark:active:bg-slate-900/10">
                {notice.action.label}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Bottom bar: quick actions + section tabs ── */}
      <MobileNav>
        <button
          onClick={() => setSheet({ type: "add", direction: "EXPENSE" })}
          className="flex-1 py-4 rounded-2xl bg-red-600 text-white font-bold text-lg active:bg-red-700 transition-colors"
        >
          {t("− Expense")}
        </button>
        <button
          onClick={() => setSheet({ type: "add", direction: "INCOME" })}
          className="flex-1 py-4 rounded-2xl bg-emerald-700 text-white font-bold text-lg active:bg-emerald-800 transition-colors"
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
          onSaved={confirmSaved}
          onQueued={() => { setSheet(null); showNotice(t("Saved on this phone. It will be sent when you're back online.")); }}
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
              {[{ id: "", icon: "🏦", name: t("All accounts"), balance: totalBalance }, ...shownWallets].map((w) => {
                const active = walletFilter === w.id;
                return (
                  <button key={w.id || "all"} onClick={() => chooseWallet(w.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left border-2 transition-colors ${active ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30" : "border-transparent bg-slate-200/60 dark:bg-slate-800 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
                    <span className="w-11 h-11 rounded-xl bg-slate-300/70 dark:bg-slate-700 flex items-center justify-center text-2xl shrink-0">{w.icon}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-base font-bold text-slate-900 dark:text-slate-100 truncate">{w.name}</span>
                      {"isDefault" in w && w.isDefault && <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Default account")}</span>}
                    </span>
                    <span className={`text-base font-bold tabular-nums shrink-0 ${w.balance >= 0 ? "text-slate-800 dark:text-slate-200" : "text-red-700 dark:text-red-400"}`}>{eur(w.balance)}</span>
                    {active && <span className="text-emerald-700 dark:text-emerald-400 text-xl shrink-0">✓</span>}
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
