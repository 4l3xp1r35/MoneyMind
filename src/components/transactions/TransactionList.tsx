"use client";

import { useCallback, useEffect, useState } from "react";
import { TransactionFormData } from "./TransactionModal";
import { TransferModal } from "./TransferEditor";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { amountTone } from "@/lib/amountTone";
import { noticeDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import CategoryGlyph from "@/components/CategoryGlyph";
import RuleOffer, { type RuleOfferSeed } from "./RuleOffer";
import { categoryFits, isTransferCategoryName, isUncategorizedName } from "@/lib/categories";
import { quickRulePattern, ruleAlreadyThere } from "@/lib/quickRule";
export interface Transaction {
  id: string;
  description: string | null;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  occurredAt: string;
  category: { id: string; name: string };
  type: { id: string; name: string } | null;
  wallet?: { id: string; name: string; icon: string } | null;
  isTransfer?: boolean;
  transferId?: string | null;
  /** Debt this transaction is linked to, and whether it increases or pays it down */
  debt?: { id: string; name: string } | null;
  debtRole?: "INCREASE" | "DECREASE" | "EVIDENCE" | null;
  _count?: { attachments: number };
}

interface CategoryOption {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE" | "BOTH";
  archivedAt?: string | null;
}

interface BulkResult {
  updated: number;
  categoryName: string;
  skipped: number;
  previous: { id: string; categoryId: string }[];
}

interface Props {
  transactions: Transaction[];
  loading: boolean;
  /** For the bulk "change category" action */
  categories?: CategoryOption[];
  /** Rows matching the current filters (all pages) and their query, for "select all matching" */
  total?: number;
  filterQuery?: string;
  onEdit: (form: TransactionFormData) => void;
  onDeleted: () => void;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(intlLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function TransactionList({ transactions, loading, categories = [], total = 0, filterQuery = "", onEdit, onDeleted }: Props) {
  const { t } = useI18n();
  const [selected,   setSelected]   = useState<Set<string>>(new Set());
  const [confirmId,  setConfirmId]  = useState<string | null>(null);
  const [deleting,   setDeleting]   = useState<string | null>(null);
  const [bulkDel,    setBulkDel]    = useState(false);   // confirm bulk
  const [bulkBusy,   setBulkBusy]   = useState(false);
  const [linking,    setLinking]    = useState(false);
  const [transferId, setTransferId] = useState<string | null>(null); // transfer open for view/edit
  const [allMatching, setAllMatching] = useState(false); // every row matching the filters, not just the checked ones
  const [bulkCat,    setBulkCat]    = useState("");
  const [catBusy,    setCatBusy]    = useState(false);
  const [lastBulk,   setLastBulk]   = useState<BulkResult | null>(null); // for undo
  const [undoing,    setUndoing]    = useState(false);
  const [catEdit,    setCatEdit]    = useState<string | null>(null); // row whose category is being picked in place
  const [catSaving,  setCatSaving]  = useState<string | null>(null);
  const [ruleOffer,  setRuleOffer]  = useState<RuleOfferSeed | null>(null);
  const [rules,      setRules]      = useState<{ pattern: string; categoryId: string; transferWalletId?: string | null }[]>([]);
  const closeOffer = useCallback(() => setRuleOffer(null), []);

  const loadRules = useCallback(() => {
    fetch("/api/category-rules").then((r) => (r.ok ? r.json() : [])).then((x) => setRules(Array.isArray(x) ? x : [])).catch(() => {});
  }, []);
  useEffect(loadRules, [loadRules]);

  /** Quick category change from the list; then offers to turn it into a rule. */
  async function changeCategory(tx: Transaction, categoryId: string) {
    setCatEdit(null);
    if (!categoryId || categoryId === tx.category.id) return;
    const cat = categories.find((c) => c.id === categoryId);
    setCatSaving(tx.id);
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        void noticeDialog(t(d.error ?? "Couldn't change the category"));
        return;
      }
      const pattern = quickRulePattern(tx.description);
      setRuleOffer(cat && pattern && !isUncategorizedName(cat.name) && !ruleAlreadyThere(rules, pattern, cat.id)
        ? { pattern, categoryId: cat.id, categoryName: cat.name } : null);
      onDeleted();
    } finally { setCatSaving(null); }
  }

  // New filters: "all matching" meant the old ones
  useEffect(() => { setAllMatching(false); }, [filterQuery]);

  // The undo offer fades after a while
  useEffect(() => {
    if (!lastBulk) return;
    const id = setTimeout(() => setLastBulk(null), 30000);
    return () => clearTimeout(id);
  }, [lastBulk]);

  const allIds    = transactions.map((t) => t.id);
  const hasTypes = transactions.some((tx) => tx.type);
  const allChecked = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someChecked = !allChecked && allIds.some((id) => selected.has(id));

  function clearSelection() {
    setSelected(new Set());
    setAllMatching(false);
    setBulkDel(false);
  }

  function toggleOne(id: string) {
    setAllMatching(false);
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
    setConfirmId(null);
  }

  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(allIds));
    setAllMatching(false);
    setConfirmId(null);
  }

  async function handleDelete(id: string) {
    setDeleting(id);
    try {
      await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      setSelected((prev) => { const n = new Set(prev); n.delete(id); return n; });
      onDeleted();
    } finally {
      setDeleting(null);
      setConfirmId(null);
    }
  }

  // Two selected transactions (one out, one in, different accounts) can become one transfer
  const pick = transactions.filter((tx) => selected.has(tx.id));
  const linkProblem =
    selected.size !== 2 || pick.length !== 2 ? null
    : pick.some((tx) => tx.isTransfer) ? t("One of them is already a transfer")
    : pick[0].direction === pick[1].direction ? t("Pick one outgoing and one incoming transaction")
    : (pick[0].wallet?.id ?? "") === (pick[1].wallet?.id ?? "") ? t("Both are in the same account")
    : "";

  async function handleLink() {
    setLinking(true);
    try {
      const res = await fetch("/api/transfers/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: pick.map((tx) => tx.id) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        void noticeDialog(t(d.error ?? "Couldn't link these transactions"));
        return;
      }
      setSelected(new Set());
      onDeleted();
    } finally {
      setLinking(false);
    }
  }

  const selCount = allMatching ? total : selected.size;

  async function handleBulkDelete() {
    setBulkBusy(true);
    try {
      await fetch("/api/transactions/bulk-delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(allMatching
          ? { scope: "filtered", query: filterQuery, confirm: "DELETE" }
          : { ids: [...selected] }),
      });
      clearSelection();
      setLastBulk(null); // the rows it would restore may be gone
      onDeleted();
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkCategory() {
    const cat = categories.find((c) => c.id === bulkCat);
    if (!cat) return;
    setCatBusy(true);
    try {
      const res = await fetch("/api/transactions/bulk-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(allMatching
          ? { categoryId: cat.id, scope: "filtered", query: filterQuery }
          : { categoryId: cat.id, ids: [...selected] }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        void noticeDialog(t(d.error ?? "Couldn't change the category"));
        return;
      }
      setLastBulk({
        updated: d.updated,
        categoryName: cat.name,
        skipped: (d.skippedTransfers ?? 0) + (d.skippedDirection ?? 0),
        previous: d.previous ?? [],
      });
      clearSelection();
      setBulkCat("");
      onDeleted();
    } finally {
      setCatBusy(false);
    }
  }

  async function handleUndo() {
    if (!lastBulk?.previous.length) return;
    setUndoing(true);
    try {
      const res = await fetch("/api/transactions/bulk-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: lastBulk.previous }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        void noticeDialog(t(d.error ?? "Couldn't undo the change"));
        return;
      }
      setLastBulk(null);
      onDeleted();
    } finally {
      setUndoing(false);
    }
  }

  // Categories usable by the checked rows (all of them when every matching row is picked: the server skips misfits)
  const pickDirs = new Set(pick.map((tx) => tx.direction));
  const bulkCategories = [...categories]
    .filter((c) => !c.archivedAt)
    .filter((c) => allMatching || c.direction === "BOTH" || [...pickDirs].every((d) => d === c.direction))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Categories a single row can take (its direction, not archived, not the transfer ones)
  const rowCategories = (tx: Transaction) => categories
    .filter((c) => !c.archivedAt && !isTransferCategoryName(c.name) && categoryFits(c, tx.direction))
    .sort((a, b) => a.name.localeCompare(b.name));

  const offerBar = ruleOffer && (
    <RuleOffer seed={ruleOffer} onClose={closeOffer} onDone={() => { loadRules(); onDeleted(); }} />
  );

  const undoBar = lastBulk && (
    <div role="status" className="flex items-center justify-between gap-3 mb-3 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm">
      <span className="text-emerald-900 dark:text-emerald-200 text-xs">
        {t(lastBulk.updated === 1 ? "{n} transaction moved to {category}" : "{n} transactions moved to {category}", { n: lastBulk.updated, category: lastBulk.categoryName })}
        {lastBulk.skipped > 0 && (
          <span className="text-emerald-800/80 dark:text-emerald-300/80">
            {" · "}{t("{n} skipped (transfers or a different direction)", { n: lastBulk.skipped })}
          </span>
        )}
      </span>
      <div className="flex items-center gap-2 shrink-0">
        {lastBulk.previous.length > 0 && (
          <button
            onClick={handleUndo}
            disabled={undoing}
            className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 transition-colors"
          >
            {undoing ? t("Undoing…") : t("Undo")}
          </button>
        )}
        <button
          onClick={() => setLastBulk(null)}
          aria-label={t("Close")}
          className="p-1 rounded-md text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ))}
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <>
      {offerBar}
      {undoBar}
      <div className="py-16 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("No transactions found")}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Try changing the filters or add a new one")}</p>
      </div>
      </>
    );
  }

  return (
    <>
      {offerBar}
      {undoBar}

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-sm">
          <span className="text-slate-300 text-xs font-medium">
            {t(selCount === 1 ? "{n} transaction selected" : "{n} transactions selected", { n: selCount })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={clearSelection}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-white transition-colors"
            >
              {t("Deselect all")}
            </button>
            {!bulkDel && bulkCategories.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label={t("Change category to")}
                  value={bulkCat}
                  onChange={(e) => setBulkCat(e.target.value)}
                  className="max-w-44 px-2 py-1 text-xs rounded-lg bg-slate-700 dark:bg-slate-600 border border-slate-600 dark:border-slate-500 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                >
                  <option value="">{t("Change category to…")}</option>
                  {bulkCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button
                  onClick={handleBulkCategory}
                  disabled={!bulkCat || catBusy}
                  className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {catBusy ? t("Applying…") : t("Apply to {n}", { n: selCount })}
                </button>
              </div>
            )}
            {linkProblem !== null && !bulkDel && !allMatching && (
              <button
                onClick={handleLink}
                disabled={linking || linkProblem !== ""}
                title={linkProblem || t("Turn these two into one transfer between your accounts — they stop counting as income/expense")}
                className="px-3 py-1 text-xs font-medium rounded-lg bg-white hover:bg-slate-200 text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {linking ? t("Linking…") : t("⇄ Link as transfer")}
              </button>
            )}
            {bulkDel ? (
              <>
                <span className="text-xs text-slate-300">{t("Delete")}{" "}{selCount}?</span>
                <button
                  onClick={handleBulkDelete}
                  disabled={bulkBusy}
                  className="px-3 py-1 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 transition-colors"
                >
                  {bulkBusy ? t("Deleting…") : t("Confirm")}
                </button>
                <button
                  onClick={() => setBulkDel(false)}
                  className="px-3 py-1 text-xs rounded-lg bg-slate-600 hover:bg-slate-500 text-white transition-colors"
                >
                  {t("Cancel")}
                </button>
              </>
            ) : (
              <button
                onClick={() => setBulkDel(true)}
                className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
                </svg>
                {t("Delete selected")}
              </button>
            )}
          </div>
        </div>
        {allChecked && total > transactions.length && (
          <p className="mt-1.5 text-xs text-center text-slate-600 dark:text-slate-400">
            {allMatching ? (
              <>
                {t("All {n} transactions matching the filters are selected.", { n: total })}{" "}
                <button onClick={() => setAllMatching(false)} className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline">
                  {t("Only this page")}
                </button>
              </>
            ) : (
              <>
                {t("The {n} transactions on this page are selected.", { n: transactions.length })}{" "}
                <button onClick={() => setAllMatching(true)} className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline">
                  {t("Select all {n} matching the filters", { n: total })}
                </button>
              </>
            )}
          </p>
        )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800">
              {/* Select-all checkbox */}
              <th className="pb-3 pr-3 w-8">
                <input
                  type="checkbox"
                  aria-label={t("Select all")}
                  checked={allChecked}
                  ref={(el) => { if (el) el.indeterminate = someChecked; }}
                  onChange={toggleAll}
                  className="rounded border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500 cursor-pointer"
                />
              </th>
              {["Date", "Description", "Category", ...(hasTypes ? ["Type"] : []), "Amount", "Account", ""].map((h) => (
                <th
                  key={h || "actions"}
                  className={`pb-3 text-xs font-medium text-slate-600 dark:text-slate-400 ${
                    h === "Amount" ? "text-right pr-2" : h === "Account" ? "text-left pl-6 pr-4" : "text-left pr-4"
                  }`}
                >
                  {h ? t(h) : <span className="sr-only">{t("Actions")}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {transactions.map((tx) => {
              const isSelected = selected.has(tx.id);
              const isTransfer = tx.isTransfer === true;
              return (
                <tr
                  key={tx.id}
                  className={`transition-colors group ${
                    isSelected
                      ? "bg-emerald-50/50 dark:bg-emerald-950/10"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  }`}
                >
                  {/* Checkbox */}
                  <td className="py-3 pr-3">
                    <input
                      type="checkbox"
                      aria-label={t("Select “{name}”", { name: tx.description ?? tx.category?.name ?? "" })}
                      checked={isSelected}
                      onChange={() => toggleOne(tx.id)}
                      className="rounded border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500 cursor-pointer"
                    />
                  </td>

                  <td className="py-3 pr-4 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap">
                    {formatDate(tx.occurredAt)}
                  </td>
                  <td className="py-3 pr-4 text-slate-700 dark:text-slate-300 font-medium max-w-[200px] truncate">
                    <div className="flex items-center gap-1.5">
                      {isTransfer && (
                        <button type="button" onClick={() => tx.transferId && setTransferId(tx.transferId)} title={t("View / edit transfer")}
                          aria-label={t("View / edit transfer")}
                          className="inline-flex items-center justify-center w-6 h-6 -my-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0">
                          <CategoryGlyph name="" transfer size={14} />
                        </button>
                      )}
                      <span className="truncate">{tx.description ?? tx.category.name}</span>
                      {(tx._count?.attachments ?? 0) > 0 && <span title={t("Has an invoice attached")} className="shrink-0 text-slate-500 dark:text-slate-400"><Icon name="paperclip" size={13} /></span>}
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    {isTransfer || categories.length === 0 ? (
                      <span className="text-sm text-slate-600 dark:text-slate-400">{tx.category.name}</span>
                    ) : catEdit === tx.id ? (
                      <select
                        autoFocus
                        aria-label={t("Category")}
                        defaultValue={tx.category.id}
                        onChange={(e) => void changeCategory(tx, e.target.value)}
                        onBlur={() => setCatEdit(null)}
                        onKeyDown={(e) => { if (e.key === "Escape") setCatEdit(null); }}
                        className="max-w-44 px-1.5 py-0.5 text-sm rounded-md border border-emerald-500 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                      >
                        {!rowCategories(tx).some((c) => c.id === tx.category.id) && <option value={tx.category.id}>{tx.category.name}</option>}
                        {rowCategories(tx).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setCatEdit(tx.id); setConfirmId(null); }}
                        disabled={catSaving === tx.id}
                        title={t("Change category")}
                        className="-mx-1 px-1 rounded-md text-sm text-slate-600 dark:text-slate-400 border border-transparent hover:border-dashed hover:border-slate-300 dark:hover:border-slate-600 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50"
                      >
                        {catSaving === tx.id ? "…" : tx.category.name}
                      </button>
                    )}
                    {tx.debt && (
                      <a href="/debts" title={t(tx.debtRole === "INCREASE" ? "Increases the debt with {name}" : tx.debtRole === "EVIDENCE" ? "Proof for the debt with {name}" : "Pays down the debt with {name}", { name: tx.debt.name })}
                        className="ml-2 inline-flex items-center gap-0.5 max-w-36 text-xs text-amber-700 dark:text-amber-300 hover:underline align-middle">
                        <span>{tx.debtRole === "INCREASE" ? "↑" : tx.debtRole === "EVIDENCE" ? "📎" : "↓"}</span><span className="truncate">{tx.debt.name}</span>
                      </a>
                    )}
                  </td>
                  {hasTypes && (
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-400 text-xs">
                      {tx.type?.name ?? <span className="text-slate-400">—</span>}
                    </td>
                  )}
                  <td className={`py-3 pr-2 text-right font-semibold tabular-nums whitespace-nowrap ${amountTone(tx.direction, isTransfer)}`}>
                    {formatMoney(tx.direction === "INCOME" ? tx.amount : -tx.amount, { sign: "always" })}
                  </td>
                  <td className="py-3 pl-6 pr-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {tx.wallet ? tx.wallet.name : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-3 text-right">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
                      {/* Edit — transfers open their own editor (both sides) */}
                      <button
                        onClick={() =>
                          isTransfer
                            ? tx.transferId && setTransferId(tx.transferId)
                            : onEdit({
                                id: tx.id,
                                direction: tx.direction,
                                amount: tx.amount.toString(),
                                categoryId: tx.category.id,
                                typeId: tx.type?.id ?? "",
                                description: tx.description ?? "",
                                occurredAt: tx.occurredAt.slice(0, 10),
                                recurrence: "",
                                walletId: tx.wallet?.id ?? "",
                                debt: tx.debt ? { id: tx.debt.id, name: tx.debt.name, role: tx.debtRole ?? null } : null,
                              })
                        }
                        className="p-1.5 rounded-md transition-colors text-slate-500 dark:text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                        title={isTransfer ? t("View / edit transfer") : t("Edit")}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>

                      {/* Single delete */}
                      {confirmId === tx.id ? (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-slate-500 dark:text-slate-400">{t("Sure?")}</span>
                          <button
                            onClick={() => handleDelete(tx.id)}
                            disabled={deleting === tx.id}
                            className="px-2 py-1 text-xs rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                          >
                            {deleting === tx.id ? "…" : t("Yes")}
                          </button>
                          <button
                            onClick={() => setConfirmId(null)}
                            className="px-2 py-1 text-xs rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition-colors"
                          >
                            {t("No")}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmId(tx.id)}
                          className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          title={t("Delete")}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14H6L5 6" />
                            <path d="M10 11v6M14 11v6" />
                            <path d="M9 6V4h6v2" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {transferId && <TransferModal transferId={transferId} onClose={() => setTransferId(null)} onChanged={onDeleted} />}
    </>
  );
}
