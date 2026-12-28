"use client";

import { useEffect, useRef, useState } from "react";
import { categoryFits, isTransferCategoryName, UNCATEGORIZED_CATEGORY_NAMES } from "@/lib/categories";
import Papa from "papaparse";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useI18n } from "@/components/I18nProvider";
import { collectFromEntries, collectFromFileList, entriesFromDrop, STATEMENT_LIMITS, type CollectResult } from "@/lib/statementFiles";
import { intlLocale } from "@/lib/i18n/dictionaries";
import {
  findRule, hasCategory, isLinked, isManualTransfer, isTransferRow, matchesAny, normalizePattern, splitPatterns, suggestRulePattern, syncPairs, TRANSFER_OPT,
  type Category, type CategoryRule, type DuplicateMatch, type ReviewRow, type TransferLink, type Wallet,
} from "@/lib/importReview";
import MobileReview from "@/components/transactions/MobileReview";

/** Names of the default category in any language, plus the older "To categorize". */
const DEFAULT_CATEGORY_NAMES = UNCATEGORIZED_CATEGORY_NAMES;
import RuleDialog, { type RuleSeed, type RuleTarget } from "@/components/transactions/RuleDialog";
import { runRuleApply, undoRuleApply, type ApplyUndo, type RuleApply } from "@/lib/ruleApplyClient";
import CategoryManager from "@/components/settings/CategoryManager";
import { formatMoney } from "@/lib/money";
import BackToClose from "@/components/BackToClose";
import { noticeDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import RowDebtDialog from "@/components/transactions/RowDebtDialog";
import { driveConnected, invoiceProblem, uploadInvoice } from "@/lib/attachmentsClient";

/** One statement in a multi-file import, with the account it belongs to. */
interface QueueItem {
  id: string;
  file: File;
  path: string;              // relative path inside a dropped folder (display only)
  walletId: string;
  status: "pending" | "current" | "done";
  imported: number;
}

/** Suggest an account from the file path, e.g. "Revolut/2024/jan.pdf" or "revolut_2024.pdf" → "Revolut". */
function guessWalletFor(fileName: string, wallets: Wallet[], fallback: string): string {
  const name = fileName.toLowerCase();
  const hit = wallets.find((w) => w.name.toLowerCase().split(/[^a-z0-9]+/).some((t) => t.length >= 3 && name.includes(t)));
  return hit?.id ?? fallback;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function isoToInputDate(iso: string): string {
  // ISO "2024-01-15T..." → "2024-01-15"
  try { return new Date(iso).toISOString().slice(0, 10); } catch { return ""; }
}

/**
 * Parses amounts in either notation: "1.065,84" (PT/EU) or "1,065.84" (EN).
 * With both separators the last one is the decimal mark; with only one kind, it is a
 * thousands separator when it repeats or is followed by exactly 3 digits ("1.065" → 1065).
 */
function csvParseAmount(raw: string): string {
  let t = raw.replace(/[^\d.,]/g, "");
  const lastDot = t.lastIndexOf("."), lastComma = t.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const thousands = dec === "." ? "," : ".";
    t = t.split(thousands).join("").replace(dec, ".");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const parts = t.split(sep);
    const isThousands = parts.length > 2 || parts[parts.length - 1].length === 3;
    t = isThousands ? parts.join("") : parts.join(".");
  }
  const n = Math.abs(parseFloat(t) || 0);
  return n.toFixed(2);
}

function signFor(d?: "INCOME" | "EXPENSE") { return d === "EXPENSE" ? "−" : d === "INCOME" ? "+" : ""; }
function amountTone(d?: "INCOME" | "EXPENSE") {
  return d === "EXPENSE" ? "text-red-700 dark:text-red-400" : d === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-700 dark:text-slate-300";
}

/** A leading/trailing minus (or accounting parentheses) marks a debit. */
function csvIsNegative(raw: string): boolean {
  const t = raw.trim().replace(/[€$£\s]/g, "");
  return /^[-−–]/.test(t) || /[-−–]$/.test(t) || /^\(.*\)$/.test(t);
}

function csvParseDate(raw: string): string {
  if (!raw) return "";
  const d1 = new Date(raw);
  if (!isNaN(d1.getTime())) return d1.toISOString().slice(0, 10);
  const m = raw.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (m) {
    const d2 = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    if (!isNaN(d2.getTime())) return d2.toISOString().slice(0, 10);
  }
  return "";
}

function guessColumn(columns: string[], patterns: RegExp[]): string {
  for (const pat of patterns) { const f = columns.find((c) => pat.test(c)); if (f) return f; }
  return columns[0] ?? "";
}

// ── component ─────────────────────────────────────────────────────────────────

/** A statement in the fast import (progress screen). */
interface FastItem {
  id: string; path: string; walletId: string;
  status: "waiting" | "reading" | "importing" | "done" | "error";
  imported: number; duplicates: number; skipped: number; error?: string;
}

const isPdfName = (file: File) => file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";

/** Best guess of the date / amount / description columns of a CSV. */
function guessCsvColumns(cols: string[]) {
  return {
    date:   guessColumn(cols, [/date/i, /datum/i, /data/i]),
    amount: guessColumn(cols, [/amount/i, /valor/i, /montante/i, /montant/i, /debit/i, /d[ée]bito/i, /credit/i, /cr[ée]dito/i, /value/i]),
    desc:   guessColumn(cols, [/desc/i, /memo/i, /narr/i, /payee/i, /detail/i, /reference/i, /movimento/i]),
  };
}

/**
 * One CSV line → review row. With a signed amount column, "-" = expense and no sign = income;
 * otherwise `fallback` applies.
 */
function csvToRow(r: Record<string, string>, cols: { date: string; amount: string; desc: string }, signed: boolean, fallback: "INCOME" | "EXPENSE"): ReviewRow {
  const raw = r[cols.amount] ?? "";
  const detected: ReviewRow["direction"] | undefined = signed ? (csvIsNegative(raw) ? "EXPENSE" : "INCOME") : undefined;
  return {
    date:              csvParseDate(r[cols.date] ?? ""),
    amount:            csvParseAmount(raw),
    description:       (r[cols.desc] ?? "").slice(0, 300),
    categoryId:        "",
    direction:         detected ?? fallback,
    detectedDirection: detected,
    selected:          true,
  };
}

export default function ImportPage() {
  const { t } = useI18n();
  // when rendered under /mobile/import, links go back to the mobile view
  const isMobile = usePathname()?.startsWith("/mobile") ?? false;
  const backHref = isMobile ? "/mobile" : "/transactions";
  /** The list of transactions still in "Unknown", for categorizing later. */
  const categorizeHref = `${backHref}?uncategorized=1`;

  // navigation
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [maxStep, setMaxStep] = useState<1 | 2 | 3>(1);   // furthest step reached with the current file
  const [reviewKey, setReviewKey] = useState("");          // CSV mapping the review rows were built from

  // file source
  const [isPdf,      setIsPdf]      = useState(false);
  const [pdfMeta,    setPdfMeta]    = useState<{ pages: number; detected: number } | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [fileError,  setFileError]  = useState<string | null>(null);

  // CSV column mapping
  const [csvRaw,     setCsvRaw]     = useState<Record<string, string>[]>([]);
  const [columns,    setColumns]    = useState<string[]>([]);
  const [dateCol,    setDateCol]    = useState("");
  const [amountCol,  setAmountCol]  = useState("");
  const [descCol,    setDescCol]    = useState("");

  // shared
  const [direction,  setDirection]  = useState<"INCOME" | "EXPENSE">("EXPENSE");
  // target account for the whole import
  const [wallets,      setWallets]      = useState<Wallet[]>([]);
  const [walletId,     setWalletId]     = useState("");
  // statements with several accounts (Revolut EUR + USD): statement section → app account
  const [accountMap,   setAccountMap]   = useState<Record<string, string>>({});
  const [newWalletFor, setNewWalletFor] = useState<string | null>(null); // section the "+ New account" form is for ("" = main picker)
  const [newWalletName, setNewWalletName] = useState("");
  const [savingWallet,  setSavingWallet]  = useState(false);
  const [categoryId, setCategoryId] = useState(""); // bulk "apply to selected" category in the review step
  const [categories, setCategories] = useState<Category[]>([]);
  const [catsLoaded, setCatsLoaded] = useState(false);
  const [rules,      setRules]      = useState<CategoryRule[]>([]);

  // rules panel
  const [showRules,      setShowRules]      = useState(false);
  const [newRulePattern, setNewRulePattern] = useState("");
  const [newRuleCat,     setNewRuleCat]     = useState("");
  const [addRuleTo,      setAddRuleTo]      = useState<string | null>(null); // rule group with its "+" input open
  const [addRuleText,    setAddRuleText]    = useState("");
  const [savingRule,     setSavingRule]     = useState(false);

  // review (step 3)
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>([]);
  const [search,     setSearch]     = useState("");
  const [filterCat,  setFilterCat]  = useState<"all" | "none" | string>("all");
  const [dateFrom,   setDateFrom]   = useState("");
  const [dateTo,     setDateTo]     = useState("");
  const [checkingDups, setCheckingDups] = useState(false);

  // new-category inline form
  const [showNewCat,    setShowNewCat]    = useState(false);
  const [newCatName,    setNewCatName]    = useState("");
  const [newCatDir,     setNewCatDir]     = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [savingCat,     setSavingCat]     = useState(false);
  const [showCatManager, setShowCatManager] = useState(false);
  const [showAllPreview, setShowAllPreview] = useState(false);
  // Go straight from upload to "Edit" for every statement (remembered on this device)
  const [skipReview, setSkipReviewState] = useState(() => { try { return localStorage.getItem("mm.import.skipReview") === "1"; } catch { return false; } });
  // Fast import: statements read, checked and imported in the background, with a progress screen
  const [fast, setFast] = useState<{ items: FastItem[]; running: boolean } | null>(null);
  const setSkipReview = (v: boolean) => { setSkipReviewState(v); try { localStorage.setItem("mm.import.skipReview", v ? "1" : "0"); } catch { /* private mode */ } };
  const autoReviewed = useRef<string | null>(null);

  // import result
  const [importing,      setImporting]      = useState(false);
  const [lastBatch,      setLastBatch]      = useState<number | null>(null); // rows imported in last batch
  const [totalImported,  setTotalImported]  = useState(0);
  const [totalUncategorized, setTotalUncategorized] = useState(0); // imported into "Unknown" this session, to categorize later
  const [done,           setDone]           = useState(false); // user clicked "Finish"

  // statements queue (several files, each with its own account)
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const currentItem = queue.find((q) => q.status === "current");
  const nextItem    = queue.find((q) => q.status === "pending");
  // The statement before the current one (to go back and review it again)
  const prevItem    = currentItem ? queue[queue.indexOf(currentItem) - 1] : undefined;
  // The statement after this one in the list; at the end, a statement skipped earlier
  const forwardItem = (currentItem ? queue[queue.indexOf(currentItem) + 1] : undefined)
    ?? queue.find((q) => q.status === "pending" && q !== currentItem);

  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [addNotice, setAddNotice] = useState<string | null>(null);

  useEffect(() => {
    // A failed request must not become the category list (a 500 body is an object, and .filter on it crashes the page)
    fetch("/api/category").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((list: Category[]) => { setCategories(Array.isArray(list) ? list : []); setCatsLoaded(true); }).catch(() => {});
    fetch("/api/category-rules").then((r) => r.ok ? r.json() : []).then((x) => setRules(Array.isArray(x) ? x : [])).catch(() => {});
    fetch("/api/wallets").then((r) => r.ok ? r.json() : { wallets: [] }).then(({ wallets }: { wallets: Wallet[] }) => {
      setWallets(wallets);
      setWalletId((cur) => cur || (wallets.find((w) => w.isDefault) ?? wallets[0])?.id || "");
    }).catch(() => {});
  }, []);

  // ── auto-category rules ───────────────────────────────────────────────────

  /** Apply rules to non-imported rows. Rows without a match keep their current category. */
  function applyRules(rows: ReviewRow[], ruleList: CategoryRule[] = rules, onlyEmpty = false): ReviewRow[] {
    return rows.map((r) => {
      if (r.imported || r.pairId || isLinked(r) || (onlyEmpty && (r.categoryId || r.transferTo))) return r;
      const rule = findRule(r.description, ruleList);
      // Transfer rule: keep the row's direction, it only says which account is on the other side
      if (rule?.transferWalletId) {
        if (rule.transferWalletId === walletOf(r) || !wallets.some((w) => w.id === rule.transferWalletId)) return r;
        return { ...r, transferTo: rule.transferWalletId, categoryId: "", rule: rule.pattern };
      }
      const cat  = rule && categories.find((c) => c.id === rule.categoryId);
      // The statement's own debit/credit wins over a rule pointing to the other direction
      if (cat && r.detectedDirection && !categoryFits(cat, r.detectedDirection)) return r;
      // An income/expense-only category sets the direction; a "both" category keeps the row's own
      return cat ? { ...r, categoryId: cat.id, direction: cat.direction === "BOTH" ? r.direction : cat.direction, rule: rule.pattern, transferTo: undefined } : r;
    });
  }

  /** Saves one rule per pattern, all pointing to the same category (or transfer account). */
  async function saveRules(patterns: string[], target: { categoryId: string } | { transferWalletId: string; direction: "INCOME" | "EXPENSE" }) {
    const norms = [...new Set(patterns.map(normalizePattern).filter(Boolean))];
    if (norms.length === 0) return;
    setSavingRule(true);
    try {
      const res = await fetch("/api/category-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patterns: norms, ...target }),
      });
      if (!res.ok) { void noticeDialog(t("Failed to save rule.")); return false; }
      const saved: CategoryRule[] = await res.json();
      const savedPatterns = new Set(saved.map((r) => r.pattern));
      const next = [...rules.filter((r) => !savedPatterns.has(r.pattern)), ...saved];
      setRules(next);
      setReviewRows((rows) => applyRules(rows, next));
      return true;
    } finally { setSavingRule(false); }
  }

  // A category deleted in "Manage categories" is removed from the rows that had it
  useEffect(() => {
    if (categories.length === 0) return;
    const ids = new Set(categories.map((c) => c.id));
    setReviewRows((rows) => rows.some((r) => r.categoryId && !ids.has(r.categoryId))
      ? rows.map((r) => (r.categoryId && !ids.has(r.categoryId) ? { ...r, categoryId: "", rule: undefined } : r))
      : rows);
  }, [categories]);

  // With "skip review" on, a statement that reaches step 2 and is ready goes straight to "Edit"
  useEffect(() => {
    if (!skipReview || step !== 2 || checkingDups) return;
    const ready = isPdf ? reviewRows.length > 0 : csvRaw.length > 0 && !!dateCol && !!amountCol;
    const key = `${currentItem?.id ?? "file"}:${isPdf ? reviewRows.length : csvRaw.length}`;
    if (!ready || autoReviewed.current === key) return;
    autoReviewed.current = key;
    continueToReview();
  }, [skipReview, step, checkingDups, isPdf, reviewRows.length, csvRaw.length, dateCol, amountCol, currentItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Rule dialog (create a rule with a live preview) + the confirmation shown after saving. */
  const [ruleDialog, setRuleDialog] = useState<RuleSeed | null>(null);
  /** Row whose "part of a debt?" dialog is open, and whether invoices can go to Google Drive */
  const [debtRow, setDebtRow] = useState<number | null>(null);
  const [driveOk, setDriveOk] = useState(false);
  useEffect(() => { void driveConnected().then(setDriveOk); }, []);

  function pickInvoice(i: number, file: File | undefined) {
    if (!file) return;
    const problem = invoiceProblem(file);
    if (problem) { void noticeDialog(t(problem)); return; }
    setReviewRows((rows) => rows.map((x, idx) => (idx === i ? { ...x, invoice: file } : x)));
  }
  const [ruleNotice, setRuleNotice] = useState<string | null>(null);
  const [ruleUndo, setRuleUndo] = useState<ApplyUndo | null>(null);
  async function saveFromDialog(patterns: string[], target: RuleTarget, apply?: RuleApply) {
    const applied = reviewRows.filter((r) => !r.imported && !r.pairId && matchesAny(r.description, patterns) &&
      ("transferWalletId" in target || categoryFits(categories.find((c) => c.id === target.categoryId) ?? { direction: "" }, r.direction))).length;
    if (!(await saveRules(patterns, target))) return;
    const name = "categoryId" in target ? categories.find((c) => c.id === target.categoryId)?.name : `⇄ ${wallets.find((w) => w.id === target.transferWalletId)?.name ?? "?"}`;
    let notice = t(applied === 1 ? "Rule saved: \"{pattern}\" → {target} · applied to {n} row" : "Rule saved: \"{pattern}\" → {target} · applied to {n} rows", { pattern: patterns.join(", "), target: name ?? "?", n: applied });
    setRuleUndo(null);
    // F08: also run it over transactions already saved
    if (apply && "categoryId" in target) {
      const done = await runRuleApply(patterns.map(normalizePattern), target.categoryId, apply);
      if ("error" in done) notice += " · " + t("applying it to saved transactions failed: {0}", { 0: t(done.error) });
      else {
        notice += " · " + t(done.updated === 1 ? "{n} saved transaction updated" : "{n} saved transactions updated", { n: done.updated });
        if (done.previous.length) setRuleUndo(done.previous);
      }
    }
    setRuleNotice(notice);
    setRuleDialog(null);
    setShowRules(true);
  }

  // Single pattern (from a row's description, which may itself contain commas)
  const saveRule = (pattern: string, catId: string) => catId ? saveRules([pattern], { categoryId: catId }) : undefined;
  const saveTransferRule = (pattern: string, transferWalletId: string, direction: "INCOME" | "EXPENSE") =>
    saveRules([pattern], { transferWalletId, direction });

  /** "Add rule" in the rules panel: the select holds a category id or TRANSFER_OPT + account id. */
  function addPanelRule() {
    const patterns = splitPatterns(newRulePattern);
    if (patterns.length === 0 || !newRuleCat) return;
    // A transfer rule keeps each row's own direction on import; `direction` only picks the stored Transfer category
    saveRules(patterns, newRuleCat.startsWith(TRANSFER_OPT)
      ? { transferWalletId: newRuleCat.slice(TRANSFER_OPT.length), direction: "EXPENSE" }
      : { categoryId: newRuleCat });
    setNewRulePattern("");
  }

  async function deleteRule(id: string) {
    const res = await fetch(`/api/category-rules?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setRules((prev) => prev.filter((r) => r.id !== id));
  }

  /** Flags rows that already exist in the account; those start deselected so they aren't imported twice. */
  /** App account a row goes to: its statement section's mapping, else the main picker. */
  function walletOf(r: ReviewRow, map: Record<string, string> = accountMap, fallback: string = walletId) {
    return (r.sourceAccount && map[r.sourceAccount]) || fallback;
  }

  async function markDuplicates(rows: ReviewRow[], targetWallet: string = walletId, map: Record<string, string> = accountMap): Promise<ReviewRow[]> {
    try {
      const res = await fetch("/api/transactions/import/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: rows.map((r) => ({ date: r.date, amount: parseFloat(r.amount) || 0, description: r.description, direction: r.direction, walletId: walletOf(r, map, targetWallet) || undefined })),
          walletId: targetWallet || undefined,
        }),
      });
      if (!res.ok) return rows;
      const { matches, links } = (await res.json()) as { matches: (DuplicateMatch | null)[]; links?: (TransferLink | null)[] };
      return syncPairs(rows.map((r0, i) => {
        if (r0.imported) return r0;
        // An account change can make a transfer point at the row's own account: drop it
        const r = r0.transferTo && r0.transferTo === walletOf(r0, map, targetWallet) ? { ...r0, transferTo: undefined, rule: undefined } : r0;
        const dup = matches[i] ?? undefined;
        if (dup && r.duplicate?.id === dup.id) return { ...r, duplicate: dup, link: undefined, linkOn: false }; // same match as before: keep skip/replace choice
        // A predicted recurring occurrence: a probable match is reconciled (the bank's row replaces the
        // prediction, keeping its category); an ambiguous one waits for the user to confirm.
        if (dup?.recurring && dup.replaceable && !r.pairId) {
          const reconcileIt = dup.recurring.status === "probable";
          return { ...r, duplicate: dup, replace: reconcileIt, selected: reconcileIt, link: undefined, linkOn: false, transferTo: undefined,
            categoryId: reconcileIt && (r.rule || !r.categoryId) ? dup.recurring.categoryId : r.categoryId };
        }
        if (dup) return { ...r, duplicate: dup, replace: false, selected: false, link: undefined, linkOn: false };
        // The other leg of a transfer already imported in another account
        const link = r.pairId ? undefined : links?.[i] ?? undefined;
        const base = { ...r, duplicate: undefined, replace: false };
        if (!link) return { ...base, link: undefined, linkOn: false };
        if (r.link?.id === link.id) return { ...base, link };              // same suggestion: keep the user's choice
        return { ...base, link, linkOn: true, selected: true };
      }));
    } catch { return rows; }
  }

  async function goToReview(rows: ReviewRow[]) {
    setCheckingDups(true);
    try {
      // Rules only fill rows without a category, so categories picked in an earlier visit survive
      setReviewRows(await markDuplicates(applyRules(rows, rules, true)));
      setFilterCat("all");
      setStep(3);
      setMaxStep(3);
    } finally { setCheckingDups(false); }
  }

  function setDuplicateAction(action: "skip" | "replace" | "remove") {
    setReviewRows((rows) => action === "remove"
      ? rows.filter((r) => r.imported || !r.duplicate)
      : rows.map((r) => {
          if (r.imported || !r.duplicate) return r;
          const replace = action === "replace" && r.duplicate.replaceable && !r.pairId;
          return { ...r, replace, selected: replace };
        }));
  }

  const catsFor = (d: "INCOME" | "EXPENSE") => categories.filter((c) => categoryFits(c, d));
  // The "Transfer" categories belong to real transfers (created with both legs); picking them as a plain
  // category would count as income/expense, so the select offers "⇄ account" options instead.
  // Rules grouped by target, so one category shows all its descriptions together
  const ruleGroups = (() => {
    const groups = new Map<string, { key: string; label: string; categoryId: string; transferWalletId?: string; direction: "INCOME" | "EXPENSE"; rules: CategoryRule[] }>();
    for (const r of rules) {
      const cat = categories.find((c) => c.id === r.categoryId);
      const key = r.transferWalletId ? `w:${r.transferWalletId}` : `c:${r.categoryId}`;
      let g = groups.get(key);
      if (!g) {
        const w = r.transferWalletId ? wallets.find((x) => x.id === r.transferWalletId) : undefined;
        g = {
          key,
          label: r.transferWalletId ? `⇄ ${w?.name ?? "?"}` : cat?.name ?? "?",
          categoryId: r.categoryId,
          transferWalletId: r.transferWalletId ?? undefined,
          direction: cat?.direction === "INCOME" ? "INCOME" : "EXPENSE",
          rules: [],
        };
        groups.set(key, g);
      }
      g.rules.push(r);
    }
    const list = [...groups.values()];
    list.forEach((g) => g.rules.sort((a, b) => a.pattern.localeCompare(b.pattern)));
    // Transfers last, then expense categories before income, alphabetical
    return list.sort((a, b) =>
      Number(!!a.transferWalletId) - Number(!!b.transferWalletId) ||
      (a.direction === b.direction ? 0 : a.direction === "EXPENSE" ? -1 : 1) ||
      a.label.localeCompare(b.label));
  })();
  const transferCatIds = new Set(categories.filter((c) => c.name === "Transfer").map((c) => c.id));
  const pdfDetected = reviewRows.filter((r) => r.detectedDirection).length;

  // ── upload handler ────────────────────────────────────────────────────────

  /** Sends a PDF statement to the parser. Throws with a message the user can read. */
  async function parsePdf(file: File, onPages?: (pages: number) => void): Promise<ReviewRow[]> {
    // Send as base64 JSON: multipart binary uploads were being corrupted on Vercel.
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload  = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const res  = await fetch("/api/transactions/parse-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: file.name, data: base64 }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(t("Failed to parse PDF ({0}): {1}", { 0: res.status, 1: data.error ?? "Unknown error" }));
    onPages?.(data.pageCount);
    return (data.rows as { date: string; amount: number; description: string; direction?: "INCOME" | "EXPENSE"; internal?: boolean; account?: string; pairId?: string }[]).map((r) => ({
      date:              isoToInputDate(r.date),
      amount:            r.amount.toFixed(2),
      description:       r.description,
      categoryId:        "",
      direction:         r.direction ?? direction,
      detectedDirection: r.direction,
      // own-account moves start unticked, unless both legs were found → imported as a transfer
      selected:          !r.internal || !!r.pairId,
      sourceAccount:     r.account,
      pairId:            r.pairId,
    }));
  }

  /** Several statement accounts in one PDF: suggest an app account with the same currency (e.g. "Revolut USD"). */
  function suggestAccountMap(rows: ReviewRow[], targetWallet: string): Record<string, string> {
    const sections = [...new Set(rows.map((r) => r.sourceAccount).filter((a): a is string => !!a))];
    const map: Record<string, string> = {};
    if (sections.length > 1) {
      for (const sec of sections) {
        const cur = sec.match(/\(([A-Z]{3})\)/)?.[1];
        const match = cur && wallets.find((w) => new RegExp(`\\b${cur}\\b`, "i").test(w.name));
        map[sec] = match ? match.id : targetWallet;
      }
    }
    return map;
  }

  async function handleFile(file: File, targetWallet: string = walletId) {
    setFileError(null);
    // A new file starts over: previous review work belongs to the old file
    setReviewRows([]); setReviewKey(""); setMaxStep(1); setLastBatch(null); setTotalImported(0); setAccountMap({});
    const isPdfFile = isPdfName(file);
    setIsPdf(isPdfFile);

    if (isPdfFile) {
      if (file.size > 3 * 1024 * 1024) {
        setFileError(t("PDF is too large (max 3 MB). Try splitting it into smaller files."));
        return;
      }
      setPdfLoading(true);
      try {
        const rows = await parsePdf(file, (pages) => setPdfMeta({ pages, detected: 0 }));
        setPdfMeta((m) => ({ pages: m?.pages ?? 0, detected: rows.length }));
        setAccountMap(suggestAccountMap(rows, targetWallet));
        setReviewRows(rows);
        setStep(2); // PDF → configure step
        setMaxStep(2);
      } catch (e) { setFileError(e instanceof Error ? e.message : t("Failed to upload or parse the PDF: {0}", { 0: String(e) })); }
      finally  { setPdfLoading(false); }
    } else {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete(res) {
          applyTabular(res.data as Record<string, string>[], res.meta.fields ?? []);
        },
      });
    }
  }

  // ── statements queue ──────────────────────────────────────────────────────

  /** Summarises what was skipped while adding files/folders, so nothing is dropped silently. */
  function describeRejections(r: CollectResult): string | null {
    const parts: string[] = [];
    if (r.rejected.unsupported) parts.push(t("{n} not CSV/PDF", { n: r.rejected.unsupported }));
    if (r.rejected.invalidContent) parts.push(t("{n} with invalid content (not a real PDF/CSV)", { n: r.rejected.invalidContent }));
    if (r.rejected.tooLarge) parts.push(t("{n} too large (max 3 MB per PDF, 5 MB per CSV)", { n: r.rejected.tooLarge }));
    if (r.rejected.empty) parts.push(t("{n} empty", { n: r.rejected.empty }));
    if (r.rejected.hidden) parts.push(t("{n} hidden/system files", { n: r.rejected.hidden }));
    if (r.rejected.limit) parts.push(t("{n} over the limit of {max} statements", { n: r.rejected.limit, max: STATEMENT_LIMITS.maxFiles }));
    const head = r.truncated ? t("The folder is too big or too deep — only part of it was read.") + " " : "";
    return parts.length || head ? head + t("Skipped: {list}.", { list: parts.join(", ") || "—" }) : null;
  }

  async function addCollected(collect: Promise<CollectResult>) {
    setFileError(null); setAddNotice(null); setScanning(true);
    try {
      const res = await collect;
      const fallback = walletId || wallets.find((w) => w.isDefault)?.id || "";
      setQueue((q) => [
        ...q,
        ...res.files
          .filter((c) => !q.some((x) => x.path === c.path && x.file.size === c.file.size && x.status !== "done"))
          .map((c) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            file: c.file,
            path: c.path,
            walletId: guessWalletFor(c.path, wallets, fallback),
            status: "pending" as const,
            imported: 0,
          })),
      ]);
      const notice = describeRejections(res);
      if (res.files.length === 0) setFileError(notice ?? t("No CSV or PDF statements found."));
      else setAddNotice(notice);
    } catch {
      setFileError(t("Could not read the selected files."));
    } finally {
      setScanning(false);
      if (fileRef.current) fileRef.current.value = "";
      if (folderRef.current) folderRef.current.value = "";
    }
  }

  const pendingCount = () => queue.filter((x) => x.status !== "done").length;

  function addFiles(list: FileList | File[] | null | undefined) {
    if (!list || list.length === 0) return;
    void addCollected(collectFromFileList(list, pendingCount()));
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    if (pdfLoading || scanning) return;
    // Entries must be taken synchronously, before the event returns
    const { entries, files } = entriesFromDrop(e.dataTransfer);
    if (entries.length) void addCollected(collectFromEntries(entries, pendingCount()));
    else addFiles(files);
  }

  function setItemWallet(id: string, wid: string) {
    setQueue((q) => q.map((x) => x.id === id ? { ...x, walletId: wid } : x));
  }

  function removeItem(id: string) {
    setQueue((q) => q.filter((x) => x.id !== id));
  }

  /** Marks the current statement as done and opens the given one (or the next pending). */
  async function startItem(item: QueueItem | undefined) {
    if (!item) return;
    setQueue((q) => q.map((x) =>
      x.id === item.id ? { ...x, status: "current" }
        : x.status === "current" ? { ...x, status: x.imported > 0 ? "done" : "pending" }
        : x));
    setDone(false);
    setShowAllPreview(false);
    setWalletId(item.walletId);
    await handleFile(item.file, item.walletId);
  }

  function applyTabular(rows: Record<string, string>[], cols: string[]) {
    setCsvRaw(rows);
    setColumns(cols);
    const g = guessCsvColumns(cols);
    setDateCol(g.date);
    setAmountCol(g.amount);
    setDescCol(g.desc);
    setStep(2);
    setMaxStep(2);
  }

  // Signed amount column (some values start with "-"): "-" = expense, no sign = income.
  // If no value carries a sign, the file can't tell debits from credits, so the chosen direction applies.
  const csvSigned = !!amountCol && csvRaw.some((r) => csvIsNegative(r[amountCol] ?? ""));

  function csvRow(r: Record<string, string>): ReviewRow {
    return csvToRow(r, { date: dateCol, amount: amountCol, desc: descCol }, csvSigned, direction);
  }

  // Build preview rows for CSV mapping step
  const csvPreview: ReviewRow[] = (showAllPreview ? csvRaw.slice(0, 2000) : csvRaw.slice(0, 5)).map(csvRow);

  function buildCsvReviewRows(): ReviewRow[] {
    return csvRaw.map(csvRow);
  }

  /**
   * Step 2 → 3. Keeps whatever was done in the review (categories, edits, removed rows)
   * unless the step-2 settings changed in a way that invalidates it.
   */
  function continueToReview() {
    if (isPdf) {
      goToReview(reviewRows.map((r) => {
        if (r.imported) return r;
        // Direction comes from the statement; the fallback only covers rows it couldn't tell
        const rowDir = r.detectedDirection ?? direction;
        return rowDir === r.direction ? r : { ...r, direction: rowDir, categoryId: "", rule: undefined };
      }));
    } else {
      const key = [dateCol, amountCol, descCol, direction].join("|");
      // Same column mapping as last time → reuse the edited rows; otherwise rebuild from the file
      const rows = key === reviewKey && reviewRows.length > 0 ? reviewRows : buildCsvReviewRows();
      setReviewKey(key);
      goToReview(rows);
    }
  }

  /** Stepper navigation: any step already reached with this file. */
  function goToStep(n: 1 | 2 | 3) {
    if (n === step || n > maxStep || checkingDups) return;
    if (n === 3) continueToReview();
    else setStep(n);
  }

  // ── row update helpers ────────────────────────────────────────────────────

  /** Flip income/expense on one row; its category belongs to the old direction, so it is cleared. */
  function toggleRowDirection(i: number) {
    setReviewRows((rows) => rows.map((r, idx) => idx === i
      ? { ...r, direction: r.direction === "EXPENSE" ? "INCOME" : "EXPENSE", categoryId: "", rule: undefined, link: undefined, linkOn: false }
      : r));
  }

  function updateRow(i: number, field: keyof ReviewRow, value: string | boolean) {
    setReviewRows((rows) => {
      // Ticking one leg of a transfer ticks the other one too
      const pair = field === "selected" ? rows[i]?.pairId : undefined;
      return rows.map((r, idx) => idx === i || (pair && r.pairId === pair && !r.imported) ? { ...r, [field]: value } : r);
    });
  }

  function deleteRow(i: number) {
    setReviewRows((rows) => syncPairs(rows.filter((_, idx) => idx !== i)));
  }

  function toggleAll(val: boolean) {
    const visibleIndices = new Set(visibleRows.map((r) => r.originalIndex));
    setReviewRows((rows) =>
      rows.map((r, i) => {
        if (r.imported || !visibleIndices.has(i)) return r;
        // "Select all" never pulls in existing duplicates unless they're set to replace
        if (val && r.duplicate && !r.replace) return r;
        return { ...r, selected: val };
      })
    );
    setReviewRows((rows) => syncPairs(rows));
  }

  function removeSelected() {
    setReviewRows((rows) => syncPairs(rows.filter((r) => r.imported || !r.selected)));
  }

  const selectedRows  = reviewRows.filter((r) => r.selected && !r.imported);
  const bulkCat       = categories.find((c) => c.id === categoryId);
  const bulkDir       = bulkCat?.direction;   // "BOTH" fits every row
  const bulkTargets   = bulkCat ? selectedRows.filter((r) => categoryFits(bulkCat, r.direction) && !isTransferRow(r)).length : 0;
  const remainingRows = reviewRows.filter((r) => !r.imported);
  const pendingDups   = remainingRows.filter((r) => r.duplicate);
  const replacingDups = pendingDups.filter((r) => r.replace);
  const linkedRows    = remainingRows.filter(isLinked);

  const searchLower = search.toLowerCase().trim();
  const visibleRows = reviewRows
    .map((r, i) => ({ ...r, originalIndex: i }))
    .filter((r) => {
      if (searchLower && !(
        r.description.toLowerCase().includes(searchLower) ||
        r.date.includes(searchLower) ||
        r.amount.includes(searchLower)
      )) return false;
      if (dateFrom && (!r.date || r.date < dateFrom)) return false;
      if (dateTo   && (!r.date || r.date > dateTo))   return false;
      if (filterCat === "dup") return !!r.duplicate && !r.imported;
      if (filterCat === "none" && hasCategory(r)) return false;
      if (filterCat !== "all" && filterCat !== "none" && r.categoryId !== filterCat) return false;
      return true;
    });

  // ── import ────────────────────────────────────────────────────────────────

  /**
   * Imports every selected row. Categorizing is optional: rows without a category go to the
   * "Unknown" bucket (on the server), still count in balances and totals, and can be sorted
   * out later in Transactions.
   */
  async function handleImport(source: ReviewRow[] = reviewRows): Promise<boolean> {
    const importable = (r: ReviewRow) => r.selected && !r.imported && !!r.amount && parseFloat(r.amount) > 0 && !!r.date;
    const validSelected = source.map((r, i) => ({ r, i })).filter(({ r }) => importable(r));
    if (validSelected.length === 0) { void noticeDialog(t("No valid rows selected. Each selected row needs a date and an amount.")); return false; }

    // track which original indices are being imported
    const importingIndices = new Set(
      source
        .map((r, i) => ({ r, i }))
        .filter(({ r }) => importable(r))
        .map(({ i }) => i)
    );

    setImporting(true);
    try {
      const res  = await fetch("/api/transactions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: validSelected.map(({ r, i }) => ({
            // Debt and invoice: regular rows only (a transfer is money between the user's own accounts)
            ...(!isTransferRow(r) && r.debt ? { debtId: r.debt.id, debtPurpose: r.debt.purpose } : {}),
            ...(!isTransferRow(r) && r.invoice ? { ref: String(i) } : {}),
            date:        new Date(r.date).toISOString(),
            amount:      parseFloat(r.amount),
            description: r.description,
            categoryId:  r.categoryId || undefined,
            ...(r.categoryId && r.rule ? { rule: r.rule } : {}),
            direction:   r.direction,
            walletId:    walletOf(r) || undefined,
            ...(r.pairId ? { pairId: r.pairId } : {}),
            ...(isLinked(r) ? { linkId: r.link!.id } : {}),
            ...(isManualTransfer(r) ? { transferWalletId: r.transferTo } : {}),
            ...(r.duplicate && r.replace && !r.pairId ? { replaceId: r.duplicate.id } : {}),
          })),
          walletId: walletId || undefined,
          uncategorizedName: t("Unknown"),
        }),
      });
      const data = await res.json();
      if (!res.ok) { void noticeDialog(t("Import failed: {0}", { 0: data.error ?? res.status })); return false; }
      // Mark imported rows; deselect them so they can't be imported again
      setReviewRows((rows) =>
        rows.map((r, i) =>
          importingIndices.has(i) ? { ...r, imported: true, selected: false } : r
        )
      );
      const n = (data.inserted ?? 0) - (data.mirrored ?? 0) + (data.replaced ?? 0);
      setLastBatch(n);
      setTotalImported((t) => t + n);
      setTotalUncategorized((u) => u + (data.uncategorized ?? 0));
      if (data.uncategorizedCategory) {
        const bucket: Category = { ...data.uncategorizedCategory, direction: "BOTH" };
        defaultCatRef.current = bucket;
        setCategories((prev) => (prev.some((c) => c.id === bucket.id) ? prev : [...prev, bucket]));
      }
      setQueue((q) => q.map((x) => x.status === "current" ? { ...x, imported: x.imported + n } : x));

      // Invoices go to Google Drive one by one now that the transactions exist
      const refs: Record<string, string> = data.refs ?? {};
      const failed: string[] = [];
      for (const [ref, txId] of Object.entries(refs)) {
        const row = source[Number(ref)];
        if (!row?.invoice) continue;
        const up = await uploadInvoice(txId, row.invoice);
        if ("error" in up) failed.push(`${row.description || row.date}: ${t(up.error)}`);
        else setReviewRows((rows) => rows.map((x, idx) => (idx === Number(ref) ? { ...x, invoice: undefined } : x)));
      }
      if (failed.length) void noticeDialog(t("Imported, but some invoices couldn't be attached — attach them from the transaction:") + "\n" + failed.join("\n"));
      return true;
    } finally { setImporting(false); }
  }

  /**
   * The default category for rows nobody categorized: "Unknown" (usable for income and expense).
   * An older "To categorize" category is reused instead of making a second one.
   */
  const defaultCatName = t("Unknown");
  const isDefaultCatName = (name: string) => [defaultCatName, ...DEFAULT_CATEGORY_NAMES].some((n) => n.toLowerCase() === name.trim().toLowerCase());
  const defaultCatPending = useRef<Promise<Category | null> | null>(null);
  const defaultCatRef = useRef<Category | null>(null); // the one already found/created (state may lag a render)
  function ensureDefaultCategory(): Promise<Category | null> {
    if (defaultCatPending.current) return defaultCatPending.current;
    const known = defaultCatRef.current;
    if (known) return Promise.resolve(known);
    const run = (async () => {
      let cat = categories.find((c) => isDefaultCatName(c.name));
      if (!cat) {
        const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: defaultCatName, direction: "BOTH" }) });
        if (!res.ok) return null;
        const created: Category = await res.json();
        setCategories((prev) => [...prev, created]);
        return created;
      }
      if (cat.direction !== "BOTH") {
        await fetch("/api/category", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: cat.id, name: cat.name, direction: "BOTH" }) });
        cat = { ...cat, direction: "BOTH" };
        const fixed = cat;
        setCategories((prev) => prev.map((c) => (c.id === fixed.id ? fixed : c)));
      }
      return cat;
    })();
    defaultCatPending.current = run;
    void run.then((c) => { defaultCatRef.current = c; });
    void run.finally(() => { defaultCatPending.current = null; });
    return run;
  }

  // Deleted in "Manage categories" → find or create it again next time
  useEffect(() => {
    const k = defaultCatRef.current;
    if (k && !categories.some((c) => c.id === k.id)) defaultCatRef.current = null;
  }, [categories]);


  // The user has no categories of their own yet → warn, and every row gets "Unknown"
  const userCategories = categories.filter((c) => !isTransferCategoryName(c.name) && !isDefaultCatName(c.name));
  const noCategories = catsLoaded && userCategories.length === 0;
  useEffect(() => {
    if (!noCategories || step !== 3 || checkingDups) return;
    if (!reviewRows.some((r) => !r.imported && !hasCategory(r))) return;
    void ensureDefaultCategory().then((cat) => {
      if (!cat) return;
      setReviewRows((cur) => cur.map((r) => (!r.imported && !hasCategory(r) ? { ...r, categoryId: cat.id, rule: undefined } : r)));
    });
  }, [noCategories, step, checkingDups, reviewRows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── fast import ───────────────────────────────────────────────────────────

  /** One row in the shape the import API takes. */
  function importRow(r: ReviewRow, map: Record<string, string>, wallet: string) {
    return {
      date:        new Date(r.date).toISOString(),
      amount:      parseFloat(r.amount),
      description: r.description,
      categoryId:  r.categoryId || undefined,
      ...(r.categoryId && r.rule ? { rule: r.rule } : {}),
      direction:   r.direction,
      walletId:    walletOf(r, map, wallet) || undefined,
      ...(r.pairId ? { pairId: r.pairId } : {}),
      ...(isLinked(r) ? { linkId: r.link!.id } : {}),
      ...(isManualTransfer(r) ? { transferWalletId: r.transferTo } : {}),
      ...(r.duplicate && r.replace && !r.pairId ? { replaceId: r.duplicate.id } : {}),
    };
  }

  /** Reads a statement file into rows with the automatic settings (PDF parser, or guessed CSV columns). */
  async function readStatement(file: File, wallet: string): Promise<{ rows: ReviewRow[]; map: Record<string, string> }> {
    if (isPdfName(file)) {
      if (file.size > 3 * 1024 * 1024) throw new Error(t("PDF is too large (max 3 MB). Try splitting it into smaller files."));
      const rows = await parsePdf(file);
      return { rows, map: suggestAccountMap(rows, wallet) };
    }
    const { data, fields } = await new Promise<{ data: Record<string, string>[]; fields: string[] }>((resolve, reject) =>
      Papa.parse(file, { header: true, skipEmptyLines: true, complete: (res: { data: unknown[]; meta: { fields?: string[] } }) => resolve({ data: res.data as Record<string, string>[], fields: res.meta.fields ?? [] }), error: reject }));
    const cols = guessCsvColumns(fields);
    if (!cols.date || !cols.amount) throw new Error(t("Couldn't find the date and amount columns — open it to set them."));
    const signed = data.some((r) => csvIsNegative(r[cols.amount] ?? ""));
    return { rows: data.map((r) => csvToRow(r, cols, signed, direction)), map: {} };
  }

  /**
   * Imports the given statements without going through the steps: rules first, duplicates and
   * own-account moves left out, everything else without a category goes to "Unknown".
   * `first` = rows already read for the first statement (from the Configure step).
   */
  async function runFastImport(items: QueueItem[], first?: { rows: ReviewRow[]; map: Record<string, string> }) {
    if (items.length === 0) return;
    setFast({ running: true, items: items.map((q) => ({ id: q.id, path: q.path, walletId: q.walletId, status: "waiting", imported: 0, duplicates: 0, skipped: 0 })) });
    const upd = (id: string, patch: Partial<FastItem>) => setFast((f) => f && { ...f, items: f.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
    for (const [k, q] of items.entries()) {
      upd(q.id, { status: "reading" });
      try {
        if (!q.walletId) throw new Error(t("Choose an account for this statement."));
        const read = k === 0 && first ? first : await readStatement(q.file, q.walletId);
        if (read.rows.length === 0) throw new Error(t("No transactions found in this file."));
        const rows = await markDuplicates(applyRules(read.rows, rules, true), q.walletId, read.map);
        // Rows the rules didn't categorize go to "Unknown" on the server
        const valid = rows.filter((r) => r.selected && !r.imported && r.amount && parseFloat(r.amount) > 0 && r.date);
        const duplicates = rows.filter((r) => !r.imported && r.duplicate && !r.selected).length;
        const skipped = rows.filter((r) => !r.imported && !r.duplicate).length - valid.length;
        upd(q.id, { status: "importing", duplicates, skipped });
        let n = 0;
        if (valid.length) {
          const res = await fetch("/api/transactions/import", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rows: valid.map((r) => importRow(r, read.map, q.walletId)), walletId: q.walletId, uncategorizedName: t("Unknown") }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(t("Import failed: {0}", { 0: data.error ?? res.status }));
          n = (data.inserted ?? 0) - (data.mirrored ?? 0) + (data.replaced ?? 0);
          setTotalUncategorized((u) => u + (data.uncategorized ?? 0));
        }
        upd(q.id, { status: "done", imported: n });
        setQueue((qq) => qq.map((x) => (x.id === q.id ? { ...x, status: "done", imported: x.imported + n } : x)));
      } catch (e) {
        upd(q.id, { status: "error", error: e instanceof Error ? e.message : String(e) });
        setQueue((qq) => qq.map((x) => (x.id === q.id && x.status === "current" ? { ...x, status: "pending" } : x)));
      }
    }
    setFast((f) => f && { ...f, running: false });
  }

  /** Step 1: every statement still to do. */
  function fastImportPending() {
    void runFastImport(queue.filter((q) => q.status === "pending"));
  }

  /** Configure step: this statement (with the settings on screen) and the ones still to do. */
  function fastImportFromHere() {
    const rows = isPdf
      ? reviewRows.map((r) => (r.imported ? r : { ...r, direction: r.detectedDirection ?? direction }))
      : buildCsvReviewRows();
    const cur: QueueItem = currentItem ?? { id: "file", file: new File([], ""), path: t("Statement"), walletId, status: "current", imported: 0 };
    const items = [{ ...cur, walletId: cur.walletId || walletId }, ...queue.filter((q) => q.status === "pending")];
    void runFastImport(items, { rows: rows.filter((r) => !r.imported), map: accountMap });
  }


  async function handleCreateCategory() {
    if (!newCatName.trim()) return;
    setSavingCat(true);
    try {
      const res  = await fetch("/api/category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newCatName.trim(), direction: newCatDir }),
      });
      if (!res.ok) { void noticeDialog(t("Failed to create category — name may already exist.")); return; }
      const cat: Category = await res.json();
      setCategories((prev) => [...prev, cat]);
      setCategoryId(cat.id);
      setNewCatName("");
      setShowNewCat(false);
    } finally { setSavingCat(false); }
  }

  const selectCls = "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";

  async function handleCreateWallet() {
    if (!newWalletName.trim() || newWalletFor === null) return;
    setSavingWallet(true);
    try {
      const res = await fetch("/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWalletName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { void noticeDialog(data.error ?? t("Failed to create account")); return; }
      setWallets((prev) => [...prev, data]);
      if (newWalletFor.startsWith("file:")) setItemWallet(newWalletFor.slice(5), data.id);
      else if (newWalletFor) await changeSectionWallet(newWalletFor, data.id);
      else await changeWallet(data.id);
      setNewWalletName("");
      setNewWalletFor(null);
    } finally { setSavingWallet(false); }
  }

  /** In the review step, duplicates depend on the account, so switching re-checks them. */
  async function recheck(target: string, map: Record<string, string>) {
    if (step !== 3) return;
    setCheckingDups(true);
    try { setReviewRows(await markDuplicates(reviewRows, target, map)); }
    finally { setCheckingDups(false); }
  }

  async function changeWallet(id: string) {
    setWalletId(id);
    setQueue((q) => q.map((x) => x.status === "current" ? { ...x, walletId: id } : x));
    await recheck(id, accountMap);
  }

  async function changeSectionWallet(section: string, id: string) {
    const map = { ...accountMap, [section]: id };
    setAccountMap(map);
    await recheck(walletId, map);
  }

  const sections = Object.keys(accountMap);
  const hasPairs = reviewRows.some((r) => r.pairId && !r.imported);
  const sameAccountForAll = sections.length > 1 && new Set(sections.map((sec) => accountMap[sec])).size === 1;

  function walletSelect(value: string, onChange: (id: string) => void, target: string) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <select value={value} onChange={(e) => onChange(e.target.value)} disabled={checkingDups} className={`${selectCls} flex-1 min-w-40`}>
          {wallets.length === 0 && <option value="">{t("Loading accounts…")}</option>}
          {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}{w.isDefault ? " " + t("(default)") : ""}</option>)}
        </select>
        {newWalletFor !== target && (
          <button onClick={() => { setNewWalletFor(target); setNewWalletName(""); }}
            className="px-3 py-2 text-xs rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-emerald-400 hover:text-emerald-600 transition-colors">
            {t("+ New account")}
          </button>
        )}
        {newWalletFor === target && (
          <div className="flex items-center gap-2 w-full flex-wrap">
            <input autoFocus type="text" value={newWalletName} onChange={(e) => setNewWalletName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCreateWallet(); if (e.key === "Escape") setNewWalletFor(null); }}
              placeholder={t("Account name (e.g. Revolut USD)")} className={`${selectCls} flex-1 min-w-40`} />
            <button onClick={handleCreateWallet} disabled={!newWalletName.trim() || savingWallet}
              className="px-3 py-2 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 transition-colors">
              {savingWallet ? t("Saving…") : t("Create")}
            </button>
            <button onClick={() => setNewWalletFor(null)} className="text-xs text-slate-500 dark:text-slate-400 hover:underline">{t("Cancel")}</button>
          </div>
        )}
      </div>
    );
  }

  const accountPicker = sections.length > 1 ? (
    <div className="space-y-3">
      <div>
        <p className="block text-xs font-medium text-slate-500 dark:text-slate-400">{t("Accounts")}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t("This statement has {n} accounts. Choose where each one goes; duplicates are checked per account.", { n: sections.length })}</p>
      </div>
      {sections.map((sec) => (
        <div key={sec}>
          <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
            {sec} <span className="text-slate-500 dark:text-slate-400">· {t("{n} rows", { n: reviewRows.filter((r) => r.sourceAccount === sec).length })}</span>
          </label>
          {walletSelect(accountMap[sec], (id) => changeSectionWallet(sec, id), sec)}
        </div>
      ))}
      {hasPairs && (
        <p className={`text-xs ${sameAccountForAll ? "text-amber-600 dark:text-amber-400" : "text-slate-500"}`}>
          {sameAccountForAll
            ? t("Currency exchanges become transfers between these accounts — with both going to the same account they cancel out. Pick a different account for each to track each balance.")
            : t("Currency exchanges between them are imported as transfers (they don't count as income or expense).")}
        </p>
      )}
    </div>
  ) : (
    <div>
      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Account")}</label>
      {walletSelect(walletId, changeWallet, "")}
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("All imported transactions go to this account. Duplicates are checked against it only.")}</p>
    </div>
  );

  function reset() {
    setStep(1); setMaxStep(1); setAccountMap({}); setReviewKey(""); setIsPdf(false); setPdfMeta(null); setFileError(null);
    setCsvRaw([]); setColumns([]); setReviewRows([]); setSearch(""); setFilterCat("all"); setDateFrom(""); setDateTo("");
    setLastBatch(null); setTotalImported(0); setTotalUncategorized(0); setDone(false); setQueue([]);
    if (fileRef.current) fileRef.current.value = "";
  }

  // ── styles ─────────────────────────────────────────────────────────────────

  const inputCls  = "w-full bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-emerald-400 dark:focus:border-emerald-500 rounded px-1.5 py-0.5 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:bg-white dark:focus:bg-slate-900 transition-colors";

  // "Edit" button of the configure step: says which statement it opens
  const editRowsLabel = currentItem && queue.length > 1
    ? <>{t("Edit statement {i} of {n}", { i: queue.indexOf(currentItem) + 1, n: queue.length })}: <span className="inline-block max-w-48 truncate align-bottom">{currentItem.path}</span> →</>
    : currentItem
      ? <>{t("Edit all rows of")} <span className="inline-block max-w-56 truncate align-bottom">{currentItem.path}</span> →</>
      : <>{t("Edit all rows →")}</>;

  // Step labels
  const stepDefs = [
    { label: "Upload" },
    { label: "Configure & Review" },
    { label: "Edit" },
  ];

  /** Warning when the user has no categories yet: everything is imported as "Unknown". */
  const noCategoriesNotice = noCategories ? (
    <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
      <p className="font-semibold">⚠️ {t("You don't have any categories yet")}</p>
      <p className="mt-0.5">{t("Every transaction will be imported in the “{name}” category. You can create categories and sort them out later in Settings.", { name: defaultCatName })}</p>
    </div>
  ) : null;

  /** Configure step: ways to skip ahead (review, or review and editing). */
  const skipBar = (
    <div className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 ${isMobile ? "" : "sm:p-3"}`}>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t("In a hurry?")}</p>
      <div className={`grid gap-2 ${isMobile ? "grid-cols-1" : "sm:grid-cols-2"}`}>
        {!skipReview && (
          <button onClick={() => { setSkipReview(true); continueToReview(); }} disabled={checkingDups}
            className={`text-left rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 disabled:opacity-50 ${isMobile ? "px-4 py-3.5" : "px-3 py-2.5"}`}>
            <span className={`block font-semibold text-slate-700 dark:text-slate-200 ${isMobile ? "text-base" : "text-sm"}`}>⏭ {t("Skip the review")}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("Go straight to Edit — also for the next statements.")}</span>
          </button>
        )}
        <button onClick={fastImportFromHere} disabled={checkingDups || importing}
          className={`text-left rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 ${isMobile ? "px-4 py-3.5" : "px-3 py-2.5"}`}>
          <span className={`block font-semibold text-emerald-700 dark:text-emerald-300 ${isMobile ? "text-base" : "text-sm"}`}>⏩ {nextItem ? t("Import this and the other {n} statements now", { n: queue.filter((q) => q.status === "pending").length }) : t("Import now, without editing")}</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("No more steps: duplicates are left out and rows without a category go to “{name}”.", { name: defaultCatName })}</span>
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("You can check and categorize everything later in Transactions and Settings, when you have more time.")}</p>
    </div>
  );

  /** End of an import: what was left without a category, and where to sort it out (optional). */
  const categorizeLater = (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-left flex items-center justify-between gap-3 flex-wrap">
      <span className="text-slate-600 dark:text-slate-300">
        {t(totalUncategorized === 1
          ? "{n} transaction is in “{name}”. It already counts in your balances; categorize it whenever you like."
          : "{n} transactions are in “{name}”. They already count in your balances; categorize them whenever you like.",
          { n: totalUncategorized, name: defaultCatName })}
      </span>
      <Link href={categorizeHref} className="shrink-0 font-medium text-emerald-700 dark:text-emerald-400 hover:underline">{t("Categorize now")} →</Link>
    </div>
  );

  // On phones the review step is a full-screen feed (MobileReview) instead of the table
  const mobileReview = isMobile && step === 3 && !done;
  const mainWallet = wallets.find((w) => w.id === walletId);

  // ── Fast import: progress, then a summary (no steps shown) ──
  if (fast) {
    const doneCount = fast.items.filter((x) => x.status === "done" || x.status === "error").length;
    const imported = fast.items.reduce((n, x) => n + x.imported, 0);
    const duplicates = fast.items.reduce((n, x) => n + x.duplicates, 0);
    const skipped = fast.items.reduce((n, x) => n + x.skipped, 0);
    const failed = fast.items.filter((x) => x.status === "error");
    const pct = Math.round((doneCount / fast.items.length) * 100);
    const big = isMobile;
    return (
      <div className="p-4 sm:p-6 md:p-8 max-w-2xl mx-auto space-y-5">
        <div className="text-center pt-6">
          <div className="text-5xl mb-3">{fast.running ? "⏳" : failed.length ? "⚠️" : "✅"}</div>
          <h1 className={`${big ? "text-2xl" : "text-xl"} font-semibold text-slate-800 dark:text-slate-100`}>
            {fast.running ? t("Importing your statements…") : t("Import complete")}
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            {fast.running
              ? t("Statement {i} of {n}", { i: Math.min(doneCount + 1, fast.items.length), n: fast.items.length })
              : t(imported === 1 ? "{n} transaction imported." : "{n} transactions imported.", { n: imported })}
          </p>
        </div>

        <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-emerald-500 mm-progress" style={{ width: `${fast.running ? Math.max(pct, 4) : 100}%` }} />
        </div>

        {/* What was left out, as information */}
        {!fast.running && (duplicates > 0 || skipped > 0) && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-900/50 bg-sky-50 dark:bg-sky-950/20 px-4 py-3 text-sm text-sky-800 dark:text-sky-300 space-y-1">
            {duplicates > 0 && <p>ℹ️ {t(duplicates === 1 ? "{n} transaction already existed (duplicate) and was not imported again." : "{n} transactions already existed (duplicates) and were not imported again.", { n: duplicates })}</p>}
            {skipped > 0 && <p>ℹ️ {t("{n} rows were left out (moves between your own accounts, or without a date or amount).", { n: skipped })}</p>}
          </div>
        )}
        {!fast.running && totalUncategorized > 0 && categorizeLater}

        <ul className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {fast.items.map((x) => {
            const w = wallets.find((v) => v.id === x.walletId);
            const q = queue.find((v) => v.id === x.id);
            return (
              <li key={x.id} className={`flex items-center gap-3 px-4 ${big ? "py-3.5" : "py-3"}`}>
                <span className="w-6 text-center shrink-0">
                  {x.status === "done" ? "✓" : x.status === "error" ? "⚠️" : x.status === "waiting" ? <span className="text-slate-300">•</span>
                    : <span className="inline-block w-4 h-4 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin align-middle" />}
                </span>
                <div className="flex-1 min-w-0">
                  <p className={`${big ? "text-base" : "text-sm"} text-slate-700 dark:text-slate-200 truncate`}>{x.path}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {w ? `${w.icon} ${w.name} · ` : ""}
                    {x.status === "waiting" ? t("Waiting")
                      : x.status === "reading" ? t("Reading and checking duplicates…")
                      : x.status === "importing" ? t("Importing…")
                      : x.status === "error" ? <span className="text-red-700 dark:text-red-400">{x.error}</span>
                      : [t("{n} imported", { n: x.imported }), x.duplicates ? t("{n} duplicates", { n: x.duplicates }) : null, x.skipped ? t("{n} left out", { n: x.skipped }) : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {!fast.running && x.status === "error" && q && (
                  <button onClick={() => { setFast(null); void startItem(q); }}
                    className="shrink-0 px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
                    {t("Open")} →
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {!fast.running && (
          <div className={`flex gap-3 ${big ? "flex-col" : "flex-wrap justify-center"}`}>
            <Link href={backHref} className={`inline-flex items-center justify-center bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl ${big ? "py-4 text-lg" : "px-5 py-2.5 text-sm"}`}>
              {t("View Transactions")}
            </Link>
            <button onClick={() => { setFast(null); reset(); }}
              className={`rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 ${big ? "py-3.5 text-base" : "px-5 py-2.5 text-sm"}`}>
              {t("Import More Files")}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto">
      {/* Header */}
      {!mobileReview && (
      <div className="flex items-center gap-3 mb-6">
        <Link href={backHref} aria-label={t("Back")} className="w-11 h-11 -ml-3 shrink-0 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </Link>
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Import")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("Upload a bank statement (CSV or PDF) to bulk-import transactions")}</p>
        </div>
      </div>
      )}

      {/* Step indicator */}
      {!done && !mobileReview && (
        <div className="flex items-center gap-2 mb-8">
          {stepDefs.map(({ label }, i) => {
            const n       = i + 1;
            const stepDone = maxStep > n && step !== n;
            const act      = step === n;
            const canGo    = !act && n <= maxStep && !checkingDups;
            return (
              <div key={n} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => goToStep(n as 1 | 2 | 3)}
                  disabled={!canGo}
                  title={canGo ? t("Go to {0}", { 0: label }) : undefined}
                  className={`flex items-center gap-2 rounded-lg -mx-1 px-1 py-0.5 transition-colors ${canGo ? "cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800" : "cursor-default"}`}
                >
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold transition-colors ${stepDone ? "bg-emerald-700 text-white" : act ? "bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900" : "bg-slate-200 dark:bg-slate-700 text-slate-500"}`}>
                    {stepDone ? "✓" : n}
                  </span>
                  <span className={`text-sm ${act ? "font-semibold text-slate-800 dark:text-slate-100" : canGo ? "text-slate-600 dark:text-slate-300" : "text-slate-500"}`}>{t(label)}</span>
                </button>
                {i < 2 && <div className="w-8 h-px bg-slate-200 dark:bg-slate-700" />}
              </div>
            );
          })}
        </div>
      )}

      {/* Current statement (multi-file import) */}
      {step > 1 && currentItem && queue.length > 1 && !mobileReview && (
        <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 mb-4 text-sm">
          <span className="text-slate-600 dark:text-slate-300 min-w-0 truncate">
            {t("Statement {i} of {n}:", { i: queue.indexOf(currentItem) + 1, n: queue.length })}{" "}<span className="font-medium">{currentItem.path}</span>
          </span>
          <span className="flex items-center gap-3 text-xs">
            {prevItem && (
              <button onClick={() => startItem(prevItem)} disabled={checkingDups || importing} className="text-slate-500 dark:text-slate-400 hover:underline disabled:opacity-50">
                {t("← Previous statement")}
              </button>
            )}
            <button onClick={() => setStep(1)} className="text-slate-500 dark:text-slate-400 hover:underline">{t("All statements")}</button>
            {forwardItem && (
              <button onClick={() => startItem(forwardItem)} disabled={checkingDups || importing} className="text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50">
                {currentItem.imported > 0 ? t("Next statement →") : t("Skip to next statement →")}
              </button>
            )}
          </span>
        </div>
      )}

      {/* ── Step 1: Upload ── */}
      {step === 1 && (
        <div className="space-y-4">
          {noCategoriesNotice}
          <div
            className={`border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl ${queue.length ? "p-6 sm:p-8" : "p-8 sm:p-16"} text-center cursor-pointer hover:border-emerald-400 transition-colors`}
            onClick={() => !pdfLoading && !scanning && fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
          >
            {scanning ? (
              <p className="text-slate-600 dark:text-slate-400 font-medium">{t("Checking files…")}</p>
            ) : pdfLoading ? (
              <>
                <div className="flex justify-center mb-4">
                  <svg className="animate-spin w-10 h-10 text-emerald-700 dark:text-emerald-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                  </svg>
                </div>
                <p className="text-slate-600 dark:text-slate-400 font-medium">{t("Parsing PDF…")}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Extracting transactions from your bank statement")}</p>
              </>
            ) : (
              <>
                <div className="mb-4 flex justify-center text-slate-400 dark:text-slate-500"><Icon name="upload" size={36} /></div>
                <p className="text-slate-700 dark:text-slate-300 font-medium mb-1"><span className="sm:hidden">{t("Choose statement files")}</span><span className="hidden sm:inline">{t("Drop statements here or choose files")}</span></p>
                <p className="hidden sm:block text-xs text-slate-600 dark:text-slate-400">{t("You can add several files or whole folders (subfolders included) and choose the account for each one")}</p>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); folderRef.current?.click(); }}
                  className="hidden sm:inline-flex items-center mt-3 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 transition-colors"
                >
                  <Icon name="folder" className="mr-1.5 -mt-0.5" />{t("Choose a folder")}
                </button>
                <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-400">{t("CSV or PDF bank statements")}</p>
              </>
            )}
            <input ref={fileRef} type="file" accept=".csv,.pdf" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
            {/* webkitdirectory isn't in React's typings, so it is set through the ref */}
            <input
              ref={(el) => { folderRef.current = el; if (el) { el.setAttribute("webkitdirectory", ""); el.setAttribute("directory", ""); } }}
              type="file" multiple className="hidden"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>
          {queue.length > 0 && !pdfLoading && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {t(queue.length === 1 ? "{n} statement" : "{n} statements", { n: queue.length })}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("Choose which account each statement belongs to. They are reviewed and imported one at a time.")}</p>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {queue.map((q, idx) => (
                  <li key={q.id} className="py-3 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                    <div className="sm:w-56 shrink-0 min-w-0 flex items-start gap-2">
                      <span className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {q.status === "done" ? "✓" : idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm text-slate-700 dark:text-slate-200 truncate" title={q.path}>{q.path}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {q.status === "done" ? t("{n} imported", { n: q.imported }) : q.status === "current" ? t("In progress") : `${(q.file.size / 1024).toFixed(0)} KB`}
                        </p>
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      {q.status === "pending"
                        ? walletSelect(q.walletId, (id) => setItemWallet(q.id, id), `file:${q.id}`)
                        : <p className="text-sm text-slate-500 dark:text-slate-400 py-2">
                            {(() => { const w = wallets.find((x) => x.id === q.walletId); return w ? `${w.icon} ${w.name}` : "—"; })()}
                          </p>}
                    </div>
                    {q.status === "done" && (
                      <button onClick={() => startItem(q)} disabled={checkingDups || importing}
                        title={t("Open this statement again — rows already imported show up as duplicates")}
                        className="self-end sm:self-center px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50">
                        ↺ {t("Review again")}
                      </button>
                    )}
                    {q.status === "pending" && q.walletId && (
                      <button onClick={() => startItem(q)} disabled={checkingDups || importing}
                        className="self-end sm:self-center px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50">
                        {t("Open")} →
                      </button>
                    )}
                    {q.status === "pending" && (
                      <button onClick={() => removeItem(q.id)} title={t("Remove statement")}
                        className="self-end sm:self-center p-1 text-slate-500 dark:text-slate-400 hover:text-red-500 transition-colors">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className={isMobile ? "flex flex-col gap-3" : "flex justify-end gap-2 flex-wrap"}>
                {currentItem && maxStep > 1 && (
                  <button onClick={() => goToStep(maxStep)}
                    className="order-4 sm:order-none px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                    {t("Continue")}{" "}{currentItem.path} →
                  </button>
                )}
                {nextItem && (
                  <button onClick={fastImportPending} disabled={queue.some((q) => q.status === "pending" && !q.walletId)}
                    className={isMobile
                      ? "order-2 w-full px-4 py-4 rounded-2xl border-2 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-left active:bg-emerald-100 dark:active:bg-emerald-950/60 disabled:opacity-50"
                      : "px-4 py-2 text-sm rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors disabled:opacity-50"}>
                    <span className={isMobile ? "block text-lg font-semibold text-emerald-700 dark:text-emerald-300" : ""}>⏩ {t("Import everything without reviewing")}</span>
                    {isMobile && <span className="block text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("No more steps: duplicates are left out and rows without a category go to “{name}”.", { name: defaultCatName })}</span>}
                  </button>
                )}
                {nextItem && !skipReview && (
                  <button onClick={() => { setSkipReview(true); void startItem(nextItem); }} disabled={!nextItem.walletId}
                    className="order-3 sm:order-none px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50">
                    ⏭ {t("Skip review, go to edit")}
                  </button>
                )}
                {nextItem && (
                  <button onClick={() => startItem(nextItem)} disabled={!nextItem.walletId}
                    className="order-1 sm:order-none px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">
                    {currentItem ? t("View next statement →") : t("Start import{0} →", { 0: queue.length > 1 ? ` (${queue.filter((q) => q.status === "pending").length} statements)` : "" })}
                  </button>
                )}
              </div>
              {nextItem && (
                <p className={`text-xs text-slate-500 dark:text-slate-400 ${isMobile ? "text-center" : "text-right"}`}>
                  {skipReview
                    ? <>{t("Review is skipped — each statement opens straight in Edit.")}{" "}<button onClick={() => setSkipReview(false)} className="text-emerald-700 dark:text-emerald-400 hover:underline">{t("Show it again")}</button></>
                    : t("Skipping the review is fine: you can check everything later in Transactions and Settings, when you have more time.")}
                </p>
              )}
            </div>
          )}
          {addNotice && !fileError && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
              {addNotice}
            </div>
          )}
          {fileError && (
            <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900/40 px-4 py-3 text-sm text-red-700 dark:text-red-400">
              {fileError}
            </div>
          )}
        </div>
      )}

      {/* ── Step 2a: PDF Configure ── */}
      {step === 2 && isPdf && (
        <div className="space-y-5">
          {/* Detection summary */}
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 px-4 py-3">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-700 dark:text-emerald-400 shrink-0">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
            </svg>
            <div>
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {t(pdfMeta?.pages === 1 ? "{n} transactions detected across {pages} page" : "{n} transactions detected across {pages} pages", { n: pdfMeta?.detected ?? 0, pages: pdfMeta?.pages ?? 0 })}
              </p>
              <p className="text-xs text-emerald-600/70 dark:text-emerald-500/70">
                {t("Review each row in the next step — you can edit or remove anything that looks wrong")}
              </p>
            </div>
          </div>

          {/* Config */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("Configure Import")}</p>
            {accountPicker}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pdfDetected === reviewRows.length
                ? <>{t("Income/expense read from the statement for all {n} rows (“-” = expense, no sign = income). You only need to pick categories in the next step.", { n: reviewRows.length })}</>
                : pdfDetected > 0
                  ? <>{t("Income/expense read from the statement for {n} of {total} rows. Choose below what the other {rest} are.", { n: pdfDetected, total: reviewRows.length, rest: reviewRows.length - pdfDetected })}</>
                  : <>{t("This statement doesn't say which rows are income or expense — choose it below; you can flip single rows in the review.")}</>}
            </p>
            {pdfDetected < reviewRows.length && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Rows without a detected direction are")}</label>
                <select value={direction} onChange={(e) => setDirection(e.target.value as "INCOME" | "EXPENSE")} className={selectCls}>
                  <option value="EXPENSE">{t("Expense — outgoing (debit)")}</option>
                  <option value="INCOME">{t("Income — incoming (credit)")}</option>
                </select>
              </div>
            )}
          </div>

          {/* Preview first 3 rows */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              {showAllPreview ? t("All {n} rows", { n: reviewRows.length }) : t("Preview — first {n} rows", { n: Math.min(3, reviewRows.length) })}
            </p>
            <div className={showAllPreview ? "max-h-[60dvh] overflow-y-auto" : ""}>
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-800/50">
                <tr>{["Date","Amount","Description"].map((h) => <th key={h} className="px-4 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400">{h}</th>)}</tr>
              </thead>
              <tbody>
                {(showAllPreview ? reviewRows : reviewRows.slice(0, 3)).map((r, i) => (
                  <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{r.date ? new Date(r.date).toLocaleDateString(intlLocale()) : <span className="text-red-400">—</span>}</td>
                    <td className={`px-4 py-2.5 text-xs font-medium tabular-nums ${amountTone(r.detectedDirection)}`}>{signFor(r.detectedDirection)}{formatMoney(parseFloat(r.amount || "0") || 0, { sign: "never" })}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 truncate max-w-xs">{r.description || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {reviewRows.length > 3 && (
              <button onClick={() => setShowAllPreview((v) => !v)} className="w-full px-4 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                {showAllPreview ? t("See less") : t("See all {n} transactions", { n: reviewRows.length })}
              </button>
            )}
          </div>

          <div className="flex justify-between gap-2">
            <button onClick={reset} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              {t("Upload Different File")}
            </button>
            <button onClick={continueToReview} disabled={checkingDups} className="px-5 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-60">
              {checkingDups ? t("Checking for duplicates…") : editRowsLabel}
            </button>
          </div>
          {skipBar}
        </div>
      )}

      {/* ── Step 2b: CSV Column Mapping ── */}
      {step === 2 && !isPdf && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("Map Columns —")}{" "}{csvRaw.length}{" "}{t("rows detected")}</p>
            {accountPicker}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {([
                { label: "Date Column",        value: dateCol,   set: setDateCol },
                { label: "Amount Column",      value: amountCol, set: setAmountCol },
                { label: "Description Column", value: descCol,   set: setDescCol },
              ] as const).map(({ label, value, set }) => (
                <div key={label}>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t(label)}</label>
                  <select value={value} onChange={(e) => set(e.target.value)} className={selectCls}>
                    {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
              {csvSigned
                ? <>{t("Income/expense read from the amount sign (“-” = expense, no sign = income). You only need to pick categories in the next step.")}</>
                : <>{t("No signed amounts in this column, so the file doesn't say which rows are income or expense — choose it below; you can flip single rows in the review.")}</>}
            </p>
            {!csvSigned && (
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("All rows are")}</label>
                <select value={direction} onChange={(e) => setDirection(e.target.value as "INCOME" | "EXPENSE")} className={selectCls}>
                  <option value="EXPENSE">{t("Expense (outgoing)")}</option>
                  <option value="INCOME">{t("Income (incoming)")}</option>
                </select>
              </div>
            )}
          </div>

          {/* Preview */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 px-4 py-3 border-b border-slate-100 dark:border-slate-800">{showAllPreview ? t("All {n} rows", { n: csvRaw.length }) : t("Preview (first 5 rows)")}</p>
            <div className={showAllPreview ? "max-h-[60dvh] overflow-y-auto" : ""}>
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-800/50">
                <tr>{["Date","Amount","Description"].map((h) => <th key={h} className="px-4 py-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400">{h}</th>)}</tr>
              </thead>
              <tbody>
                {csvPreview.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">{r.date ? new Date(r.date).toLocaleDateString(intlLocale()) : <span className="text-red-400">{t("invalid")}</span>}</td>
                    <td className={`px-4 py-2.5 text-xs font-medium tabular-nums ${amountTone(r.detectedDirection)}`}>{signFor(r.detectedDirection)}{formatMoney(parseFloat(r.amount || "0") || 0, { sign: "never" })}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 truncate max-w-xs">{r.description || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {csvRaw.length > 5 && (
              <button onClick={() => setShowAllPreview((v) => !v)} className="w-full px-4 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                {showAllPreview ? t("See less") : t("See all {n} transactions", { n: csvRaw.length })}
              </button>
            )}
          </div>

          <div className="flex justify-between gap-2">
            <button onClick={() => setStep(1)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">{t("Back")}</button>
            <button
              onClick={continueToReview}
              disabled={checkingDups}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-60"
            >
              {checkingDups ? t("Checking for duplicates…") : editRowsLabel}
            </button>
          </div>
          {skipBar}
        </div>
      )}

      {/* ── Step 3: Review & Edit ── */}
      {mobileReview && (
        <MobileReview
          rows={reviewRows}
          setRows={setReviewRows}
          categories={categories}
          onCategoryCreated={(c) => setCategories((prev) => [...prev, c])}
          onCategoriesChanged={setCategories}
          wallets={wallets}
          walletOf={(r) => walletOf(r)}
          transferCatIds={transferCatIds}
          updateRow={updateRow}
          toggleDirection={toggleRowDirection}
          saveRule={saveRule}
          saveTransferRule={saveTransferRule}
          onDuplicateAction={setDuplicateAction}
          importing={importing}
          onImport={() => void handleImport()}
          defaultCategoryName={defaultCatName}
          notice={noCategoriesNotice}
          lastBatch={lastBatch}
          totalImported={totalImported}
          onDismissBatch={() => setLastBatch(null)}
          onFinish={() => setDone(true)}
          finishLabel={nextItem ? t("Done with this statement") : t("Finish")}
          onBack={() => setStep(2)}
          settings={accountPicker}
          accountLabel={sections.length > 1 ? t("{n} accounts", { n: sections.length }) : mainWallet ? `${mainWallet.icon} ${mainWallet.name}` : t("Account")}
          statement={currentItem && queue.length > 1 ? {
            label: `${t("Statement {i} of {n}:", { i: queue.indexOf(currentItem) + 1, n: queue.length })} ${currentItem.path}`,
            nextLabel: forwardItem ? (currentItem.imported > 0 ? t("Next statement →") : t("Skip to next statement →")) : undefined,
            onNext: forwardItem ? () => void startItem(forwardItem) : undefined,
          } : undefined}
        />
      )}

      {step === 3 && !done && !mobileReview && (
        <div className="space-y-4">
          {noCategoriesNotice}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            {accountPicker}
          </div>
          {/* Auto-category rules */}
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-center gap-3 px-4 py-3 flex-wrap">
              <span className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/50 flex items-center justify-center text-lg shrink-0">⚡</span>
              <div className="flex-1 min-w-48">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t("Automatic rules")}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {rules.length === 0
                    ? t("Teach the app once: \"description contains X → category Y\". Next imports are categorized by themselves.")
                    : t("{rules} rules · categorized {rows} rows of this statement", { rules: rules.length, rows: reviewRows.filter((r) => !r.imported && !!r.rule).length })}
                </p>
              </div>
              <button onClick={() => setRuleDialog({ pattern: search.trim() })}
                className="px-3 py-2 text-sm font-semibold rounded-lg bg-amber-500 hover:bg-amber-600 text-amber-950">+ {t("New rule")}</button>
              {rules.length > 0 && (
                <button onClick={() => setShowRules((v) => !v)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
                  {showRules ? t("Hide rules") : t("See rules ({n})", { n: rules.length })}
                </button>
              )}
            </div>
            {ruleNotice && (
              <div className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300">
                <span className="flex-1">✓ {ruleNotice}</span>
                {ruleUndo && (
                  <button onClick={async () => { const prev = ruleUndo; setRuleUndo(null); setRuleNotice(await undoRuleApply(prev) ? t("Changes to saved transactions undone — the rule is kept.") : t("Couldn't undo.")); }}
                    className="px-2 py-1 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-800">{t("Undo")}</button>
                )}
                <button onClick={() => { setRuleNotice(null); setRuleUndo(null); }} aria-label={t("Close")} className="px-1 text-emerald-700 dark:text-emerald-400"><Icon name="close" size={16} /></button>
              </div>
            )}
            {showRules && (
              <div className="px-3 pb-3 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={newRulePattern}
                    onChange={(e) => setNewRulePattern(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") addPanelRule(); }}
                    placeholder={t("Description contains… (several: continente, pingo doce, lidl)")}
                    className="flex-1 min-w-40 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <select value={newRuleCat} onChange={(e) => setNewRuleCat(e.target.value)}
                    className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 min-w-36">
                    <option value="">{t("Category…")}</option>
                    {(["EXPENSE", "INCOME", "BOTH"] as const).map((d) => (
                      <optgroup key={d} label={d === "EXPENSE" ? t("Expense") : d === "INCOME" ? t("Income") : t("Income & expense")}>
                        {categories.filter((c) => c.direction === d && !transferCatIds.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </optgroup>
                    ))}
                    {wallets.length > 0 && (
                      <optgroup label={t("⇄ Transfer with account")}>
                        {wallets.map((w) => <option key={w.id} value={TRANSFER_OPT + w.id}>⇄ {w.icon} {w.name}</option>)}
                      </optgroup>
                    )}
                  </select>
                  <button
                    onClick={addPanelRule}
                    disabled={!newRulePattern.trim() || !newRuleCat || savingRule}
                    className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 transition-colors"
                  >
                    {t("Add rule")}
                  </button>
                  <button
                    onClick={() => setReviewRows((rows) => applyRules(rows))}
                    disabled={rules.length === 0}
                    className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-40"
                  >
                    {t("Re-apply rules")}
                  </button>
                </div>
                {rules.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t("No rules yet. Tip: search for a description, pick a category and click “Always”, or use the pin icon on a row. Pick an account (⇄) to always import matching rows as a transfer with it.")}</p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {ruleGroups.map((g) => (
                      <div key={g.key} className="flex items-start gap-2 text-xs">
                        <span className={`shrink-0 w-32 truncate pt-0.5 font-medium ${
                          g.transferWalletId ? "text-indigo-600 dark:text-indigo-400"
                          : g.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-700 dark:text-slate-200"
                        }`} title={g.label}>
                          {g.label}
                        </span>
                        <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                          {g.rules.map((r) => (
                            <span key={r.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              <span className="font-mono">{r.pattern}</span>
                              <button onClick={() => deleteRule(r.id)} title={t("Delete rule")} className="text-slate-500 dark:text-slate-400 hover:text-red-500 px-0.5">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                              </button>
                            </span>
                          ))}
                          {addRuleTo === g.key ? (
                            <input
                              autoFocus
                              value={addRuleText}
                              onChange={(e) => setAddRuleText(e.target.value)}
                              onBlur={() => { if (!addRuleText.trim()) setAddRuleTo(null); }}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") { setAddRuleTo(null); setAddRuleText(""); }
                                if (e.key === "Enter" && addRuleText.trim()) {
                                  saveRules(splitPatterns(addRuleText), g.transferWalletId
                                    ? { transferWalletId: g.transferWalletId, direction: g.direction }
                                    : { categoryId: g.categoryId });
                                  setAddRuleText(""); setAddRuleTo(null);
                                }
                              }}
                              placeholder={t("lidl, pingo doce… ↵")}
                              className="w-44 px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          ) : (
                            <button onClick={() => { setAddRuleTo(g.key); setAddRuleText(""); }}
                              title={t("Add more descriptions to {0} (separate with commas)", { 0: g.label })}
                              className="px-2 py-0.5 rounded-full border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-emerald-400 hover:text-emerald-600">
                              +
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Success banner after each batch */}
          {lastBatch !== null && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                <span>{t(lastBatch === 1 ? "{n} transaction imported · {total} total so far" : "{n} transactions imported · {total} total so far", { n: lastBatch, total: totalImported })}</span>
              </div>
              <button onClick={() => setLastBatch(null)} className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-700">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          )}

          {/* Transfers matched with transactions already imported in another account */}
          {linkedRows.length > 0 && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50 dark:bg-indigo-950/20 px-4 py-3 text-sm text-indigo-800 dark:text-indigo-300 flex items-start justify-between gap-3 flex-wrap">
              <div>
                <p>{t(linkedRows.length === 1 ? "⇄ {n} row matches a transaction already imported in another account (same amount, ±3 days)." : "⇄ {n} rows match transactions already imported in another account (same amount, ±3 days).", { n: linkedRows.length })}</p>
                <p className="text-xs text-indigo-700/80 dark:text-indigo-400/80 mt-0.5">{t("They'll be imported as transfers and the existing ones converted too, so they no longer count as income/expense. Click ✕ on a row if it isn't a transfer.")}</p>
              </div>
              <button onClick={() => setReviewRows((rows) => rows.map((r) => isLinked(r) && !r.imported ? { ...r, linkOn: false } : r))}
                className="text-xs text-indigo-700 dark:text-indigo-400 hover:underline">{t("Unlink all")}</button>
            </div>
          )}

          {/* Duplicates banner */}
          {pendingDups.length > 0 && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 space-y-2.5">
              <div className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                <div>
                  <p>
                    {t(pendingDups.length === 1 ? "{n} transaction in this file already exists in {where} (same date and amount)." : "{n} transactions in this file already exist in {where} (same date and amount).", { n: pendingDups.length, where: sections.length > 1 ? t("the chosen accounts") : wallets.find((w) => w.id === walletId)?.name ?? t("this account") })}
                  </p>
                  <p className="text-xs text-amber-700/80 dark:text-amber-400/80 mt-0.5">
                    {replacingDups.length > 0
                      ? t(replacingDups.length === 1 ? "{n} will replace the existing one (keeps wallet, updates date, amount, description and category)." : "{n} will replace the existing ones (keeps wallet, updates date, amount, description and category).", { n: replacingDups.length })
                      : t("They're unselected and won't be imported. Do you want to replace the existing ones?")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={() => setDuplicateAction("replace")} className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-500 hover:bg-amber-600 text-amber-950 transition-colors">
                  {t("Replace existing")}
                </button>
                <button onClick={() => setDuplicateAction("skip")} className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/40 transition-colors">
                  {t("Skip them")}
                </button>
                <button onClick={() => setDuplicateAction("remove")} className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/40 transition-colors">
                  {t("Remove from list")}
                </button>
                <button onClick={() => setFilterCat(filterCat === "dup" ? "all" : "dup")} className="text-xs text-amber-700 dark:text-amber-400 hover:underline">
                  {filterCat === "dup" ? t("Show all rows") : t("Show only these")}
                </button>
              </div>
            </div>
          )}

          {/* Top bar: stats + bulk controls */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {t("{n} of {total} remaining selected", { n: selectedRows.length, total: remainingRows.length })}
                  {(searchLower || dateFrom || dateTo || filterCat !== "all") && <span className="text-slate-500 dark:text-slate-400 font-normal"> · {t("{n} shown", { n: visibleRows.length })}</span>}
                  {reviewRows.some((r) => r.imported) && (
                    <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                      ({reviewRows.filter((r) => r.imported).length}{" "}{t("already imported)")}
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("Select rows, pick a category above, then click Apply")}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => toggleAll(true)} className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline">{t("Select all")}</button>
                <span className="text-slate-300 text-xs">·</span>
                <button onClick={() => toggleAll(false)} className="text-xs text-slate-500 dark:text-slate-400 hover:underline">{t("None")}</button>
                {selectedRows.length > 0 && (
                  <>
                    <span className="text-slate-300 text-xs">·</span>
                    <button onClick={removeSelected} className="text-xs text-red-700 dark:text-red-400 hover:underline">
                      {t("Remove {n} selected", { n: selectedRows.length })}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Category apply bar */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">{t("Apply to selected:")}</span>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}
                  className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 min-w-36">
                  <option value="">{t("Category…")}</option>
                  {(["EXPENSE", "INCOME", "BOTH"] as const).map((d) => (
                    <optgroup key={d} label={d === "EXPENSE" ? t("Expense") : d === "INCOME" ? t("Income") : t("Income & expense")}>
                      {categories.filter((c) => c.direction === d && !transferCatIds.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </optgroup>
                  ))}
                </select>
                {/* Add new category */}
                <button
                  onClick={() => { setShowNewCat((v) => !v); setNewCatDir(bulkDir === "INCOME" ? "INCOME" : "EXPENSE"); }}
                  className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-emerald-400 hover:text-emerald-600 transition-colors"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  {t("New")}
                </button>
                <button onClick={() => setShowCatManager(true)}
                  className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-400 hover:text-emerald-600 transition-colors">
                  ✎ {t("Manage categories")}
                </button>
                <button
                  onClick={() => {
                    if (!categoryId || !bulkDir) return;
                    // Only rows of the category's direction — an expense category never turns income into expense
                    setReviewRows((rows) => rows.map((r) =>
                      r.selected && !r.imported && !isTransferRow(r) && bulkCat && categoryFits(bulkCat, r.direction) ? { ...r, categoryId, rule: undefined } : r
                    ));
                  }}
                  disabled={!categoryId || bulkTargets === 0}
                  className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {bulkDir === "INCOME" ? t(bulkTargets === 1 ? "Apply to {n} income row" : "Apply to {n} income rows", { n: bulkTargets }) : bulkDir === "EXPENSE" ? t(bulkTargets === 1 ? "Apply to {n} expense row" : "Apply to {n} expense rows", { n: bulkTargets }) : t(bulkTargets === 1 ? "Apply to {n} row" : "Apply to {n} rows", { n: bulkTargets })}
                </button>
                {bulkDir && bulkDir !== "BOTH" && selectedRows.length > bulkTargets && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">({bulkDir === "INCOME" ? t(selectedRows.length - bulkTargets === 1 ? "{n} expense row skipped" : "{n} expense rows skipped", { n: selectedRows.length - bulkTargets }) : t(selectedRows.length - bulkTargets === 1 ? "{n} income row skipped" : "{n} income rows skipped", { n: selectedRows.length - bulkTargets })})</span>
                )}
                {selectedRows.some((r) => r.categoryId) && (
                  <>
                    <span className="text-slate-300 text-xs">·</span>
                    <button
                      onClick={() => setReviewRows((rows) => rows.map((r) =>
                        r.selected && !r.imported ? { ...r, categoryId: "", rule: undefined } : r
                      ))}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-red-500 hover:underline"
                    >
                      {t("Clear selected")}
                    </button>
                  </>
                )}
                {searchLower && categoryId && (
                  <>
                    <span className="text-slate-300 text-xs">·</span>
                    <button
                      onClick={() => setRuleDialog({ pattern: search.trim(), target: categoryId })}
                      disabled={savingRule}
                      title={t("Every future import whose description contains this text gets this category automatically")}
                      className="px-2 py-1 text-xs rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-40 transition-colors"
                    >
                      {t("Always: “")}{search.trim()}&rdquo; → {categories.find((c) => c.id === categoryId)?.name}
                    </button>
                  </>
                )}
              </div>

              {/* Inline new-category form */}
              {showNewCat && (
                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-200 dark:border-slate-700">
                  <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">{t("New category:")}</span>
                  <input
                    autoFocus
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleCreateCategory(); if (e.key === "Escape") setShowNewCat(false); }}
                    placeholder={t("Name…")}
                    className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 w-36"
                  />
                  <select value={newCatDir} onChange={(e) => setNewCatDir(e.target.value as "INCOME" | "EXPENSE")}
                    className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="EXPENSE">{t("Expense")}</option>
                    <option value="INCOME">{t("Income")}</option>
                  </select>
                  <button
                    onClick={handleCreateCategory}
                    disabled={!newCatName.trim() || savingCat}
                    className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 transition-colors"
                  >
                    {savingCat ? t("Saving…") : t("Create")}
                  </button>
                  <button onClick={() => setShowNewCat(false)} className="text-xs text-slate-500 dark:text-slate-400 hover:underline">{t("Cancel")}</button>
                </div>
              )}
            </div>
          </div>

          {/* Search bar + category filter */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 pointer-events-none" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("Search by description, date (YYYY-MM-DD) or amount…")}
                className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-600">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              )}
            </div>
            <select
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">{t("All categories")}</option>
              <option value="none">{t("No category")}</option>
              {pendingDups.length > 0 && <option value="dup">{t("Already exist (")}{pendingDups.length})</option>}
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Date range filter */}
          <div className="flex items-center gap-2 flex-wrap text-sm text-slate-500 dark:text-slate-400">
            <span>{t("From")}</span>
            <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            <span>{t("to")}</span>
            <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-600 underline">{t("Clear dates")}</button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="m-scroll overflow-x-auto max-h-[58dvh] overflow-y-auto">
              <table className="m-cards w-full min-w-[680px] table-fixed">
                <colgroup>
                  <col className="w-8" />
                  <col className="w-28" />
                  <col className="w-32" />
                  <col />
                  <col className="w-44" />
                  <col className="w-8" />
                </colgroup>
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/90 backdrop-blur-sm">
                  <tr>
                    <th className="px-3 py-2.5 text-left text-xs font-medium text-slate-500 dark:text-slate-400"></th>
                    <th className="px-2 py-2.5 text-left text-xs font-medium text-slate-500 dark:text-slate-400">{t("Date")}</th>
                    <th className="px-2 py-2.5 text-left text-xs font-medium text-slate-500 dark:text-slate-400">{t("Amount (€)")}</th>
                    <th className="px-2 py-2.5 text-left text-xs font-medium text-slate-500 dark:text-slate-400">{t("Description")}</th>
                    <th className="px-2 py-2.5 text-left text-xs font-medium text-slate-500 dark:text-slate-400">{t("Category")}</th>
                    <th className="px-2 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t("No rows match your search.")}</td></tr>
                  )}
                  {visibleRows.map(({ originalIndex: i, ...r }) => (
                    <tr
                      key={i}
                      className={`group border-t border-slate-100 dark:border-slate-800 transition-colors ${
                        r.imported
                          ? "opacity-30 bg-slate-50/50 dark:bg-slate-800/10"
                          : r.duplicate && r.replace
                            ? "bg-amber-50/60 dark:bg-amber-950/10"
                          : r.selected
                            ? "bg-white dark:bg-slate-900"
                            : "bg-slate-50/50 dark:bg-slate-800/20 opacity-50"
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="m-select px-3 py-1.5 align-middle">
                        {r.imported ? (
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-700 dark:text-emerald-400"><polyline points="20 6 9 17 4 12"/></svg>
                        ) : (
                          <input
                            type="checkbox"
                            checked={r.selected}
                            onChange={(e) => updateRow(i, "selected", e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500"
                          />
                        )}
                      </td>

                      {/* Date */}
                      <td data-label={t("Date")} className="px-2 py-1.5 align-middle">
                        <input
                          type="date"
                          value={r.date}
                          onChange={(e) => updateRow(i, "date", e.target.value)}
                          className={inputCls}
                        />
                      </td>

                      {/* Amount */}
                      <td data-label={t("Amount (€)")} className="px-2 py-1.5 align-middle">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => !r.imported && !isTransferRow(r) && toggleRowDirection(i)}
                            disabled={r.imported || isTransferRow(r)}
                            title={t("{0}{1} — click to switch", { 0: r.direction === "EXPENSE" ? "Expense" : "Income", 1: r.detectedDirection ? " (read from the statement)" : "" })}
                            className={`m-dir shrink-0 w-5 h-5 rounded-md text-xs font-semibold leading-none transition-colors ${
                              r.direction === "EXPENSE"
                                ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 hover:bg-red-100"
                                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
                            }`}
                          >
                            {r.direction === "EXPENSE" ? "−" : "+"}
                          </button>
                          <div className="relative flex-1 min-w-0">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400 pointer-events-none">€</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={r.amount}
                              onChange={(e) => updateRow(i, "amount", e.target.value)}
                              className={`${inputCls} pl-5 ${r.direction === "EXPENSE" ? "!text-red-700 dark:!text-red-400" : "!text-emerald-700 dark:text-emerald-400 dark:!text-emerald-400"}`}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Description */}
                      <td data-label={t("Description")} className="m-full px-2 py-1.5 align-middle">
                        <input
                          type="text"
                          value={r.description}
                          onChange={(e) => updateRow(i, "description", e.target.value)}
                          placeholder={t("Description…")}
                          className={inputCls}
                        />
                        {r.duplicate && !r.imported && (
                          <div className="flex items-center gap-1.5 px-1.5 mt-0.5 min-w-0">
                            <span
                              title={t("Existing: {0} · {1}", { 0: r.duplicate.description ?? "(no description)", 1: r.duplicate.categoryName })}
                              className="text-[11px] text-amber-600 dark:text-amber-400 truncate"
                            >
                              {r.duplicate.recurring
                                ? (r.replace ? t("↻ Reconciles recurring") : t("Possible recurring match"))
                                : (r.replace ? t("↻ Replaces") : t("Already exists"))}: {r.duplicate.description || "—"} · {r.duplicate.categoryName}
                              {r.duplicate.recurring && r.duplicate.recurring.dayDiff > 0 && ` · ${t("expected {date}", { date: r.duplicate.recurring.date })}`}
                            </span>
                            {r.duplicate.replaceable && !r.pairId ? (
                              <button
                                onClick={() => setReviewRows((rows) => rows.map((x, idx) => idx !== i ? x : {
                                  ...x, replace: !x.replace, selected: !x.replace,
                                  ...(!x.replace && x.duplicate?.recurring && (x.rule || !x.categoryId) ? { categoryId: x.duplicate.recurring.categoryId } : {}),
                                }))}
                                className="shrink-0 text-[11px] font-medium text-amber-700 dark:text-amber-300 underline"
                              >
                                {r.duplicate.recurring
                                  ? (r.replace ? t("Not the same") : t("Confirm match"))
                                  : (r.replace ? t("Don't replace") : t("Replace"))}
                              </button>
                            ) : (
                              <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400" title={t("Transfers and recurring transactions can't be replaced from an import")}>{t("transfer/recurring")}</span>
                            )}
                          </div>
                        )}
                        {!r.imported && !isTransferRow(r) && (
                          <div className={`flex flex-wrap items-center gap-1.5 px-1.5 mt-0.5 ${r.debt || r.invoice ? "" : "md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100"} transition-opacity`}>
                            <button type="button" onClick={() => setDebtRow(i)}
                              title={t("Part of a debt?")}
                              className={`inline-flex items-center gap-0.5 max-w-40 px-1.5 py-0.5 rounded-md text-[11px] font-medium border ${r.debt
                                ? "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300"
                                : "border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                              {r.debt
                                ? <><span aria-hidden>{r.debt.purpose === "INCREASE" || r.debt.purpose === "REPLACE" ? "↑" : r.debt.purpose === "DECREASE" ? "↓" : "⚲"}</span><span className="truncate">{r.debt.name}</span></>
                                : t("+ Debt")}
                            </button>
                            {driveOk && (
                              <label title={r.invoice ? r.invoice.name : t("Attach the invoice (PDF, sent to your Google Drive on import)")}
                                className={`inline-flex items-center gap-0.5 max-w-40 px-1.5 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer focus-within:ring-2 focus-within:ring-emerald-500 ${r.invoice
                                  ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                                  : "border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                                <Icon name="paperclip" size={11} />
                                <span className="truncate">{r.invoice ? r.invoice.name : t("Invoice")}</span>
                                <input type="file" accept="application/pdf,.pdf" className="sr-only"
                                  onChange={(e) => { pickInvoice(i, e.target.files?.[0]); e.target.value = ""; }} />
                              </label>
                            )}
                            {r.invoice && (
                              <button type="button" onClick={() => setReviewRows((rows) => rows.map((x, idx) => (idx === i ? { ...x, invoice: undefined } : x)))}
                                aria-label={t("Remove invoice")} title={t("Remove invoice")}
                                className="px-0.5 text-slate-500 dark:text-slate-400 hover:text-red-500"><Icon name="close" size={12} /></button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Category — only categories of this row's direction; transfer legs need none */}
                      <td data-label={t("Category")} className="m-full px-2 py-1.5 align-middle overflow-hidden">
                        {isLinked(r) ? (
                          <div className="flex items-center gap-1 min-w-0">
                            <span title={t("Matches \"{desc}\" on {date} in {account} — both become one transfer between your accounts, not income/expense", { desc: r.link!.description ?? r.link!.categoryName, date: r.link!.date, account: r.link!.walletName })}
                              className="inline-flex items-center gap-1 min-w-0 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 truncate">
                              {t(r.direction === "EXPENSE" ? "⇄ Transfer to {account} (already imported)" : "⇄ Transfer from {account} (already imported)", { account: r.link!.walletName })}
                            </span>
                            {!r.imported && (
                              <button onClick={() => setReviewRows((rows) => rows.map((x, idx) => idx === i ? { ...x, linkOn: false } : x))}
                                title={t("Not a transfer — pick a category instead")}
                                className="shrink-0 px-1 text-xs text-slate-500 dark:text-slate-400 hover:text-red-500"><Icon name="close" size={16} /></button>
                            )}
                          </div>
                        ) : isManualTransfer(r) ? (() => {
                          const other = wallets.find((w) => w.id === r.transferTo);
                          return (
                            <div className="flex items-center gap-1 min-w-0">
                              <span title={r.rule ? t("Auto: description contains \"{0}\"", { 0: r.rule }) : t("Transfer between your accounts — the other leg is created in {account}", { account: other?.name ?? "?" })}
                                className="inline-flex items-center gap-1 min-w-0 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 truncate">
                                {r.rule ? "⚡ " : ""}{t(r.direction === "EXPENSE" ? "⇄ Transfer to {account}" : "⇄ Transfer from {account}", { account: other?.name ?? "?" })}
                              </span>
                              {!r.imported && !r.rule && (
                                <button
                                  onClick={() => setRuleDialog({ pattern: suggestRulePattern(r.description), target: TRANSFER_OPT + r.transferTo, direction: r.direction })}
                                  title={t("Create a rule from this description")}
                                  className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                                >
                                  ⚡ {t("Rule")}
                                </button>
                              )}
                              {!r.imported && (
                                <button onClick={() => setReviewRows((rows) => rows.map((x, idx) => idx === i ? { ...x, transferTo: undefined, rule: undefined } : x))}
                                  title={t("Not a transfer — pick a category instead")}
                                  className="shrink-0 px-1 text-xs text-slate-500 dark:text-slate-400 hover:text-red-500"><Icon name="close" size={16} /></button>
                              )}
                            </div>
                          );
                        })() : r.pairId ? (() => {
                          const other = reviewRows.find((x) => x.pairId === r.pairId && x !== reviewRows[i]);
                          const otherWallet = other && wallets.find((w) => w.id === walletOf(other));
                          return (
                            <span title={t("Currency exchange between your own accounts — imported as a transfer, not as income/expense")}
                              className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 truncate">
                              {t(r.direction === "EXPENSE" ? "⇄ Transfer to {account}" : "⇄ Transfer from {account}", { account: otherWallet?.name ?? other?.sourceAccount ?? t("other account") })}
                            </span>
                          );
                        })() : (
                        <div className="flex items-center gap-1 min-w-0">
                          <select
                            value={r.categoryId}
                            disabled={r.imported}
                            onChange={(e) => {
                              const v = e.target.value;
                              setReviewRows((rows) => rows.map((x, idx) => idx !== i ? x
                                : v.startsWith(TRANSFER_OPT) ? { ...x, transferTo: v.slice(TRANSFER_OPT.length), categoryId: "", rule: undefined }
                                : { ...x, categoryId: v, rule: undefined }));
                            }}
                            title={r.rule ? t("Auto: description contains \"{0}\"", { 0: r.rule }) : undefined}
                            className={`min-w-0 flex-1 px-1.5 py-0.5 text-xs rounded-md border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                              !r.categoryId
                                ? "border-dashed border-slate-300 dark:border-slate-600 bg-transparent text-slate-500"
                                : r.rule
                                  ? "border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400"
                                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            <option value="">{r.direction === "EXPENSE" ? t("Expense category…") : t("Income category…")}</option>
                            {catsFor(r.direction).filter((c) => !transferCatIds.has(c.id)).map((c) => <option key={c.id} value={c.id}>{r.rule && c.id === r.categoryId ? "⚡ " : ""}{c.name}</option>)}
                            {wallets.length > 1 && (
                              <optgroup label={r.direction === "EXPENSE" ? t("⇄ Transfer to account") : t("⇄ Transfer from account")}>
                                {wallets.filter((w) => w.id !== walletOf(r)).map((w) => <option key={w.id} value={TRANSFER_OPT + w.id}>⇄ {w.icon} {w.name}</option>)}
                              </optgroup>
                            )}
                          </select>
                          {r.link && !r.imported && (
                            <button onClick={() => setReviewRows((rows) => rows.map((x, idx) => idx === i ? { ...x, linkOn: true, selected: true } : x))}
                              title={t("Link as a transfer with \"{desc}\" on {date} in {account}", { desc: r.link.description ?? r.link.categoryName, date: r.link.date, account: r.link.walletName })}
                              className="shrink-0 px-1 text-xs font-medium text-indigo-500 hover:text-indigo-700">⇄</button>
                          )}
                          {(() => {
                            const cat = categories.find((c) => c.id === r.categoryId);
                            return cat && !r.imported && !r.rule ? (
                              <button
                                onClick={() => setRuleDialog({ pattern: suggestRulePattern(r.description), target: cat.id, direction: r.direction })}
                                title={t("Create a rule from this description")}
                                className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                              >
                                ⚡ {t("Rule")}
                              </button>
                            ) : null;
                          })()}
                        </div>
                        )}
                      </td>

                      {/* Delete */}
                      <td className="m-row-del px-2 py-1.5 align-middle">
                        <button
                          onClick={() => deleteRow(i)}
                          className="p-1 -m-1 text-slate-500 dark:text-slate-400 md:text-slate-300 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100 transition-all"
                          title={t("Remove row")}
                          aria-label={t("Remove row")}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-between gap-2">
            <div className="flex gap-2">
              <button onClick={() => setStep(2)} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                {t("Back")}
              </button>
              {totalImported > 0 && (
                <button
                  onClick={() => setDone(true)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {nextItem ? t("Done with this statement") : t("Finish")} ({totalImported}{" "}{t("imported)")}
                </button>
              )}
            </div>
            <button
              onClick={() => void handleImport()}
              disabled={importing || selectedRows.length === 0}
              className="px-6 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {importing ? t("Importing…") : t("Import {0} Selected", { 0: selectedRows.length })}
            </button>
          </div>
          {/* Categorizing is optional: the rest is imported too, and counts in the totals right away */}
          {selectedRows.some((r) => !hasCategory(r)) && (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-right">
              {t(selectedRows.filter((r) => !hasCategory(r)).length === 1
                ? "{n} without a category is imported into “{name}” — categorize it later in Transactions."
                : "{n} without a category are imported into “{name}” — categorize them later in Transactions.",
                { n: selectedRows.filter((r) => !hasCategory(r)).length, name: defaultCatName })}
            </p>
          )}
        </div>
      )}

      {showCatManager && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <BackToClose onClose={() => setShowCatManager(false)} />
          <div className="mm-backdrop absolute inset-0 bg-black/45" onClick={() => setShowCatManager(false)} />
          <div role="dialog" aria-modal="true" aria-label={t("Manage categories")}
            className="relative w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto mm-adaptive rounded-t-[20px] sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 space-y-4"
            style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{t("Manage categories")}</h2>
              <button onClick={() => setShowCatManager(false)} aria-label={t("Close")} className="w-11 h-11 -mr-2 shrink-0 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">
                <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <CategoryManager categories={categories} onChange={(list) => setCategories(list as Category[])} hideNames={["Transfer"]} />
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("A category already used by saved transactions can't be deleted — rename it or change its type instead.")}</p>
          </div>
        </div>
      )}

      {debtRow !== null && reviewRows[debtRow] && (
        <RowDebtDialog
          description={reviewRows[debtRow].description}
          amount={parseFloat(reviewRows[debtRow].amount) || 0}
          value={reviewRows[debtRow].debt}
          onSave={(d) => { const k = debtRow; setReviewRows((rows) => rows.map((x, idx) => (idx === k ? { ...x, debt: d } : x))); setDebtRow(null); }}
          onClose={() => setDebtRow(null)}
        />
      )}
      {ruleDialog && (
        <RuleDialog seed={ruleDialog} rows={reviewRows} rules={rules} categories={categories} wallets={wallets} transferCatIds={transferCatIds}
          saving={savingRule} onSave={saveFromDialog} onClose={() => setRuleDialog(null)} />
      )}

      {/* ── Done ── */}
      {done && (
        <div className="py-16 text-center">
          <div className="text-5xl mb-4">✅</div>
          <p className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-2">{t("Import Complete")}</p>
          <p className="text-slate-500 dark:text-slate-400 mb-8">
            {queue.length > 1
              ? <>{t("{n} transactions imported from {done} of {total} statements.", { n: queue.reduce((n, q) => n + q.imported, 0), done: queue.filter((q) => q.status !== "pending").length, total: queue.length })}</>
              : <>{t(totalImported === 1 ? "{n} transaction imported successfully." : "{n} transactions imported successfully.", { n: totalImported })}</>}
          </p>
          {totalUncategorized > 0 && <div className="max-w-md mx-auto mb-8">{categorizeLater}</div>}
          {queue.length > 1 && (
            <ul className="max-w-md mx-auto mb-8 text-left text-sm divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
              {queue.map((q) => {
                const w = wallets.find((x) => x.id === q.walletId);
                return (
                  <li key={q.id} className="px-4 py-2 flex items-center justify-between gap-3">
                    <span className="truncate text-slate-600 dark:text-slate-300">{q.path} <span className="text-slate-500 dark:text-slate-400">→ {w ? `${w.icon} ${w.name}` : "—"}</span></span>
                    <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{q.status === "pending" ? t("pending") : t("{n} imported", { n: q.imported })}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button onClick={() => setDone(false)} className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              {t("Back to Review")}
            </button>
            {nextItem ? (
              <button onClick={() => startItem(nextItem)} className="px-5 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors">
                {t("Next statement:")}{" "}{nextItem.path} →
              </button>
            ) : (
              <button onClick={reset} className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                {t("Import More Files")}
              </button>
            )}
            <Link href={backHref} className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors">
              {t("View Transactions")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
