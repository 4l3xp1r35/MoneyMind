"use client";

import { useState } from "react";
import { TransactionFormData } from "./TransactionModal";
import { TransferModal } from "./TransferEditor";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { noticeDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import CategoryGlyph from "@/components/CategoryGlyph";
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

interface Props {
  transactions: Transaction[];
  loading: boolean;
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

export default function TransactionList({ transactions, loading, onEdit, onDeleted }: Props) {
  const { t } = useI18n();
  const [selected,   setSelected]   = useState<Set<string>>(new Set());
  const [confirmId,  setConfirmId]  = useState<string | null>(null);
  const [deleting,   setDeleting]   = useState<string | null>(null);
  const [bulkDel,    setBulkDel]    = useState(false);   // confirm bulk
  const [bulkBusy,   setBulkBusy]   = useState(false);
  const [linking,    setLinking]    = useState(false);
  const [transferId, setTransferId] = useState<string | null>(null); // transfer open for view/edit

  const allIds    = transactions.map((t) => t.id);
  const hasTypes = transactions.some((tx) => tx.type);
  const allChecked = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someChecked = !allChecked && allIds.some((id) => selected.has(id));

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
    setConfirmId(null);
  }

  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(allIds));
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

  async function handleBulkDelete() {
    setBulkBusy(true);
    try {
      await fetch("/api/transactions/bulk-delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [...selected] }),
      });
      setSelected(new Set());
      setBulkDel(false);
      onDeleted();
    } finally {
      setBulkBusy(false);
    }
  }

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
      <div className="py-16 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("No transactions found")}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Try changing the filters or add a new one")}</p>
      </div>
    );
  }

  return (
    <>
      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="flex items-center justify-between mb-3 px-3 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-sm">
          <span className="text-slate-300 text-xs font-medium">
            {t(selected.size === 1 ? "{n} transaction selected" : "{n} transactions selected", { n: selected.size })}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelected(new Set())}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-white transition-colors"
            >
              {t("Deselect all")}
            </button>
            {linkProblem !== null && !bulkDel && (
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
                <span className="text-xs text-slate-300">{t("Delete")}{" "}{selected.size}?</span>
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
                    <span className="text-sm text-slate-600 dark:text-slate-400">{tx.category.name}</span>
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
                  <td className={`py-3 pr-2 text-right font-semibold tabular-nums whitespace-nowrap ${
                    isTransfer
                      ? "text-slate-500 dark:text-slate-400"
                      : tx.direction === "INCOME"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-slate-900 dark:text-slate-100"
                  }`}>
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
