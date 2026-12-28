"use client";

import { amountTone } from "@/lib/amountTone";
import { haptic } from "@/lib/haptics";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useDialog } from "@/hooks/useDialog";
import { useDragToClose } from "@/hooks/useDragToClose";
import { useSheetClose } from "@/hooks/useSheetClose";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import CategoryManagerSheet from "@/components/mobile/CategoryManagerSheet";
import {
  hasCategory, isLinked, isManualTransfer, isTransferRow, suggestRulePattern, syncPairs,
  type Category, type ReviewRow, type Wallet,
} from "@/lib/importReview";
import { formatMoney } from "@/lib/money";
import BackToClose from "@/components/BackToClose";
import { noticeDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import { useScrollLock } from "@/hooks/useScrollLock";
import LinkPurposePicker from "@/components/debts/LinkPurposePicker";
import { loadDebts } from "@/components/transactions/RowDebtDialog";
import { driveConnected, invoiceProblem } from "@/lib/attachmentsClient";
import type { DebtSummary } from "@/lib/debts";

/**
 * Mobile review step of the statement import: a bank-app style feed grouped by day,
 * a bottom-sheet editor per transaction, long-press multi-select, and a card-by-card
 * "quick categorize" triage for the rows that still need a category.
 * All edits stay local until the user taps Import (same rules as the desktop table).
 */

type Dir = "INCOME" | "EXPENSE";
type Status = "todo" | "ready" | "dup" | "skipped" | "done";

export interface MobileReviewProps {
  rows: ReviewRow[];
  setRows: React.Dispatch<React.SetStateAction<ReviewRow[]>>;
  categories: Category[];
  onCategoryCreated: (c: Category) => void;
  /** Whole list after renaming / deleting / changing types in "Manage categories" */
  onCategoriesChanged: (list: Category[]) => void;
  wallets: Wallet[];
  walletOf: (r: ReviewRow) => string;
  transferCatIds: Set<string>;
  updateRow: (i: number, field: keyof ReviewRow, value: string | boolean) => void;
  toggleDirection: (i: number) => void;
  saveRule: (pattern: string, categoryId: string) => Promise<unknown> | void;
  saveTransferRule: (pattern: string, walletId: string, direction: Dir) => Promise<unknown> | void;
  onDuplicateAction: (action: "skip" | "replace" | "remove") => void;
  importing: boolean;
  /** Imports every selected row; those without a category go to the default ("Unknown") category, for later */
  onImport: () => void;
  /** Name of that default category */
  defaultCategoryName: string;
  /** Banner on top of the feed (e.g. "you have no categories yet") */
  notice?: React.ReactNode;
  lastBatch: number | null;
  totalImported: number;
  onDismissBatch: () => void;
  onFinish: () => void;
  finishLabel: string;
  onBack: () => void;
  /** Account picker (and anything else that configures the import), shown in the settings sheet. */
  settings: React.ReactNode;
  accountLabel: string;
  statement?: { label: string; nextLabel?: string; onNext?: () => void };
}

const statusOf = (r: ReviewRow): Status =>
  r.imported ? "done" : r.duplicate && !r.replace ? "dup" : !r.selected ? "skipped" : hasCategory(r) ? "ready" : "todo";

const AVATAR_COLORS = [
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
  "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300",
  "bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300",
  "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950/60 dark:text-fuchsia-300",
];
const colorFor = (id: string) => AVATAR_COLORS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length];

const suggestPattern = suggestRulePattern;

const money = (n: number) => formatMoney(n);
const num = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? n : 0; };

// ── small building blocks ───────────────────────────────────────────────────

function BottomSheet({ onClose, title, children, footer }: { onClose: () => void; title?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  const titleId = useId();
  const { closing, close, onAnimationEnd } = useSheetClose(onClose, () => ref.current);
  const dismiss = () => close();
  const ref = useDialog(dismiss);
  const drag = useDragToClose(ref, dismiss);
  useScrollLock();
  return (
    <>
      <div className="mm-backdrop fixed inset-0 z-40 bg-black/45" data-closing={closing || undefined} onClick={dismiss} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} tabIndex={-1}
        data-closing={closing || undefined} onAnimationEnd={onAnimationEnd}
        className="mm-sheet fixed bottom-0 inset-x-0 z-50 max-h-[92dvh] flex flex-col rounded-t-[20px] bg-white dark:bg-slate-900 shadow-2xl outline-none">
        <div className="shrink-0">
          <div aria-hidden {...drag} className="pt-3 pb-2 cursor-grab"><div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" /></div>
          {title && <div id={titleId} className="px-5 pt-1 pb-1">{title}</div>}
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && (
          <div className="shrink-0 px-5 pt-3 border-t border-slate-100 dark:border-slate-800"
            style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>{footer}</div>
        )}
      </div>
    </>
  );
}

function Avatar({ r, categories }: { r: ReviewRow; categories: Category[] }) {
  const base = "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-base font-semibold";
  if (isTransferRow(r)) return <div className={`${base} bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300`}>⇄</div>;
  const cat = categories.find((c) => c.id === r.categoryId);
  if (!cat) return <div className={`${base} border-2 border-dashed border-amber-300 dark:border-amber-700 text-amber-500`}>?</div>;
  return <div className={`${base} ${colorFor(cat.id)}`}>{cat.name.trim().charAt(0).toUpperCase()}</div>;
}

/** Tap → onTap, hold ~0.45s → onLong (with a short vibration where supported). */
function usePress(onTap: () => void, onLong: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false; start.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = setTimeout(() => { fired.current = true; haptic("tap"); onLong(); }, 450);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && (Math.abs(e.clientX - start.current.x) > 8 || Math.abs(e.clientY - start.current.y) > 8)) clear();
    },
    onPointerUp: () => clear(),
    onPointerCancel: () => clear(),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => { if (!fired.current) onTap(); },
  };
}

// ── main component ──────────────────────────────────────────────────────────

export default function MobileReview(p: MobileReviewProps) {
  const { t } = useI18n();
  const { rows, setRows, categories, wallets } = p;

  const counts = useMemo(() => {
    const c: Record<Status, number> = { todo: 0, ready: 0, dup: 0, skipped: 0, done: 0 };
    rows.forEach((r) => { c[statusOf(r)]++; });
    return c;
  }, [rows]);

  const [tab, setTab] = useState<Status>(() => (rows.some((r) => statusOf(r) === "todo") ? "todo" : "ready"));
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bulkCat, setBulkCat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [triage, setTriage] = useState<number[] | null>(null);
  const [showCats, setShowCats] = useState(false);
  const selecting = picked.size > 0;

  // Selection indices refer to positions in `rows`; drop them when the list changes shape
  const rowCount = rows.length;
  useEffect(() => { setPicked(new Set()); }, [rowCount]);

  // Categorizing is optional: rows still without a category are imported too (into "Unknown")
  const toImport = counts.ready + counts.todo;
  const readySum = useMemo(() => rows.reduce((s, r) => {
    const st = statusOf(r);
    if (st !== "ready" && st !== "todo") return s;
    return s + (r.direction === "EXPENSE" ? -num(r.amount) : num(r.amount));
  }, 0), [rows]);

  const q = search.trim().toLowerCase();
  const visible = useMemo(() => rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => statusOf(r) === tab)
    .filter(({ r }) => !q || r.description.toLowerCase().includes(q) || r.amount.includes(q) ||
      (categories.find((c) => c.id === r.categoryId)?.name.toLowerCase().includes(q) ?? false))
    .sort((a, b) => b.r.date.localeCompare(a.r.date) || a.i - b.i), [rows, tab, q, categories]);

  const groups = useMemo(() => {
    const out: { day: string; items: { r: ReviewRow; i: number }[] }[] = [];
    for (const it of visible) {
      const last = out[out.length - 1];
      if (last && last.day === it.r.date) last.items.push(it);
      else out.push({ day: it.r.date, items: [it] });
    }
    return out;
  }, [visible]);

  const dayLabel = (d: string) => {
    if (!d) return t("No date");
    const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    if (d === iso(today)) return t("Today");
    if (d === iso(y)) return t("Yesterday");
    const [yy, mm, dd] = d.split("-").map(Number);
    return new Date(yy, mm - 1, dd).toLocaleDateString(intlLocale(), { weekday: "short", day: "numeric", month: "short", year: yy !== today.getFullYear() ? "numeric" : undefined });
  };

  // ── row mutations ──
  const patch = (i: number, f: (r: ReviewRow) => ReviewRow) => setRows((rs) => rs.map((x, idx) => (idx === i ? f(x) : x)));
  const assignCategory = (i: number, categoryId: string) =>
    patch(i, (x) => ({ ...x, categoryId, transferTo: undefined, rule: undefined, selected: x.duplicate && !x.replace ? x.selected : true }));
  const assignTransfer = (i: number, walletId: string) =>
    patch(i, (x) => ({ ...x, transferTo: walletId, categoryId: "", rule: undefined, selected: x.duplicate && !x.replace ? x.selected : true }));
  const removeRows = (idx: Set<number>) => setRows((rs) => syncPairs(rs.filter((_, i) => !idx.has(i))));

  function togglePick(i: number) {
    setPicked((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  }
  function bulkSet(selected: boolean) {
    picked.forEach((i) => p.updateRow(i, "selected", selected));
    setPicked(new Set());
  }
  function bulkApplyCategory(c: Category) {
    setRows((rs) => rs.map((x, i) => picked.has(i) && !x.imported && !isTransferRow(x) && categoryFits(c, x.direction)
      ? { ...x, categoryId: c.id, rule: undefined, selected: x.duplicate && !x.replace ? x.selected : true } : x));
    setPicked(new Set()); setBulkCat(false);
  }

  async function createCategory(name: string, direction: Dir): Promise<Category | null> {
    const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim(), direction }) });
    if (!res.ok) { void noticeDialog(t("Failed to create category — name may already exist.")); return null; }
    const cat: Category = await res.json();
    p.onCategoryCreated(cat);
    return cat;
  }

  const pickedDirs = new Set([...picked].map((i) => rows[i]?.direction));
  const tabs: { id: Status; label: string; tone: string }[] = [
    { id: "todo", label: t("To review"), tone: "amber" },
    { id: "ready", label: t("Ready"), tone: "emerald" },
    ...(counts.dup ? [{ id: "dup" as Status, label: t("Duplicates"), tone: "orange" }] : []),
    ...(counts.skipped ? [{ id: "skipped" as Status, label: t("Skipped"), tone: "slate" }] : []),
    ...(counts.done ? [{ id: "done" as Status, label: t("Imported"), tone: "slate" }] : []),
  ];

  // ── render ──
  return (
    <div className="-mx-4 -mt-4">
      {/* Sticky header */}
      <div className="sticky top-0 z-30 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200/70 dark:border-slate-800"
        style={{ paddingTop: "env(safe-area-inset-top)" }}>
        {selecting ? (
          <div className="flex items-center gap-2 px-3 h-16">
            <button onClick={() => setPicked(new Set())} aria-label={t("Cancel")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-slate-200 dark:active:bg-slate-800">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>
            <p className="flex-1 text-lg font-semibold text-slate-800 dark:text-slate-100">{t("{n} selected", { n: picked.size })}</p>
            <button onClick={() => setPicked(new Set(visible.map((v) => v.i)))} className="px-3 h-11 rounded-xl text-sm font-semibold text-emerald-700 dark:text-emerald-400 active:bg-emerald-50 dark:active:bg-emerald-950/40">{t("Select all")}</button>
          </div>
        ) : (
          <div className="flex items-center gap-1 px-2 h-16">
            <button onClick={p.onBack} aria-label={t("Back")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-slate-200 dark:active:bg-slate-800">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            </button>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold text-slate-800 dark:text-slate-100 leading-tight">{t("Review import")}</p>
              <button onClick={() => setShowSettings(true)} className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-full text-left active:text-emerald-600">{p.accountLabel} ›</button>
            </div>
            <button onClick={() => { setShowSearch((v) => !v); if (showSearch) setSearch(""); }} aria-label={t("Search")}
              className={`w-11 h-11 rounded-xl flex items-center justify-center ${showSearch ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "text-slate-500 active:bg-slate-200 dark:active:bg-slate-800"}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.5" y2="16.5" /></svg>
            </button>
            <button onClick={() => setShowSettings(true)} aria-label={t("Settings")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-slate-200 dark:active:bg-slate-800">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></svg>
            </button>
          </div>
        )}
        {showSearch && !selecting && (
          <div className="px-4 pb-2">
            <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search description, amount or category…")}
              className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-base text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        )}
        {/* Status tabs */}
        <div className="flex gap-2 overflow-x-auto px-4 pb-3 no-scrollbar">
          {tabs.map((tb) => {
            const active = tab === tb.id;
            return (
              <button key={tb.id} onClick={() => { setTab(tb.id); setPicked(new Set()); }}
                className={`shrink-0 inline-flex items-center gap-2 h-11 pl-4 pr-3 rounded-full text-sm font-semibold transition-colors ${active
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-white text-slate-600 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800"}`}>
                {tb.label}
                <span className={`min-w-6 h-6 px-1.5 rounded-full text-xs font-semibold flex items-center justify-center ${active
                  ? "bg-white/20 dark:bg-slate-900/15"
                  : tb.id === "todo" && counts.todo ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`}>{counts[tb.id]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4" style={{ paddingBottom: `calc(${p.statement?.onNext ? 12 : 9}rem + env(safe-area-inset-bottom))` }}>
        {p.notice}
        {/* Batch result */}
        {p.lastBatch !== null && (
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 px-4 py-3">
            <span className="text-xl">✅</span>
            <p className="flex-1 text-sm text-emerald-800 dark:text-emerald-300">{t(p.lastBatch === 1 ? "{n} transaction imported · {total} total so far" : "{n} transactions imported · {total} total so far", { n: p.lastBatch, total: p.totalImported })}</p>
            <button onClick={p.onDismissBatch} aria-label={t("Close")} className="w-10 h-10 -mr-2 rounded-xl text-emerald-700 dark:text-emerald-400 active:bg-emerald-100 dark:active:bg-emerald-900/40"><Icon name="close" size={16} /></button>
          </div>
        )}

        {/* Quick categorize call-to-action */}
        {tab === "todo" && counts.todo > 0 && !selecting && (
          <button onClick={() => setTriage(rows.map((r, i) => ({ r, i })).filter(({ r }) => statusOf(r) === "todo").sort((a, b) => b.r.date.localeCompare(a.r.date)).map(({ i }) => i))}
            className="w-full flex items-center gap-4 rounded-2xl px-4 py-4 text-left bg-amber-500/10 border border-amber-500/25 text-slate-900 dark:text-slate-100 active:bg-amber-500/20 transition-colors">
            <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-amber-700 dark:text-amber-400"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>
            <span className="flex-1">
              <span className="block text-lg font-semibold">{t("Quick categorize")}</span>
              <span className="block text-sm text-slate-600 dark:text-slate-400">{t(counts.todo === 1 ? "{n} transaction without a category — one card at a time" : "{n} transactions without a category — one card at a time", { n: counts.todo })}</span>
            </span>
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-500 dark:text-slate-400"><polyline points="9 6 15 12 9 18" /></svg>
          </button>
        )}

        {/* Duplicates explanation + bulk actions */}
        {tab === "dup" && (
          <div className="rounded-2xl bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50 px-4 py-3 space-y-3">
            <p className="text-sm text-orange-900 dark:text-orange-200">{t("These already exist in this account (same date and amount), so they won't be imported. Tap one to replace the existing transaction instead.")}</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => p.onDuplicateAction("replace")} className="h-11 rounded-xl bg-orange-500 text-orange-950 text-sm font-semibold active:bg-orange-600">{t("Replace all")}</button>
              <button onClick={() => p.onDuplicateAction("remove")} className="h-11 rounded-xl border border-orange-300 dark:border-orange-800 text-orange-800 dark:text-orange-200 text-sm font-semibold active:bg-orange-100 dark:active:bg-orange-950/40">{t("Remove from list")}</button>
            </div>
          </div>
        )}

        {tab === "ready" && rows.some((r) => statusOf(r) === "ready" && isLinked(r)) && (
          <p className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 px-4 py-3 text-sm text-indigo-800 dark:text-indigo-300">
            {t("⇄ Rows marked as transfer match a transaction already imported in another account. Tap one if it isn't a transfer.")}
          </p>
        )}

        {/* Feed */}
        {groups.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-base font-semibold text-slate-700 dark:text-slate-200">
              {q ? t("No rows match your search.") : tab === "todo" ? t("Everything has a category") : t("Nothing here")}
            </p>
            {tab === "todo" && !q && counts.ready > 0 && (
              <button onClick={() => setTab("ready")} className="mt-3 h-11 px-5 rounded-xl text-sm font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30">
                {t("See the {n} ready ones", { n: counts.ready })}
              </button>
            )}
          </div>
        ) : groups.map((g) => (
          <section key={g.day}>
            <h3 className="px-1 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400 capitalize">{dayLabel(g.day)}</h3>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
              {g.items.map(({ r, i }) => (
                <FeedRow key={i} r={r} i={i} t={t} categories={categories} wallets={wallets} walletOf={p.walletOf} rows={rows}
                  selecting={selecting} picked={picked.has(i)}
                  onTap={() => (selecting ? togglePick(i) : setEditing(i))}
                  onLong={() => (r.imported ? undefined : togglePick(i))} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Bottom bar: bulk actions while selecting, otherwise the import button */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-4 pt-3"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        {selecting ? (
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: t("Category"), icon: "🏷️", onClick: () => setBulkCat(true) },
              { label: t("Include"), icon: "✓", onClick: () => bulkSet(true) },
              { label: t("Skip"), icon: "⊘", onClick: () => bulkSet(false) },
              { label: t("Remove"), icon: "🗑", onClick: () => { removeRows(picked); setPicked(new Set()); } },
            ].map((a) => (
              <button key={a.label} onClick={a.onClick} className="flex flex-col items-center justify-center gap-0.5 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-slate-700">
                <span className="text-xl leading-none">{a.icon}</span>
                <span className="text-xs font-semibold">{a.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {counts.todo > 0 && (
              <p className="text-xs text-center text-slate-500 dark:text-slate-400 px-2">
                {t(counts.todo === 1
                  ? "{n} without a category is imported into “{name}” — categorize it later in Transactions."
                  : "{n} without a category are imported into “{name}” — categorize them later in Transactions.",
                  { n: counts.todo, name: p.defaultCategoryName })}
              </p>
            )}
            <div className="flex gap-2">
              {p.totalImported > 0 && (
                <button onClick={p.onFinish} className="h-14 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800">
                  {p.finishLabel}
                </button>
              )}
              <button onClick={p.onImport} disabled={p.importing || toImport === 0}
                className="flex-1 h-14 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-40 flex items-center justify-center gap-2">
                {p.importing ? t("Importing…") : toImport === 0 ? t("Nothing ready to import") : (
                  <>
                    {t(toImport === 1 ? "Import {n} transaction" : "Import {n} transactions", { n: toImport })}
                    <span className="text-sm font-semibold text-white/80">· {readySum >= 0 ? "+" : "−"}{money(Math.abs(readySum))}</span>
                  </>
                )}
              </button>
            </div>
            {p.statement?.onNext && (
              <button onClick={p.statement.onNext} disabled={p.importing}
                className="w-full h-11 rounded-xl text-sm font-semibold text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800 disabled:opacity-50">
                ⏭ {p.statement.nextLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Editor */}
      {editing !== null && rows[editing] && (
        <EditorSheet i={editing} r={rows[editing]} t={t} p={p} onClose={() => setEditing(null)}
          assignCategory={assignCategory} assignTransfer={assignTransfer} patch={patch} createCategory={createCategory}
          onRemove={() => { removeRows(new Set([editing])); setEditing(null); }}
          onManageCategories={() => setShowCats(true)} />
      )}

      {/* Bulk category picker */}
      {bulkCat && (
        <BottomSheet onClose={() => setBulkCat(false)} title={<p className="text-lg font-semibold text-slate-800 dark:text-slate-100">{t("Category for {n} transactions", { n: picked.size })}</p>}>
          {(["EXPENSE", "INCOME"] as Dir[]).filter((d) => pickedDirs.has(d)).map((d) => (
            <div key={d} className="mb-4">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{d === "EXPENSE" ? t("For the expenses") : t("For the income")}</p>
              <CategoryGrid categories={categories.filter((c) => categoryFits(c, d) && !p.transferCatIds.has(c.id))} onPick={bulkApplyCategory} />
            </div>
          ))}
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("Each transaction only gets a category of its own type (expense or income). Transfers are left as they are.")}</p>
        </BottomSheet>
      )}

      {/* Settings */}
      {showSettings && (
        <BottomSheet onClose={() => setShowSettings(false)} title={<p className="text-lg font-semibold text-slate-800 dark:text-slate-100">{t("Import settings")}</p>}>
          <div className="space-y-5 pb-2">
            <button onClick={() => { setShowSettings(false); setShowCats(true); }}
              className="w-full flex items-center gap-3 h-14 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-left text-base font-semibold text-slate-700 dark:text-slate-200">
              🏷️ <span className="flex-1">{t("Manage categories")}</span> ›
            </button>
            {p.settings}
            {p.statement && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">{p.statement.label}</p>
                {p.statement.onNext && (
                  <button onClick={() => { setShowSettings(false); p.statement?.onNext?.(); }} className="h-11 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    {p.statement.nextLabel}
                  </button>
                )}
              </div>
            )}
          </div>
        </BottomSheet>
      )}

      {showCats && (
        <CategoryManagerSheet categories={p.categories} onChange={(list) => p.onCategoriesChanged(list as Category[])} onClose={() => setShowCats(false)} />
      )}

      {/* Quick categorize */}
      {triage && (
        <Triage queue={triage} rows={rows} t={t} p={p} onClose={() => setTriage(null)} assignCategory={assignCategory}
          assignTransfer={assignTransfer} createCategory={createCategory} onDone={() => { setTriage(null); setTab(counts.ready ? "ready" : "todo"); }} />
      )}
    </div>
  );
}

// ── feed row ────────────────────────────────────────────────────────────────

type T = (k: string, v?: Record<string, string | number>) => string;

function subtitle(r: ReviewRow, t: T, categories: Category[], wallets: Wallet[], walletOf: (r: ReviewRow) => string, rows: ReviewRow[]) {
  if (isLinked(r)) return { text: t(r.direction === "EXPENSE" ? "⇄ Transfer to {account}" : "⇄ Transfer from {account}", { account: r.link!.walletName }), tone: "text-indigo-600 dark:text-indigo-400" };
  if (isManualTransfer(r)) return { text: `${r.rule ? "⚡ " : ""}${t(r.direction === "EXPENSE" ? "⇄ Transfer to {account}" : "⇄ Transfer from {account}", { account: wallets.find((w) => w.id === r.transferTo)?.name ?? "?" })}`, tone: "text-indigo-600 dark:text-indigo-400" };
  if (r.pairId) {
    const other = rows.find((x) => x.pairId === r.pairId && x !== r);
    const w = other && wallets.find((x) => x.id === walletOf(other));
    return { text: t(r.direction === "EXPENSE" ? "⇄ Transfer to {account}" : "⇄ Transfer from {account}", { account: w?.name ?? other?.sourceAccount ?? t("other account") }), tone: "text-indigo-600 dark:text-indigo-400" };
  }
  const cat = categories.find((c) => c.id === r.categoryId);
  if (cat) return { text: `${r.rule ? "⚡ " : ""}${cat.name}`, tone: "text-slate-500 dark:text-slate-400" };
  return { text: t("Choose a category ›"), tone: "text-amber-600 dark:text-amber-400 font-semibold" };
}

function FeedRow({ r, t, categories, wallets, walletOf, rows, selecting, picked, onTap, onLong }: {
  r: ReviewRow; i: number; t: T; categories: Category[]; wallets: Wallet[]; walletOf: (r: ReviewRow) => string; rows: ReviewRow[];
  selecting: boolean; picked: boolean; onTap: () => void; onLong: () => void;
}) {
  const press = usePress(onTap, onLong);
  const amount = num(r.amount);
  const sub = subtitle(r, t, categories, wallets, walletOf, rows);
  return (
    <button type="button" {...press}
      className={`w-full flex items-center gap-3 px-4 py-3.5 min-h-[4.5rem] text-left select-none transition-colors ${picked ? "bg-emerald-50 dark:bg-emerald-950/30" : "active:bg-slate-50 dark:active:bg-slate-800/60"} ${r.imported ? "opacity-50" : ""}`}>
      {selecting ? (
        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border-2 ${picked ? "bg-emerald-700 border-emerald-500 text-white" : "border-slate-300 dark:border-slate-600"}`}>
          {picked && <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
        </span>
      ) : <Avatar r={r} categories={categories} />}
      <span className="flex-1 min-w-0">
        <span className="block text-base font-semibold text-slate-800 dark:text-slate-100 truncate">{r.description || t("(no description)")}</span>
        <span className={`block text-sm truncate ${sub.tone}`}>{sub.text}</span>
        {r.duplicate && !r.imported && (
          <span className="mt-1 inline-block px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
            {r.duplicate.recurring
              ? (r.replace ? t("↻ Reconciles recurring") : t("Possible recurring match"))
              : (r.replace ? t("↻ Replaces existing") : t("Already exists"))}
          </span>
        )}
      </span>
      <span className={`shrink-0 text-base font-semibold tabular-nums ${amountTone(r.direction, isTransferRow(r))}`}>
        {r.direction === "EXPENSE" ? "−" : "+"}{money(amount)}
      </span>
    </button>
  );
}

// ── category grid (shared by editor, bulk and triage) ───────────────────────

function CategoryGrid({ categories, selectedId, onPick, highlight }: {
  categories: Category[]; selectedId?: string; onPick: (c: Category) => void; highlight?: Set<string>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {categories.map((c) => {
        const sel = c.id === selectedId;
        return (
          <button key={c.id} type="button" onClick={() => onPick(c)}
            className={`flex items-center gap-2.5 min-h-14 px-3 py-2 rounded-2xl text-left border-2 transition-colors ${sel
              ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
              : "border-transparent bg-slate-100 dark:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700"}`}>
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm font-semibold ${colorFor(c.id)}`}>{c.name.trim().charAt(0).toUpperCase()}</span>
            <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-100 leading-tight line-clamp-2">{c.name}</span>
            {highlight?.has(c.id) && !sel && <span className="text-xs text-amber-500">★</span>}
          </button>
        );
      })}
    </div>
  );
}

function NewCategory({ direction, t, onCreate }: { direction: Dir; t: T; onCreate: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="mt-2 w-full h-12 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800">
      + {t(direction === "EXPENSE" ? "New expense category" : "New income category")}
    </button>
  );
  return (
    <div className="mt-2 flex gap-2">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Name…")}
        className="flex-1 min-w-0 px-4 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-base text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
      <button type="button" disabled={!name.trim() || busy} onClick={async () => { setBusy(true); try { await onCreate(name); setName(""); setOpen(false); } finally { setBusy(false); } }}
        className="h-12 px-4 rounded-2xl bg-emerald-700 text-white text-sm font-semibold disabled:opacity-40">{busy ? "…" : t("Create")}</button>
    </div>
  );
}

/**
 * "Part of a debt?" and the invoice PDF for one row, kept on the row until Import
 * (the debt link is made by the import, the invoice goes to Google Drive right after it).
 */
function RowExtras({ i, r, t, patch }: { i: number; r: ReviewRow; t: T; patch: (i: number, f: (r: ReviewRow) => ReviewRow) => void }) {
  const [debts, setDebts] = useState<DebtSummary[] | null>(null);
  const [open, setOpen] = useState(!!r.debt);
  const [drive, setDrive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  useEffect(() => { void driveConnected().then(setDrive); }, []);
  useEffect(() => { if (open && !debts) void loadDebts().then(setDebts); }, [open, debts]);
  // The debt picked here; the row is linked only once a purpose is chosen too (nothing is preselected)
  const [pickId, setPickId] = useState(r.debt?.id ?? "");
  const debt = debts?.find((d) => d.id === pickId);
  const amount = num(r.amount);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{t("Debt")}</p>
        {!open ? (
          <button type="button" onClick={() => setOpen(true)} className="w-full h-12 rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 text-sm font-semibold text-slate-600 dark:text-slate-300">
            {t("+ Part of a debt?")}
          </button>
        ) : debts === null ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p>
        ) : debts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("No debts yet.")} <a href="/mobile/debts" className="text-emerald-700 dark:text-emerald-400 underline">{t("Create one in Debts")}</a></p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {debts.map((d) => (
                <button key={d.id} type="button"
                  onClick={() => { setPickId(pickId === d.id ? "" : d.id); patch(i, (x) => ({ ...x, debt: undefined })); }}
                  className={`h-11 px-4 rounded-full text-sm font-semibold ${pickId === d.id ? "bg-amber-500 text-amber-950" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"}`}>
                  {d.name}
                </button>
              ))}
            </div>
            {debt && (
              <LinkPurposePicker id={`m-row-debt-${i}`} debt={debt} amount={amount} value={r.debt?.id === debt.id ? r.debt.purpose : null} large
                onChange={(purpose) => patch(i, (x) => ({ ...x, debt: { id: debt.id, name: debt.name, purpose } }))} />
            )}
          </div>
        )}
      </div>

      {drive && (
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{t("Invoice")}</p>
          <div className="flex items-center gap-2">
            <label className="flex-1 min-w-0 flex items-center gap-2 h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Icon name="paperclip" size={16} />
              <span className="truncate">{r.invoice ? r.invoice.name : t("Attach the invoice (PDF)")}</span>
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                const problem = invoiceProblem(f);
                setFileError(problem ? t(problem) : null);
                if (!problem) patch(i, (x) => ({ ...x, invoice: f }));
              }} />
            </label>
            {r.invoice && (
              <button type="button" onClick={() => patch(i, (x) => ({ ...x, invoice: undefined }))} aria-label={t("Remove invoice")}
                className="h-12 w-12 rounded-2xl text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800 flex items-center justify-center"><Icon name="close" size={18} /></button>
            )}
          </div>
          {fileError && <p className="mt-1 text-xs text-red-700 dark:text-red-400">{fileError}</p>}
        </div>
      )}
    </div>
  );
}

function RuleToggle({ on, setOn, pattern, setPattern, t, label }: { on: boolean; setOn: (v: boolean) => void; pattern: string; setPattern: (v: string) => void; t: T; label: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 space-y-2">
      <label className="flex items-center gap-3 min-h-11">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="w-6 h-6 rounded accent-emerald-500" />
        <span className="flex-1 text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
      </label>
      {on && (
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">{t("When the description contains:")}</p>
          <input value={pattern} onChange={(e) => setPattern(e.target.value)}
            className="w-full px-3 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-base font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
      )}
    </div>
  );
}

// ── editor sheet ────────────────────────────────────────────────────────────

function EditorSheet({ i, r, t, p, onClose, assignCategory, assignTransfer, patch, createCategory, onRemove, onManageCategories }: {
  i: number; r: ReviewRow; t: T; p: MobileReviewProps; onClose: () => void; onManageCategories: () => void;
  assignCategory: (i: number, id: string) => void; assignTransfer: (i: number, wid: string) => void;
  patch: (i: number, f: (r: ReviewRow) => ReviewRow) => void;
  createCategory: (name: string, d: Dir) => Promise<Category | null>; onRemove: () => void;
}) {
  const [ruleOn, setRuleOn] = useState(false);
  const [pattern, setPattern] = useState(() => suggestPattern(r.description));
  const [moreDetails, setMoreDetails] = useState(false);
  const cats = p.categories.filter((c) => categoryFits(c, r.direction) && !p.transferCatIds.has(c.id));
  const otherWallets = p.wallets.filter((w) => w.id !== p.walletOf(r));
  const locked = r.imported;
  const transfer = isTransferRow(r);

  async function done() {
    if (ruleOn && pattern.trim() && !locked) {
      if (r.categoryId) await p.saveRule(pattern, r.categoryId);
      else if (isManualTransfer(r) && r.transferTo) await p.saveTransferRule(pattern, r.transferTo, r.direction);
    }
    onClose();
  }

  return (
    <BottomSheet onClose={onClose}
      title={
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">{r.date}</p>
            <p className="text-lg font-semibold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">{r.description || t("(no description)")}</p>
          </div>
          <p className={`shrink-0 text-2xl font-semibold tabular-nums ${amountTone(r.direction, isTransferRow(r))}`}>
            {r.direction === "EXPENSE" ? "−" : "+"}{money(num(r.amount))}
          </p>
        </div>
      }
      footer={locked ? (
        <button onClick={onClose} className="w-full h-14 rounded-2xl bg-slate-200 dark:bg-slate-800 text-base font-semibold text-slate-700 dark:text-slate-200">{t("Close")}</button>
      ) : (
        <div className="flex gap-2">
          {r.selected ? (
            <button onClick={() => { p.updateRow(i, "selected", false); onClose(); }} className="h-14 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300">{t("Skip")}</button>
          ) : (
            <button onClick={() => p.updateRow(i, "selected", true)} className="h-14 px-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 text-sm font-semibold text-emerald-700 dark:text-emerald-400">{t("Include")}</button>
          )}
          <button onClick={() => void done()} className="flex-1 h-14 rounded-2xl bg-emerald-700 text-white text-lg font-semibold active:bg-emerald-800">{t("Done")}</button>
        </div>
      )}>
      <div className="space-y-5 pt-3">
        {locked && <p className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{t("Already imported — it can no longer be changed here.")}</p>}

        {/* Duplicate */}
        {r.duplicate && !locked && (
          <div className="rounded-2xl bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50 px-4 py-3 space-y-2">
            <p className="text-sm text-orange-900 dark:text-orange-200">
              {r.duplicate.recurring
                ? t("Expected recurring: {desc} · {cat} · {date}", { desc: r.duplicate.description || "—", cat: r.duplicate.categoryName, date: r.duplicate.recurring.date })
                : t("Already exists: {desc} · {cat}", { desc: r.duplicate.description || "—", cat: r.duplicate.categoryName })}
            </p>
            {r.duplicate.recurring && !r.replace && <p className="text-xs text-orange-700 dark:text-orange-300">{t("Is this the same transaction? Confirm to reconcile it without creating a duplicate.")}</p>}
            {r.duplicate.replaceable && !r.pairId ? (
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => patch(i, (x) => ({ ...x, replace: false, selected: false }))}
                  className={`h-11 rounded-xl text-sm font-semibold ${!r.replace ? "bg-orange-500 text-orange-950" : "bg-white dark:bg-slate-900 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-900"}`}>{t("Keep existing")}</button>
                <button onClick={() => patch(i, (x) => ({ ...x, replace: true, selected: true,
                  ...(x.duplicate?.recurring && (x.rule || !x.categoryId) ? { categoryId: x.duplicate.recurring.categoryId } : {}) }))}
                  className={`h-11 rounded-xl text-sm font-semibold ${r.replace ? "bg-orange-500 text-orange-950" : "bg-white dark:bg-slate-900 text-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-900"}`}>{r.duplicate.recurring ? t("Confirm match") : t("Replace it")}</button>
              </div>
            ) : <p className="text-xs text-orange-700 dark:text-orange-300">{t("Transfers and recurring transactions can't be replaced from an import")}</p>}
          </div>
        )}

        {/* Type: expense / income */}
        {!transfer && !locked && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
            {(["EXPENSE", "INCOME"] as Dir[]).map((d) => (
              <button key={d} onClick={() => r.direction !== d && p.toggleDirection(i)}
                className={`h-12 rounded-xl text-base font-semibold transition-colors ${r.direction === d
                  ? d === "EXPENSE" ? "bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 shadow-sm" : "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm"
                  : "text-slate-500"}`}>
                {d === "EXPENSE" ? `− ${t("Expense")}` : `+ ${t("Income")}`}
              </button>
            ))}
          </div>
        )}

        {/* Transfer states */}
        {isLinked(r) && (
          <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 px-4 py-3 space-y-2">
            <p className="text-sm text-indigo-900 dark:text-indigo-200">{t("Matches \"{desc}\" on {date} in {account} — both become one transfer between your accounts, not income/expense", { desc: r.link!.description ?? r.link!.categoryName, date: r.link!.date, account: r.link!.walletName })}</p>
            {!locked && <button onClick={() => patch(i, (x) => ({ ...x, linkOn: false }))} className="h-11 px-4 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-sm font-semibold text-indigo-700 dark:text-indigo-300">{t("Not a transfer — pick a category instead")}</button>}
          </div>
        )}
        {r.pairId && (
          <p className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 px-4 py-3 text-sm text-indigo-900 dark:text-indigo-200">{t("Currency exchange between your own accounts — imported as a transfer, not as income/expense")}</p>
        )}
        {isManualTransfer(r) && !locked && (
          <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 px-4 py-3 flex items-center gap-3">
            <p className="flex-1 text-sm font-semibold text-indigo-900 dark:text-indigo-200">
              {t(r.direction === "EXPENSE" ? "⇄ Transfer to {account}" : "⇄ Transfer from {account}", { account: p.wallets.find((w) => w.id === r.transferTo)?.name ?? "?" })}
            </p>
            <button onClick={() => patch(i, (x) => ({ ...x, transferTo: undefined, rule: undefined }))} className="h-11 px-3 rounded-xl text-sm font-semibold text-indigo-700 dark:text-indigo-300 active:bg-indigo-100 dark:active:bg-indigo-900/40">{t("Undo")}</button>
          </div>
        )}

        {/* Category */}
        {!isLinked(r) && !r.pairId && !locked && (
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{t("Category")}</p>
            {r.rule && r.categoryId && <p className="text-xs text-emerald-700 dark:text-emerald-400 mb-2">⚡ {t("Auto: description contains \"{0}\"", { 0: r.rule })}</p>}
            <CategoryGrid categories={cats} selectedId={r.categoryId} onPick={(c) => assignCategory(i, c.id)} />
            <NewCategory direction={r.direction} t={t} onCreate={async (name) => { const c = await createCategory(name, r.direction); if (c) assignCategory(i, c.id); }} />
            <button type="button" onClick={onManageCategories} className="mt-2 w-full h-11 rounded-xl text-sm font-semibold text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800">
              ✎ {t("Rename or delete categories")}
            </button>
            {r.link && (
              <button onClick={() => patch(i, (x) => ({ ...x, linkOn: true, selected: true }))}
                className="mt-3 w-full min-h-12 px-4 py-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 text-sm font-semibold text-indigo-700 dark:text-indigo-300 text-left">
                ⇄ {t("Link as a transfer with \"{desc}\" on {date} in {account}", { desc: r.link.description ?? r.link.categoryName, date: r.link.date, account: r.link.walletName })}
              </button>
            )}
            {otherWallets.length > 0 && !isManualTransfer(r) && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{r.direction === "EXPENSE" ? t("⇄ Transfer to account") : t("⇄ Transfer from account")}</p>
                <div className="flex flex-wrap gap-2">
                  {otherWallets.map((w) => (
                    <button key={w.id} onClick={() => assignTransfer(i, w.id)} className="h-11 px-4 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-sm font-semibold text-indigo-700 dark:text-indigo-300 active:bg-indigo-100">
                      {w.icon} {w.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Remember as a rule */}
        {!locked && !r.rule && (r.categoryId || isManualTransfer(r)) && (
          <RuleToggle on={ruleOn} setOn={setRuleOn} pattern={pattern} setPattern={setPattern} t={t}
            label={r.categoryId
              ? t("Always use \"{0}\" for similar descriptions", { 0: p.categories.find((c) => c.id === r.categoryId)?.name ?? "" })
              : t("Always treat similar descriptions as this transfer")} />
        )}

        {/* Debt + invoice */}
        {!locked && !transfer && <RowExtras i={i} r={r} t={t} patch={patch} />}

        {/* Details */}
        {!locked && (
          <div>
            <button onClick={() => setMoreDetails((v) => !v)} className="h-11 text-sm font-semibold text-slate-500 dark:text-slate-400">
              {moreDetails ? "▾" : "▸"} {t("Edit date, amount or description")}
            </button>
            {moreDetails && (
              <div className="grid grid-cols-2 gap-3 mt-2">
                <label className="block">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t("Date")}</span>
                  <input type="date" value={r.date} onChange={(e) => p.updateRow(i, "date", e.target.value)}
                    className="mt-1 w-full px-3 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-base text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t("Amount (€)")}</span>
                  <input inputMode="decimal" value={r.amount} onChange={(e) => p.updateRow(i, "amount", e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
                    className="mt-1 w-full px-3 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-base tabular-nums text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </label>
                <label className="block col-span-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t("Description")}</span>
                  <input value={r.description} onChange={(e) => p.updateRow(i, "description", e.target.value)}
                    className="mt-1 w-full px-3 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-base text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </label>
                <button onClick={onRemove} className="col-span-2 h-12 rounded-xl text-sm font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 active:bg-red-100">{t("Remove from this import")}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

// ── quick categorize (one card at a time) ───────────────────────────────────

function Triage({ queue, rows, t, p, onClose, onDone, assignCategory, assignTransfer, createCategory }: {
  queue: number[]; rows: ReviewRow[]; t: T; p: MobileReviewProps; onClose: () => void; onDone: () => void;
  assignCategory: (i: number, id: string) => void; assignTransfer: (i: number, wid: string) => void;
  createCategory: (name: string, d: Dir) => Promise<Category | null>;
}) {
  const [pos, setPos] = useState(0);
  const [ruleOn, setRuleOn] = useState(false);
  const [pattern, setPattern] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [leaving, setLeaving] = useState<"left" | "up" | null>(null);
  const touch = useRef<number | null>(null);

  // Skip cards that got a category meanwhile (e.g. through a rule created on a previous card)
  const remaining = queue.slice(pos).filter((i) => rows[i] && statusOf(rows[i]) === "todo");
  const current = remaining[0];
  const r = current !== undefined ? rows[current] : undefined;
  const handled = queue.length - remaining.length;
  // Cards left for "later" (still without a category) once we reach the end
  const later = queue.filter((i) => rows[i] && statusOf(rows[i]) === "todo").length;

  useEffect(() => {
    if (r) { setPattern(suggestPattern(r.description)); setRuleOn(false); setShowAll(false); }
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suggestions: the categories this import already uses most for the same direction
  const suggestions = useMemo(() => {
    if (!r) return [] as Category[];
    const freq = new Map<string, number>();
    rows.forEach((x) => { if (x.categoryId && x.direction === r.direction) freq.set(x.categoryId, (freq.get(x.categoryId) ?? 0) + 1); });
    return p.categories.filter((c) => categoryFits(c, r.direction) && !p.transferCatIds.has(c.id))
      .sort((a, b) => (freq.get(b.id) ?? 0) - (freq.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  }, [r, rows, p.categories, p.transferCatIds]);
  const topIds = new Set(suggestions.slice(0, 6).map((c) => c.id));

  function next() {
    // move `pos` to just after the current card
    const idx = queue.indexOf(current!);
    setLeaving("left");
    setTimeout(() => { setLeaving(null); setPos(idx + 1); }, 160);
  }
  async function pick(c: Category) {
    if (current === undefined || !r) return;
    assignCategory(current, c.id);
    if (ruleOn && pattern.trim()) await p.saveRule(pattern, c.id);
    const idx = queue.indexOf(current);
    setLeaving("up");
    setTimeout(() => { setLeaving(null); setPos(idx + 1); }, 160);
  }
  async function pickTransfer(w: Wallet) {
    if (current === undefined || !r) return;
    assignTransfer(current, w.id);
    if (ruleOn && pattern.trim()) await p.saveTransferRule(pattern, w.id, r.direction);
    const idx = queue.indexOf(current);
    setLeaving("up");
    setTimeout(() => { setLeaving(null); setPos(idx + 1); }, 160);
  }

  const otherWallets = r ? p.wallets.filter((w) => w.id !== p.walletOf(r)) : [];
  const progress = queue.length ? Math.round((handled / queue.length) * 100) : 100;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <BackToClose onClose={onClose} />
      <div className="flex items-center gap-2 px-3 h-16 shrink-0">
        <button onClick={onClose} aria-label={t("Close")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-slate-200 dark:active:bg-slate-800">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
        <p className="flex-1 text-lg font-semibold text-slate-800 dark:text-slate-100">{t("Quick categorize")}</p>
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums pr-2">{Math.min(handled + 1, queue.length)} / {queue.length}</p>
      </div>
      <div className="h-1.5 mx-4 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
        <div className="h-full bg-emerald-500 mm-progress" style={{ width: `${progress}%` }} />
      </div>

      {!r ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center gap-3">
          <p className="text-6xl">{later ? "👍" : "🎉"}</p>
          <p className="text-2xl font-semibold text-slate-800 dark:text-slate-100">{later ? t("End of the cards") : t("All done!")}</p>
          <p className="text-base text-slate-500 dark:text-slate-400">
            {later
              ? t(later === 1 ? "{n} transaction left for later still has no category." : "{n} transactions left for later still have no category.", { n: later })
              : t("Every transaction you went through now has a category.")}
          </p>
          {later > 0 && (
            <button onClick={() => setPos(0)} className="mt-4 w-full max-w-xs h-14 rounded-2xl bg-amber-500 text-amber-950 text-lg font-semibold active:bg-amber-600">{t("Go through them again")}</button>
          )}
          <button onClick={onDone} className={`${later ? "" : "mt-4 "}w-full max-w-xs h-14 rounded-2xl bg-emerald-700 text-white text-lg font-semibold active:bg-emerald-800`}>{t("Back to the list")}</button>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 pt-4 pb-4 space-y-4">
            {/* The card */}
            <div
              onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
              onTouchEnd={(e) => { const s = touch.current; touch.current = null; if (s !== null && e.changedTouches[0].clientX - s < -70) next(); }}
              className={`rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl shadow-slate-900/5 px-5 py-6 text-center transition-all duration-150 ${leaving === "left" ? "-translate-x-full opacity-0" : leaving === "up" ? "-translate-y-6 opacity-0" : ""}`}>
              <p className="text-sm text-slate-500 dark:text-slate-400 capitalize">
                {r.date ? new Date(`${r.date}T12:00:00`).toLocaleDateString(intlLocale(), { weekday: "long", day: "numeric", month: "long" }) : ""}
              </p>
              <p className="mt-2 text-xl font-semibold text-slate-800 dark:text-slate-100 break-words">{r.description || t("(no description)")}</p>
              <p className={`mt-4 text-4xl font-semibold tabular-nums ${amountTone(r.direction, isTransferRow(r))}`}>
                {r.direction === "EXPENSE" ? "−" : "+"}{money(num(r.amount))}
              </p>
              <button onClick={() => p.toggleDirection(current!)} className="mt-3 h-10 px-4 rounded-full bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-600 dark:text-slate-300">
                {r.direction === "EXPENSE" ? t("It's income? Switch") : t("It's an expense? Switch")}
              </button>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{showAll ? t("All categories") : t("Suggested")}</p>
              <CategoryGrid categories={showAll ? suggestions : suggestions.slice(0, 6)} onPick={(c) => void pick(c)} highlight={showAll ? topIds : undefined} />
              {suggestions.length > 6 && (
                <button onClick={() => setShowAll((v) => !v)} className="mt-2 w-full h-12 rounded-2xl text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800">
                  {showAll ? t("Show fewer") : t("More categories ({n})", { n: suggestions.length - 6 })}
                </button>
              )}
              <NewCategory direction={r.direction} t={t} onCreate={async (name) => { const c = await createCategory(name, r.direction); if (c) await pick(c); }} />
            </div>

            {otherWallets.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{r.direction === "EXPENSE" ? t("⇄ Transfer to account") : t("⇄ Transfer from account")}</p>
                <div className="flex flex-wrap gap-2">
                  {otherWallets.map((w) => (
                    <button key={w.id} onClick={() => void pickTransfer(w)} className="h-11 px-4 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-sm font-semibold text-indigo-700 dark:text-indigo-300 active:bg-indigo-100">{w.icon} {w.name}</button>
                  ))}
                </div>
              </div>
            )}

            <RuleToggle on={ruleOn} setOn={setRuleOn} pattern={pattern} setPattern={setPattern} t={t}
              label={t("Remember: use the category I pick for similar descriptions")} />
          </div>

          <div className="shrink-0 grid grid-cols-2 gap-2 px-4 pt-3 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95"
            style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
            <button onClick={() => { p.updateRow(current!, "selected", false); next(); }} className="h-14 rounded-2xl border border-slate-200 dark:border-slate-700 text-base font-semibold text-slate-600 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800">
              ⊘ {t("Don't import")}
            </button>
            <button onClick={next} className="h-14 rounded-2xl bg-slate-200 dark:bg-slate-800 text-base font-semibold text-slate-700 dark:text-slate-200 active:bg-slate-300 dark:active:bg-slate-700">
              {t("Later")} →
            </button>
          </div>
        </>
      )}
    </div>
  );
}
