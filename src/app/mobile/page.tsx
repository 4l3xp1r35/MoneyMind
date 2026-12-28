"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import TransactionSheet, { type SavedInfo, type SheetMode } from "@/components/mobile/TransactionSheet";
import TransferEditor from "@/components/transactions/TransferEditor";
import { useSession, signIn } from "next-auth/react";
import Link from "next/link";
import BrandMark from "@/components/layout/BrandMark";
import AllAccountsGlyph from "@/components/layout/AllAccountsGlyph";
import dynamic from "next/dynamic";
import MobileNav, { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";
import Sheet from "@/components/mobile/Sheet";
import CategoryManagerSheet from "@/components/mobile/CategoryManagerSheet";
import MonthSwitcher, { currentMonthKey, formatMonth, recentMonthKeys, useMonthSwipe } from "@/components/mobile/MonthSwitcher";
import type { MonthPoint } from "@/components/mobile/ChartDetailSheet";
import BigAmount from "@/components/mobile/BigAmount";
// The 12-month sheet carries the chart library; it loads only when opened
const ChartDetailSheet = dynamic(() => import("@/components/mobile/ChartDetailSheet"), { ssr: false });

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/dictionaries";
import { dateFromKey, formatMoney, localDateKey } from "@/lib/money";
import { useOnline } from "@/hooks/useOnline";
import { OUTBOX_EVENT, flushOutbox, readOutbox, removeFromOutbox, retryOutboxEntry, type OutboxEntry } from "@/lib/outbox";
import Icon from "@/components/Icon";
import CategoryGlyph from "@/components/CategoryGlyph";
import SwipeRow from "@/components/mobile/SwipeRow";
import LoadError from "@/components/ui/LoadError";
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
  debtRole?: "INCREASE" | "DECREASE" | "EVIDENCE" | null;
  _count?: { attachments: number };
}

const WALLET_FILTER_KEY = "mm.mobile.wallet";
/** How long a deleted transaction can be brought back before the delete is sent */
const UNDO_MS = 6000;
/** A delete still inside its undo window when the app was closed; sent on the next open */
const PENDING_DELETE_KEY = "mm.pendingDelete";
/** Last accounts/categories, so the add sheet still works when the app opens without a connection */
const META_CACHE_KEY = "mm.mobile.meta";
/** Coming back to the app after this long reloads the list (changes from desktop or an import) */
const STALE_MS = 60_000;


// ── Helpers ────────────────────────────────────────────────────────────────────
function formatDateLabel(key: string, withYear = false) {
  // A local calendar day: new Date("YYYY-MM-DD") would be UTC midnight, i.e. the day before west of UTC
  const d = dateFromKey(key);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return tr("Today");
  if (d.toDateString() === yesterday.toDateString()) return tr("Yesterday");
  const year = withYear || d.getFullYear() !== today.getFullYear() ? { year: "numeric" as const } : {};
  return d.toLocaleDateString(intlLocale(), { weekday: "short", day: "2-digit", month: "short", ...year });
}

function groupByDate(txs: Transaction[]) {
  const map: Record<string, Transaction[]> = {};
  for (const tx of txs) {
    const key = tx.occurredAt.slice(0, 10);
    (map[key] ??= []).push(tx);
  }
  return map;
}

// ── Sparkline ──────────────────────────────────────────────────────────────────
/**
 * The last 6 months as paired bars inside the balance card (the viewed month at full strength);
 * tapping it opens the 12-month detail. Plain elements, no chart library.
 */
function Sparkline({ data, loading, failed, selected, onOpen, onRetry }: { data: MonthPoint[]; loading: boolean; failed: boolean; selected: string; onOpen: () => void; onRetry: () => void }) {
  const { t } = useI18n();
  if (loading) return <div aria-hidden className="shrink-0 w-24 h-14 rounded-xl bg-slate-300/50 dark:bg-slate-700/60 animate-pulse motion-reduce:animate-none" />;
  if (failed) {
    return (
      <button type="button" onClick={onRetry}
        className="shrink-0 min-h-11 px-3 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700 focus-visible:outline-2 focus-visible:outline-brand">
        {t("Chart unavailable. Retry")}
      </button>
    );
  }
  if (data.every((d) => !d.income && !d.expenses)) return null;
  const max = Math.max(...data.flatMap((d) => [d.income, d.expenses]));
  const pct = (n: number) => `${Math.max(n > 0 ? 8 : 3, (n / max) * 100)}%`;
  const sel = data.find((d) => d.key === selected);
  const label = sel
    ? t("Open the last 12 months. {month}: income {income}, expenses {expenses}.", { month: formatMonth(sel.key), income: formatMoney(sel.income), expenses: formatMoney(sel.expenses) })
    : t("Open the last 12 months");
  return (
    <button type="button" onClick={onOpen} aria-label={label}
      className="shrink-0 flex flex-col items-end gap-1 -m-1.5 p-1.5 rounded-xl active:bg-slate-300/60 dark:active:bg-slate-700/60 focus-visible:outline-2 focus-visible:outline-brand">
      <span aria-hidden className="flex items-end gap-1.5 h-11">
        {data.map((d) => (
          <span key={d.key} className="flex items-end gap-px h-full">
            <span className={`w-1.5 rounded-t-sm ${d.key === selected ? "bg-emerald-600 dark:bg-emerald-500" : "bg-slate-300 dark:bg-slate-700"}`} style={{ height: pct(d.income) }} />
            <span className={`w-1.5 rounded-t-sm ${d.key === selected ? "bg-red-500/80" : "bg-slate-300/70 dark:bg-slate-700/70"}`} style={{ height: pct(d.expenses) }} />
          </span>
        ))}
      </span>
      <span aria-hidden className="text-sm font-medium text-slate-600 dark:text-slate-400">{t("History")} ›</span>
    </button>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function MobilePage() {
  const { t } = useI18n();
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories]     = useState<Category[]>([]);
  const [loading, setLoading]           = useState(true);
  const [sheet, setSheet]               = useState<SheetMode>(null);
  const [deleteId, setDeleteId]         = useState<string | null>(null);
  /** Row slid open to show its Delete (one at a time) */
  const [swipeId, setSwipeId]           = useState<string | null>(null);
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
  const pendingRef = useRef<{ tx: Transaction; timer: ReturnType<typeof setTimeout> | null; deadline: number } | null>(null);
  const undoBtn = useRef<HTMLButtonElement>(null);
  const lastLoaded = useRef(0);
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
  // "To categorize": every month's transactions still in "Unknown" (e.g. left there by an import)
  const [toCategorize, setToCategorize] = useState(false);
  const [uncategorizedCount, setUncategorizedCount] = useState(0);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("uncategorized")) setToCategorize(true);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim().slice(0, 100)), 350);
    return () => clearTimeout(id);
  }, [search]);
  const swipe = useMonthSwipe(month, changeMonth);
  // Bulk categorization: pick rows (or everything in the current view), then a category
  const [selecting, setSelecting]       = useState(false);
  const [picked, setPicked]             = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching]   = useState(false);
  const [bulkSheet, setBulkSheet]       = useState(false);
  const [bulkBusy, setBulkBusy]         = useState(false);

  function stopSelecting() {
    setSelecting(false);
    setPicked(new Set());
    setAllMatching(false);
    setBulkSheet(false);
  }

  // A new search is a new view: "everything in this view" meant the old one
  useEffect(() => { setAllMatching(false); }, [query]);

  function togglePick(id: string) {
    setAllMatching(false);
    setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function chooseWallet(id: string) {
    stopSelecting();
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
    const scope = query ? `search=${encodeURIComponent(query)}` : toCategorize ? "uncategorized=true" : `month=${m}`;
    const res = await fetch(`/api/transactions?${scope}&limit=${PAGE_SIZE}&page=${p}${wq}`);
    if (!res.ok) throw new Error(`transactions ${res.status}`);
    return res.json() as Promise<{ transactions: Transaction[]; total: number; totalPages: number; summary: { income: number; expenses: number }; uncategorizedCount?: number }>;
  }, [walletFilter, query, toCategorize]);

  /** Accounts (with balances) and categories: needed to add entries, so a failure here is a load failure. */
  const fetchMeta = useCallback(async () => {
    const [catRes, walletRes] = await Promise.all([fetch("/api/category"), fetch("/api/wallets")]);
    if (!walletRes.ok || !catRes.ok) throw new Error("accounts/categories");
    return { wallets: ((await walletRes.json()).wallets ?? []) as Wallet[], categories: (await catRes.json()) as Category[] };
  }, []);
  const metaLoaded = useRef(false);

  /** The month's list; `withMeta` also refreshes accounts/categories (first load, and after anything that changes balances). */
  const refresh = useCallback(async (withMeta: boolean) => {
    setLoading(true);
    try {
      const [data, meta] = await Promise.all([fetchPage(month, 1), withMeta ? fetchMeta() : Promise.resolve(null)]);
      if (meta) {
        setWallets(meta.wallets);
        setCategories(meta.categories);
        metaLoaded.current = true;
        try { localStorage.setItem(META_CACHE_KEY, JSON.stringify(meta)); } catch { /* storage full or private mode */ }
        // A remembered account that no longer exists → back to all accounts
        if (walletFilter && !meta.wallets.some((w) => w.id === walletFilter)) chooseWallet("");
      }
      setTransactions(data.transactions ?? []);
      setSummary(data.summary ?? { income: 0, expenses: 0 });
      setTotalPages(data.totalPages || 1);
      setResultCount(data.total ?? 0);
      setUncategorizedCount(data.uncategorizedCount ?? 0);
      setPage(1);
      setLoadError(null);
      setLoadMoreFailed(false);
      lastLoaded.current = Date.now();
    } catch {
      setLoadError(navigator.onLine ? "failed" : "offline");
      // No connection: the last known accounts/categories still let the user add (and queue) entries
      if (!metaLoaded.current) {
        try {
          const cached = JSON.parse(localStorage.getItem(META_CACHE_KEY) ?? "null") as { wallets: Wallet[]; categories: Category[] } | null;
          if (cached?.wallets && cached?.categories) { setWallets(cached.wallets); setCategories(cached.categories); }
        } catch { /* nothing cached */ }
      }
    } finally {
      setLoading(false);
    }
  }, [month, fetchPage, fetchMeta, walletFilter]);

  /** Full refresh after a change (save, delete, sync): balances move, so accounts reload too. */
  const load = useCallback(() => refresh(true), [refresh]);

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
    stopSelecting();
    setDeleteId(null);
    setMonth(m);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const loadChart = useCallback(async () => {
    setChartLoading(true);
    try {
      // Same scope as the figures beside it: the selected account, or all accounts
      const res = await fetch(`/api/dashboard${walletFilter ? `?walletId=${encodeURIComponent(walletFilter)}` : ""}`);
      setChartFailed(!res.ok);
      if (res.ok) {
        const json = await res.json();
        const months: (Omit<MonthPoint, "key"> & { key?: string })[] = (json.monthlyChart ?? []).slice(-12);
        const fallback = recentMonthKeys(months.length);
        setChart(months.map(({ key, month, income, expenses }, i) => ({ key: key ?? fallback[i], month, income, expenses })));
      }
    } catch {
      setChartFailed(true);
    } finally {
      setChartLoading(false);
    }
  }, [walletFilter]);

  // Month, account filter or search changed: only the list reloads (accounts/categories once, or after an error)
  useEffect(() => {
    if (status === "authenticated") void refresh(!metaLoaded.current);
  }, [status, refresh]);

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

  /** The list's current scope as filter params, for "everything in this view". */
  const viewQuery = () => {
    const q = new URLSearchParams(query ? { search: query } : toCategorize ? { uncategorized: "true" } : { month });
    if (walletFilter) q.set("walletId", walletFilter);
    return q.toString();
  };

  async function applyBulkCategory(cat: Category) {
    setBulkBusy(true);
    try {
      const res = await fetch("/api/transactions/bulk-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(allMatching
          ? { categoryId: cat.id, scope: "filtered", query: viewQuery() }
          : { categoryId: cat.id, ids: [...picked] }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { showNotice(t(d.error ?? "Couldn't change the category"), undefined, 6000); return; }
      stopSelecting();
      load();
      const previous: { id: string; categoryId: string }[] = d.previous ?? [];
      const skipped = (d.skippedTransfers ?? 0) + (d.skippedDirection ?? 0);
      const text = t(d.updated === 1 ? "{n} transaction moved to {category}" : "{n} transactions moved to {category}", { n: d.updated, category: cat.name })
        + (skipped ? ` · ${t("{n} skipped (transfers or a different direction)", { n: skipped })}` : "");
      showNotice(text, previous.length ? { label: t("Undo"), run: () => void undoBulk(previous) } : undefined, 10_000);
    } catch {
      showNotice(t("Couldn't change the category"), undefined, 6000);
    } finally {
      setBulkBusy(false);
    }
  }

  async function undoBulk(previous: { id: string; categoryId: string }[]) {
    setNotice(null);
    try {
      const res = await fetch("/api/transactions/bulk-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: previous }),
      });
      if (!res.ok) throw new Error();
      load();
    } catch {
      showNotice(t("Couldn't undo the change"), undefined, 6000);
    }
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
      showNotice(t("Couldn't undo. Delete the entry from the list."), undefined, 10_000);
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
        showNotice(res.status === 401 ? t("Your session has expired. Sign in again to delete.") : t("Couldn't delete “{name}”. It's back in the list.", { name: tx.description ?? tx.category.name }), undefined, 10_000);
      }
    } catch {
      showNotice(t("Couldn't reach MoneyMind, so “{name}” wasn't deleted. Try again when you're online.", { name: tx.description ?? tx.category.name }), undefined, 10_000);
    }
    load();
    loadChart();
  }

  /** Sends a pending delete now (another delete started, or the user is leaving the page). */
  function storePending(id: string | null, deadline = 0) {
    try { if (id) localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify({ id, deadline })); else localStorage.removeItem(PENDING_DELETE_KEY); } catch { /* private mode */ }
  }

  /** The undo window is over (or another delete started): send it and drop the Undo notice. */
  function commitPendingDelete() {
    const p = pendingRef.current;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    pendingRef.current = null;
    storePending(null);
    setPendingDelete(null);
    setNotice((n) => (n?.action ? null : n));
    void sendDelete(p.tx);
  }

  /** (Re)arms the timer for what is left of the undo window. */
  function armPendingTimer() {
    const p = pendingRef.current;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    p.timer = setTimeout(commitPendingDelete, Math.max(0, p.deadline - Date.now()));
  }

  function undoDelete() {
    const p = pendingRef.current;
    if (p?.timer) clearTimeout(p.timer);
    pendingRef.current = null;
    storePending(null);
    setPendingDelete(null);
    setNotice(null);
  }

  async function handleDelete(id: string, viaKeyboard = false) {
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
    pendingRef.current = { tx, timer: null, deadline: Date.now() + UNDO_MS };
    storePending(tx.id, pendingRef.current.deadline);
    armPendingTimer();
    setPendingDelete(tx);
    showNotice(t("Deleted “{name}”", { name: tx.description ?? tx.category.name }), { label: t("Undo"), run: undoDelete }, null);
    // Deleted from the keyboard: the focused row is gone, so focus goes to Undo where it can be reached
    if (viaKeyboard) requestAnimationFrame(() => undoBtn.current?.focus({ preventScroll: true }));
  }

  // The undo window runs on the clock, not on the timer: going to the background sends nothing.
  // Coming back finishes a window that ran out meanwhile (dropping the Undo) or resumes the rest.
  // A delete left pending when the app was closed is sent on the next open.
  useEffect(() => {
    try {
      const left = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) ?? "null") as { id?: string } | null;
      if (left?.id) {
        localStorage.removeItem(PENDING_DELETE_KEY);
        void fetch(`/api/transactions/${left.id}`, { method: "DELETE" }).catch(() => undefined);
      }
    } catch { /* storage unavailable */ }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const p = pendingRef.current;
      if (p && Date.now() >= p.deadline) commitPendingDelete();
      else if (p) armPendingTimer();
      // Back after a while: changes made elsewhere (desktop, import) show up without a manual reload
      if (Date.now() - lastLoaded.current > STALE_MS && status === "authenticated") { void refresh(true); loadChart(); }
    };
    // Leaving for good: send it now (keepalive survives the unload)
    const onPageHide = () => {
      const p = pendingRef.current;
      if (!p) return;
      if (p.timer) clearTimeout(p.timer);
      pendingRef.current = null;
      storePending(null);
      void fetch(`/api/transactions/${p.tx.id}`, { method: "DELETE", keepalive: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onPageHide);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pagehide", onPageHide); onPageHide(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, refresh]);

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
    let waiting = readOutbox(userId).filter((e) => !e.error).length;
    setOutbox(readOutbox(userId));
    const onChange = () => {
      const list = readOutbox(userId);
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
  }, [status, load, loadChart, userId]);

  // ── not logged in ────────────────────────────────────────────────────────────
  if (status === "unauthenticated") {
    return (
      <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-6 px-6">
        <BrandMark size={56} />
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{t("MoneyMind")}</h1>
        <p className="text-slate-600 dark:text-slate-400 text-base text-center">{t("Sign in to track your finances")}</p>
        <button
          onClick={() => signIn(undefined, { callbackUrl: "/mobile" })}
          className="w-full max-w-xs py-3 rounded-xl bg-brand text-white font-semibold text-lg active:bg-brand-deep"
        >
          {t("Sign In")}
        </button>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-slate-600 dark:text-slate-400 text-base">{t("Loading…")}</div>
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
      className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      style={{ paddingBottom: MOBILE_NAV_PADDING }}
    >
      {/* ── Header, on the bare canvas: account, the balance, the month's flow and its bars ── */}
      <header
        className="px-4 pb-4"
        style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}
      >
        <h1 className="sr-only">{query ? t("Search results") : toCategorize ? t("To categorize") : t("Transactions, {month}", { month: formatMonth(month) })}</h1>
        {!online && (
          <p role="status" className="mb-3 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-sm font-medium text-amber-800 dark:text-amber-300">
            {t("You're offline. New entries are kept on this phone and sent when you reconnect.")}
          </p>
        )}
        <div className="flex items-center gap-1">
          {/* Account filter */}
          <button type="button" onClick={() => setAccountSheet(true)} aria-haspopup="dialog"
            aria-label={t("Showing {name}, balance {balance}. Change account", { name: activeWallet?.name ?? t("All accounts"), balance: eur(activeWallet?.balance ?? totalBalance) })}
            className="flex-1 min-w-0 flex items-center gap-2.5 min-h-11 -ml-1 pl-1 pr-2 rounded-xl text-left active:bg-slate-200/70 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-brand">
            <span aria-hidden className="w-9 h-9 rounded-full bg-white dark:bg-slate-900 flex items-center justify-center text-base shrink-0 text-slate-600 dark:text-slate-300">{activeWallet?.icon ?? <AllAccountsGlyph />}</span>
            <span className="min-w-0 text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{activeWallet?.name ?? t("All accounts")}</span>
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500 dark:text-slate-400 shrink-0"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {[
            { label: t("Search"), pressed: searchOpen, onClick: () => { if (searchOpen) { setSearch(""); setQuery(""); } setSearchOpen((v) => !v); },
              icon: <><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.5" y2="16.5" /></> },
            { label: t("Select transactions"), pressed: selecting, onClick: () => (selecting ? stopSelecting() : setSelecting(true)),
              icon: <><polyline points="3 6 5 8 9 4" /><polyline points="3 14 5 16 9 12" /><line x1="13" y1="6" x2="21" y2="6" /><line x1="13" y1="14" x2="21" y2="14" /></> },
            { label: t("Manage categories"), dialog: true, onClick: () => setCatSheet(true),
              icon: <><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></> },
          ].map((b) => (
            <button key={b.label} type="button" onClick={b.onClick} aria-label={b.label} aria-pressed={b.pressed} aria-haspopup={b.dialog ? "dialog" : undefined}
              className={`shrink-0 w-11 h-11 rounded-xl flex items-center justify-center focus-visible:outline-2 focus-visible:outline-brand ${b.pressed ? "bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800"}`}>
              <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{b.icon}</svg>
            </button>
          ))}
          <Link href="/mobile/import" aria-label={t("Import")}
            className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-brand">
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          </Link>
        </div>

        {searchOpen && (
          <div className="mt-3">
            <input autoFocus type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Search description in every month…")} aria-label={t("Search")}
              className="w-full px-4 py-3 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-base placeholder-slate-600 dark:placeholder-slate-400 outline-none focus:ring-2 focus:ring-brand dark:focus:ring-brand-lit" />
            {query && !loading && (
              <p role="status" className="text-sm text-slate-600 dark:text-slate-400 mt-2 px-1">
                {t(resultCount === 1 ? "{n} result" : "{n} results", { n: resultCount })}
                {" · "}<span className="text-emerald-700 dark:text-emerald-400">{formatMoney(income, { sign: "always" })}</span>{" · "}<span className="text-red-700 dark:text-red-400">{formatMoney(-expense)}</span>
              </p>
            )}
          </div>
        )}

        {/* Imported without a category: already counted above; sorting them out is optional */}
        {!query && (toCategorize || uncategorizedCount > 0) && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 px-4 py-2.5 text-sm">
            <span className="text-slate-600 dark:text-slate-300">
              {toCategorize ? t("To categorize") + ` · ${resultCount}`
                : t(uncategorizedCount === 1 ? "{n} transaction still to categorize" : "{n} transactions still to categorize", { n: uncategorizedCount })}
            </span>
            <button type="button" onClick={() => { stopSelecting(); setToCategorize((v) => !v); }}
              className="shrink-0 min-h-11 -my-2 font-semibold text-emerald-700 dark:text-emerald-400">
              {toCategorize ? t("Back to the month") : `${t("Categorize now")} →`}
            </button>
          </div>
        )}

        {!query && !toCategorize && (<>
          {/* The balance: the one number this screen is about */}
          <div className="mt-3">
            <p className="text-[13px] text-slate-600 dark:text-slate-400">{t("Balance")}</p>
            {loading && wallets.length === 0 ? (
              <div aria-hidden className="mt-1 h-11 w-48 rounded-lg bg-slate-200/80 dark:bg-slate-800 animate-pulse motion-reduce:animate-none" />
            ) : (
              <BigAmount value={activeWallet?.balance ?? totalBalance} />
            )}
          </div>

          {/* The month: switcher, then its net and flow beside the last 6 months (swipe to change month) */}
          <div className="mt-4 touch-pan-y" {...swipe}>
            <MonthSwitcher month={month} onChange={changeMonth} />
            <div className="mt-2 flex items-end justify-between gap-x-4">
              <div className="min-w-0">
                <p className="text-[13px] text-slate-600 dark:text-slate-400">
                  {isCurrentMonth ? t("Net this month") : t("Net in {month}", { month: formatMonth(month) })}
                </p>
                <p className={`text-xl font-semibold tracking-tight tabular-nums whitespace-nowrap ${balance > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-slate-900 dark:text-slate-100"}`}>
                  {loadError || loading ? "—" : formatMoney(balance, { sign: balance > 0 ? "always" : "auto" })}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] tabular-nums text-slate-600 dark:text-slate-400">
                  <span className="whitespace-nowrap">{t("In")} <span className="font-medium text-emerald-700 dark:text-emerald-400">{loadError || loading ? "—" : formatMoney(income)}</span></span>
                  <span className="whitespace-nowrap">{t("Out")} <span className="font-medium text-slate-700 dark:text-slate-200">{loadError || loading ? "—" : formatMoney(expense)}</span></span>
                </p>
              </div>
              <Sparkline data={chart.slice(-6)} loading={chartLoading} failed={chartFailed} selected={month} onOpen={() => setChartDetail(true)} onRetry={loadChart} />
            </div>
          </div>
        </>)}
      </header>

      {chartDetail && (
        <ChartDetailSheet data={chart} selected={month} onClose={() => setChartDetail(false)}
          onPick={(m) => { setChartDetail(false); changeMonth(m); }} />
      )}

      {/* ── Transaction List ── */}
      <div className="flex-1 px-4 pt-2">
        {selecting && (
          <div className="sticky z-20 -mx-4 mb-2 px-4 py-2 flex items-center gap-2 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800"
            style={{ top: "env(safe-area-inset-top)" }}>
            <p role="status" className="flex-1 min-w-0 text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate">
              {(() => { const n = allMatching ? resultCount : picked.size; return n === 0 ? t("Tap transactions to select") : t(n === 1 ? "{n} transaction selected" : "{n} transactions selected", { n }); })()}
            </p>
            {resultCount > 0 && (
              <button type="button" onClick={() => { if (allMatching) { setAllMatching(false); setPicked(new Set()); } else setAllMatching(true); }}
                className="shrink-0 min-h-11 px-3 rounded-xl text-[15px] font-semibold text-brand dark:text-brand-lit active:bg-slate-200/70 dark:active:bg-slate-800">
                {allMatching ? t("Deselect all") : t("Select all {n}", { n: resultCount })}
              </button>
            )}
            <button type="button" onClick={stopSelecting}
              className="shrink-0 min-h-11 px-3 rounded-xl text-[15px] font-semibold text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800">
              {t("Cancel")}
            </button>
          </div>
        )}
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
                    <p className={`shrink-0 text-base font-semibold tabular-nums ${e.payload.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                      {formatMoney(e.payload.direction === "INCOME" ? e.payload.amount : -e.payload.amount, { sign: "always" })}
                    </p>
                  </div>
                  {e.error && (
                    <div className="mt-2">
                      <p role="alert" className="text-sm text-red-700 dark:text-red-400">{e.error}</p>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => { retryOutboxEntry(e.id); void flushOutbox({ refused: t("The server didn't accept this entry. Its account or category may have been deleted.") }, userId); }}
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
          <div aria-busy="true" aria-label={t("Loading…")} className="pt-3 space-y-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse motion-reduce:animate-none">
                <span className="w-8 h-8 rounded-full bg-slate-200/80 dark:bg-slate-800" />
                <span className="flex-1 space-y-1.5"><span className="block h-3.5 w-2/5 rounded bg-slate-200/80 dark:bg-slate-800" /><span className="block h-3 w-1/4 rounded bg-slate-200/60 dark:bg-slate-800/70" /></span>
                <span className="h-3.5 w-14 rounded bg-slate-200/80 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <LoadError title={t("Couldn't load your transactions")} offline={loadError === "offline"} onRetry={() => { load(); loadChart(); }} />
        ) : visibleTransactions.length === 0 && outbox.length === 0 ? (
          <div className="text-center py-20">
                        <p className="text-slate-600 dark:text-slate-400 text-base">
              {query ? t("No transactions match “{q}”", { q: query }) : toCategorize ? t("Nothing left to categorize") : isCurrentMonth ? t("No transactions yet") : t("No transactions in {month}", { month: formatMonth(month) })}
            </p>
            {activeWallet && <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">{activeWallet.icon} {activeWallet.name}</p>}
            {!query && !toCategorize && <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">{t("Add one with Expense or Income below.")}</p>}
          </div>
        ) : (
          <div className="-mx-4">
            {sortedDates.map((date) => (
              <section key={date} aria-labelledby={`day-${date}`} className="mb-3">
                {(() => {
                  const net = grouped[date].reduce((n, x) => x.isTransfer ? n : n + (x.direction === "INCOME" ? x.amount : -x.amount), 0);
                  return (
                    <h2 id={`day-${date}`} className="scroll-mt-4 flex items-baseline justify-between gap-3 px-4 pt-2 pb-1">
                      <span className="text-[13px] font-semibold text-slate-500 dark:text-slate-400 first-letter:uppercase truncate">{formatDateLabel(date, !!query)}</span>
                      {net !== 0 && (
                        <span className="shrink-0 whitespace-nowrap text-[13px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                          <span className="sr-only">{t("Day total")}: </span>{formatMoney(net, { sign: "always" })}
                        </span>
                      )}
                    </h2>
                  );
                })()}
                <ul>
                  {grouped[date].map((tx, i) => {
                    const name = tx.description ?? tx.category.name;
                    const meta = (() => {
                      const own = tx.wallet ?? defaultWallet ?? null;
                      if (tx.isTransfer) {
                        const from = tx.direction === "EXPENSE" ? own : tx.transferPeer;
                        const to = tx.direction === "EXPENSE" ? tx.transferPeer : own;
                        return `${from?.name ?? "?"} → ${to?.name ?? "?"}`;
                      }
                      // Most telling first, so truncation drops the least: category, debt, then the account
                      // (with one account selected the account is obvious and left out)
                      return [
                        tx.category.name,
                        tx.debt ? (tx.debtRole === "INCREASE" ? t("increases {name}", { name: tx.debt.name }) : tx.debtRole === "EVIDENCE" ? t("proof for {name}", { name: tx.debt.name }) : t("reduces {name}", { name: tx.debt.name })) : null,
                        !walletFilter && own && wallets.length > 1 ? own.name : null,
                      ].filter(Boolean).join(" · ");
                    })();
                    return (
                      <li key={tx.id} className={highlightId === tx.id ? "mm-row-in" : undefined}>
                        {(() => {
                          const isPicked = allMatching ? !tx.isTransfer : picked.has(tx.id);
                          const row = (
                          <button type="button" id={`tx-${tx.id}`}
                            aria-pressed={selecting ? isPicked : undefined}
                            disabled={selecting && !!tx.isTransfer}
                            className={`w-full flex items-center gap-3 pl-4 text-left active:bg-slate-200/50 dark:active:bg-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand transition-shadow duration-500 motion-reduce:transition-none ${highlightId === tx.id ? "shadow-[inset_0_0_0_2px_var(--color-brand)]" : ""}`}
                            onClick={() => {
                              if (selecting) { togglePick(tx.id); return; }
                              if (deleteId === tx.id) setDeleteId(null);
                              else if (tx.isTransfer) { if (tx.transferId) setTransferId(tx.transferId); }
                              else setSheet({ type: "edit", tx });
                            }}>
                            {selecting && !tx.isTransfer ? (
                              <span aria-hidden className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-2 ${isPicked ? "bg-brand border-brand text-white" : "border-slate-300 dark:border-slate-600"}`}>
                                {isPicked && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>}
                              </span>
                            ) : (
                            <span aria-hidden className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 ${selecting ? "opacity-40" : ""}`}>
                              <CategoryGlyph name={tx.category.name} transfer={!!tx.isTransfer} />
                            </span>
                            )}
                            {/* Text and amount share the hairline, inset past the icon */}
                            <span className={`flex-1 min-w-0 flex items-center gap-3 pr-4 py-2 min-h-[52px] ${i > 0 ? "border-t border-slate-200/80 dark:border-slate-800/80" : ""}`}>
                              <span className="flex-1 min-w-0">
                                <span className="flex items-center gap-1 text-[15px] leading-5 font-medium text-slate-900 dark:text-slate-100">
                                  <span className="truncate">{name}</span>
                                  {(tx._count?.attachments ?? 0) > 0 && <span role="img" aria-label={t("Has attachments")} className="shrink-0 text-slate-500 dark:text-slate-400"><Icon name="paperclip" size={12} /></span>}
                                </span>
                                <span className="block text-[13px] leading-[18px] text-slate-500 dark:text-slate-400 truncate">{meta}</span>
                              </span>
                              <span className={`shrink-0 text-[15px] font-medium tabular-nums text-right ${
                                tx.isTransfer ? "text-slate-500 dark:text-slate-400" : tx.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"
                              }`}>
                                {formatMoney(tx.direction === "INCOME" ? tx.amount : -tx.amount, { sign: tx.direction === "INCOME" ? "always" : "auto" })}
                              </span>
                            </span>
                          </button>
                          );
                          return selecting ? row : (
                        <SwipeRow open={swipeId === tx.id} removes={!tx.isTransfer} onOpenChange={(o) => setSwipeId(o ? tx.id : swipeId === tx.id ? null : swipeId)}
                          actionLabel={t("Delete")} actionAria={t("Delete “{name}”", { name })}
                          onAction={(viaKeyboard) => {
                            setSwipeId(null);
                            setDeleteError("");
                            // Plain entries go at once (with Undo); transfers, which can't be undone, ask first
                            if (tx.isTransfer) setDeleteId(tx.id);
                            else { setDeleteId(tx.id); void handleDelete(tx.id, viaKeyboard); }
                          }}>
                          {row}
                        </SwipeRow>
                          );
                        })()}

                        {deleteId === tx.id && deleteError && (
                          <p role="alert" className="px-4 pb-2 text-sm text-red-700 dark:text-red-400">{deleteError}</p>
                        )}
                        {/* Transfers have two sides and no undo: confirm inline */}
                        {deleteId === tx.id && tx.isTransfer && (
                          <div className="mm-reveal flex items-center justify-end gap-2 px-4 pb-2">
                            <button onClick={() => setDeleteId(null)}
                              className="min-h-11 px-4 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800">
                              {t("Cancel")}
                            </button>
                            <button onClick={() => handleDelete(tx.id)} disabled={deleting}
                              className="min-h-11 px-4 rounded-xl text-sm font-semibold bg-red-600 text-white active:bg-red-700 disabled:opacity-50">
                              {deleting ? t("Deleting…") : t("Delete transfer")}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {page < totalPages && (
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="mx-4 w-[calc(100%-2rem)] min-h-11 rounded-xl text-brand dark:text-brand-lit text-[15px] font-semibold active:bg-slate-200/70 dark:active:bg-slate-900 disabled:opacity-50"
              >
                {loadingMore ? t("Loading…") : loadMoreFailed ? t("Couldn't load more. Try again") : t("Load more")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Notice above the bottom bar ── */}
      <div role="status" aria-live="polite" className="fixed inset-x-4 z-30 pointer-events-none" style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}>
        {notice && (
          <div className="mm-dialog pointer-events-auto flex items-center gap-3 rounded-2xl bg-slate-900 dark:bg-slate-100 pl-4 pr-2 py-2 min-h-12 shadow-xl">
            <p className="flex-1 min-w-0 text-base text-white dark:text-slate-900">{notice.text}</p>
            {notice.action && (
              <button ref={undoBtn} onClick={notice.action.run}
                // Keyboard focus on Undo stops the clock (a tap never lands here as focus-visible)
                onFocus={(e) => { const p = pendingRef.current; if (p?.timer && e.currentTarget.matches(":focus-visible")) { clearTimeout(p.timer); p.timer = null; } }}
                onBlur={() => { const p = pendingRef.current; if (p) { p.deadline = Math.max(p.deadline, Date.now() + 3000); armPendingTimer(); } }} className="shrink-0 min-h-11 px-4 rounded-xl text-base font-semibold text-brand-lit dark:text-brand active:bg-white/10 dark:active:bg-slate-900/10">
                {notice.action.label}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Bottom bar: the switcher, then one quiet split control to log an entry ── */}
      <MobileNav>
        {selecting ? (
          <button type="button" onClick={() => setBulkSheet(true)} disabled={bulkBusy || (!allMatching && picked.size === 0)} aria-haspopup="dialog"
            className="flex-1 h-12 rounded-xl bg-brand text-white text-[16px] font-semibold active:opacity-90 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
            {bulkBusy ? t("Applying…") : t("Change category")}
          </button>
        ) : (
        <div role="group" aria-label={t("Add")} className="flex-1 flex h-12 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
          {([
            { dir: "EXPENSE" as const, label: t("Expense"), aria: t("Add Expense"), tone: "bg-red-600", path: "M6 12h12" },
            { dir: "INCOME" as const, label: t("Income"), aria: t("Add Income"), tone: "bg-emerald-600", path: "M12 6v12M6 12h12" },
          ]).map((a, i) => (
            <button key={a.dir} type="button" aria-label={a.aria} onClick={() => setSheet({ type: "add", direction: a.dir })}
              className={`flex-1 inline-flex items-center justify-center gap-2 text-[16px] font-semibold text-slate-800 dark:text-slate-100 active:bg-slate-200 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${i > 0 ? "border-l border-slate-200 dark:border-slate-800" : ""}`}>
              <span aria-hidden className={`w-5 h-5 rounded-full ${a.tone} text-white flex items-center justify-center`}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round"><path d={a.path} /></svg>
              </span>
              {a.label}
            </button>
          ))}
        </div>
        )}
      </MobileNav>

      {/* ── Bulk: pick the new category ── */}
      {bulkSheet && (() => {
        const dirs = new Set(transactions.filter((x) => picked.has(x.id)).map((x) => x.direction));
        const options = categories
          .filter((c) => allMatching || c.direction === "BOTH" || [...dirs].every((d) => d === c.direction))
          .sort((a, b) => a.name.localeCompare(b.name));
        return (
          <Sheet onClose={() => setBulkSheet(false)} title={t("Change category to")}>
            <ul className="-mx-4">
              {options.map((c) => (
                <li key={c.id}>
                  <button type="button" disabled={bulkBusy} onClick={() => { setBulkSheet(false); void applyBulkCategory(c); }}
                    className="w-full flex items-center gap-3 px-4 min-h-12 text-left text-base text-slate-900 dark:text-slate-100 active:bg-slate-100 dark:active:bg-slate-800 disabled:opacity-50">
                    <span aria-hidden className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                      <CategoryGlyph name={c.name} />
                    </span>
                    <span className="truncate">{c.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Sheet>
        );
      })()}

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
          onChanged={() => void refresh(false)}
          onQueued={() => { setSheet(null); showNotice(t("Saved on this phone. It will be sent when you're back online.")); }}
          onDelete={sheet.type === "edit" ? () => { const id = sheet.tx.id; setSheet(null); setDeleteId(id); void handleDelete(id); } : undefined}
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
        <Sheet onClose={() => setAccountSheet(false)} title={t("Show transactions from")}>
          <div className="space-y-2">
            {[{ id: "", icon: null as string | null, name: t("All accounts"), balance: totalBalance }, ...shownWallets].map((w) => {
              const active = walletFilter === w.id;
              return (
                <button key={w.id || "all"} type="button" onClick={() => chooseWallet(w.id)} aria-pressed={active}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left border-2 transition-colors focus-visible:outline-2 focus-visible:outline-brand ${active ? "border-brand bg-slate-100 dark:bg-slate-800" : "border-transparent bg-slate-200/60 dark:bg-slate-800 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
                  <span aria-hidden className="w-11 h-11 rounded-xl bg-slate-300/70 dark:bg-slate-700 flex items-center justify-center text-xl shrink-0 text-slate-600 dark:text-slate-300">{w.icon ?? <AllAccountsGlyph size={20} />}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{w.name}</span>
                    {"isDefault" in w && w.isDefault && <span className="block text-sm text-slate-600 dark:text-slate-400">{t("Default account")}</span>}
                  </span>
                  <span className={`text-base font-semibold tabular-nums shrink-0 ${w.balance >= 0 ? "text-slate-800 dark:text-slate-200" : "text-red-700 dark:text-red-400"}`}>{eur(w.balance)}</span>
                  {active && <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-brand dark:text-brand-lit shrink-0"><path d="M5 12l5 5L20 7" /></svg>}
                </button>
              );
            })}
          </div>
          <Link href="/wallets" className="mt-2 flex items-center justify-center min-h-11 text-base font-semibold text-slate-600 dark:text-slate-400">{t("Manage accounts")} ›</Link>
        </Sheet>
      )}
    </div>
  );
}
