"use client";

import { useEffect, useState } from "react";
import AttachmentsPanel from "@/components/transactions/AttachmentsPanel";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";

interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }
interface Wallet { id: string; name: string; icon: string; isDefault: boolean }

/** The fields of an existing transaction the sheet can edit. */
export interface EditableTransaction {
  id: string;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  description: string | null;
  occurredAt: string;
  category: { id: string; name?: string };
  wallet?: { id: string } | null;
}

export type SheetMode = null | { type: "add"; direction: "INCOME" | "EXPENSE" } | { type: "edit"; tx: EditableTransaction };

/**
 * Phone bottom sheet to add an expense/income or edit an existing transaction
 * (amount, account, category, note, date and its invoice PDFs).
 */
interface SheetProps {
  mode: SheetMode;
  defaultDate: string;
  categories: Category[];
  wallets: Wallet[];
  defaultWalletId: string;
  onClose: () => void;
  onSaved: () => void;
}

export default function TransactionSheet({ mode, defaultDate, categories, wallets, defaultWalletId, onClose, onSaved }: SheetProps) {
  const { t } = useI18n();
  const isEdit = mode?.type === "edit";
  const tx = isEdit ? (mode as { type: "edit"; tx: EditableTransaction }).tx : null;
  const initDir: "INCOME" | "EXPENSE" =
    tx?.direction ?? (mode as { type: "add"; direction: "INCOME" | "EXPENSE" })?.direction ?? "EXPENSE";

  const [direction, setDirection] = useState<"INCOME" | "EXPENSE">(initDir);
  const [amount, setAmount]       = useState(tx ? tx.amount.toFixed(2) : "");
  const [categoryId, setCatId]    = useState(tx?.category.id ?? "");
  const [description, setDesc]    = useState(tx?.description ?? "");
  const [date, setDate]           = useState(
    tx ? tx.occurredAt.slice(0, 10) : defaultDate
  );
  // Transactions without an account belong to the default one
  const [walletId, setWalletId] = useState(tx?.wallet?.id ?? (tx ? wallets.find((w) => w.isDefault)?.id : defaultWalletId) ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState("");

  const filteredCats = categories.filter((c) => categoryFits(c, direction) && c.name !== "Transfer");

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
          ...(walletId ? { walletId } : {}),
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
      <div className="fixed bottom-0 left-0 right-0 z-50 max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl px-5 pt-4 pb-8 shadow-2xl"
        style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}>

        {/* drag handle */}
        <div className="w-10 h-1 bg-slate-300/70 dark:bg-slate-700 rounded-full mx-auto mb-5" />

        {/* direction toggle (only for new entries) */}
        {!isEdit && (
          <div className="flex rounded-2xl overflow-hidden mb-5 border border-slate-200 dark:border-slate-700">
            {(["EXPENSE", "INCOME"] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDirection(d)}
                className={`flex-1 py-3 text-base font-bold transition-colors ${
                  direction === d
                    ? d === "EXPENSE"
                      ? "bg-red-500 text-white"
                      : "bg-emerald-500 text-white"
                    : "text-slate-500 dark:text-slate-500 bg-slate-200/60 dark:bg-slate-800"
                }`}
              >
                {d === "EXPENSE" ? t("− Expense") : t("+ Income")}
              </button>
            ))}
          </div>
        )}

        {/* Amount */}
        <div className={`flex items-center justify-center gap-2 mb-5 px-4 py-4 rounded-2xl ${
          isExpense ? "bg-red-50 dark:bg-red-950/40" : "bg-emerald-50 dark:bg-emerald-950/40"
        }`}>
          <span className={`text-3xl font-bold ${isExpense ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>€</span>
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
              isExpense ? "text-red-700 dark:text-red-300 placeholder-red-300 dark:placeholder-red-900" : "text-emerald-700 dark:text-emerald-300 placeholder-emerald-300 dark:placeholder-emerald-900"
            }`}
          />
        </div>

        {/* Account */}
        {wallets.length > 1 && (
          <div className="mb-4">
            <label className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Account")}</label>
            <div className="flex gap-2 overflow-x-auto -mx-5 px-5 pb-1 no-scrollbar">
              {wallets.map((w) => (
                <button key={w.id} type="button" onClick={() => setWalletId(w.id)}
                  className={`shrink-0 flex items-center gap-2 min-h-12 px-4 rounded-xl text-base font-semibold transition-colors ${
                    walletId === w.id ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "bg-slate-200/60 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                  }`}>
                  <span className="text-lg">{w.icon}</span>{w.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Category */}
        <div className="mb-3">
          <label className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Category")}</label>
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
                    : "bg-slate-200/60 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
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
            <label className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Note")}</label>
            <input
              type="text"
              placeholder={t("Optional")}
              value={description}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base placeholder-slate-400 dark:placeholder-slate-600 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Date")}</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Invoice PDFs in the user's Google Drive (existing transactions only) */}
        {isEdit && tx && <div className="mb-4"><AttachmentsPanel transactionId={tx.id} variant="sheet" /></div>}

        {error && (
          <p className="text-red-600 dark:text-red-400 text-base text-center mb-3">{error}</p>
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
