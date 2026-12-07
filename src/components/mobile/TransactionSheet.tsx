"use client";

import { useEffect, useId, useState } from "react";
import AttachmentsPanel from "@/components/transactions/AttachmentsPanel";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import { amountToInput, currencyAfterAmount, parseAmount } from "@/lib/money";
import { useOnline } from "@/hooks/useOnline";
import { useDialog } from "@/hooks/useDialog";
import { addToOutbox, type OutboxPayload } from "@/lib/outbox";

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

/** What was saved, so the page can confirm it and show the row. */
export interface SavedInfo {
  id?: string;
  isEdit: boolean;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  categoryName: string;
  occurredAt: string; // YYYY-MM-DD
}

const LAST_CATEGORY_KEY = (d: "INCOME" | "EXPENSE") => `mm.lastCategory.${d}`;
function readLastCategory(d: "INCOME" | "EXPENSE"): string {
  try { return localStorage.getItem(LAST_CATEGORY_KEY(d)) ?? ""; } catch { return ""; }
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
  onSaved: (info: SavedInfo) => void;
  /** A new entry made offline was kept on this phone, to be sent when the connection returns */
  onQueued?: () => void;
}

export default function TransactionSheet({ mode, defaultDate, categories, wallets, defaultWalletId, onClose, onSaved, onQueued }: SheetProps) {
  const { t } = useI18n();
  const isEdit = mode?.type === "edit";
  const tx = isEdit ? (mode as { type: "edit"; tx: EditableTransaction }).tx : null;
  const initDir: "INCOME" | "EXPENSE" =
    tx?.direction ?? (mode as { type: "add"; direction: "INCOME" | "EXPENSE" })?.direction ?? "EXPENSE";

  const [direction, setDirection] = useState<"INCOME" | "EXPENSE">(initDir);
  const [amount, setAmount]       = useState(tx ? amountToInput(tx.amount) : "");
  const [categoryId, setCatId]    = useState(tx?.category.id ?? "");
  const [description, setDesc]    = useState(tx?.description ?? "");
  const [date, setDate]           = useState(
    tx ? tx.occurredAt.slice(0, 10) : defaultDate
  );
  // Transactions without an account belong to the default one
  const [walletId, setWalletId] = useState(tx?.wallet?.id ?? (tx ? wallets.find((w) => w.isDefault)?.id : defaultWalletId) ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; category?: string }>({});
  const online = useOnline();
  const dialogRef = useDialog(onClose);
  const uid = useId();
  const ids = { title: `${uid}-title`, account: `${uid}-account`, category: `${uid}-category`, desc: `${uid}-desc`, date: `${uid}-date`, amountErr: `${uid}-amount-error`, catErr: `${uid}-category-error` };

  const filteredCats = categories.filter((c) => categoryFits(c, direction) && c.name !== "Transfer");
  const selectedCat = categories.find((c) => c.id === categoryId);

  // When the direction changes (and on opening a new entry) the category becomes the one last used
  // for that direction, never simply the first in the list; with no history the user picks one.
  useEffect(() => {
    if (!filteredCats.find((c) => c.id === categoryId)) {
      const last = readLastCategory(direction);
      setCatId(filteredCats.some((c) => c.id === last) ? last : "");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction]);

  /** A message the user can act on, in their language; the server's own text is never shown. */
  function saveFailure(status: number, serverError: string): string {
    if (status === 401) return t("Your session has expired. Sign in again, then save.");
    if (status === 404 && serverError === "Wallet not found") return t("That account no longer exists. Pick another account and save again.");
    if (status === 404) return t("This transaction no longer exists. It may have been deleted on another device.");
    if (status === 400 && serverError.startsWith("Transfers can't be edited")) return t("Transfers can't be edited here. Open the transfer to change it.");
    if (status === 400) return t("Some details weren't accepted. Check the amount, category and date, then save again.");
    if (status === 429) return t("Too many saves in a row. Wait a moment, then save again.");
    return t("The server couldn't save this right now. Your entry is still here, so try again in a moment.");
  }

  async function save() {
    setError("");
    const parsed = parseAmount(amount);
    const errs: { amount?: string; category?: string } = {};
    if (!parsed.ok) {
      errs.amount = parsed.reason === "empty" ? t("Enter the amount.")
        : parsed.reason === "zero" ? t("The amount must be more than zero.")
        : parsed.reason === "decimals" ? t("Use at most 2 decimal places.")
        : t("That isn't an amount. Type digits, for example {example}.", { example: amountToInput(12.5) });
    }
    if (!categoryId) errs.category = t("Choose a category.");
    setFieldErrors(errs);
    if (!parsed.ok || errs.category) return;
    const payload: OutboxPayload = {
      amount: parsed.value,
      direction,
      categoryId,
      description: description.trim() || null,
      occurredAt: date,
      ...(walletId ? { walletId } : {}),
    };
    // Clearly offline: keep a new entry on the phone instead of failing (edits still need the server)
    if (!isEdit && !navigator.onLine && onQueued) {
      if (addToOutbox(payload, categories.find((c) => c.id === categoryId)?.name ?? "")) return onQueued();
      return setError(t("You're offline and this phone can't store the entry. Save again when you're back online."));
    }
    setSaving(true);
    try {
      const url    = isEdit ? `/api/transactions/${tx!.id}` : "/api/transactions";
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        // Error bodies may not be JSON (e.g. a proxy's 502 page)
        const body = await res.json().catch(() => ({})) as { error?: unknown };
        setError(saveFailure(res.status, typeof body.error === "string" ? body.error : ""));
        return;
      }
      const created = await res.json().catch(() => ({})) as { id?: string };
      if (!isEdit) { try { localStorage.setItem(LAST_CATEGORY_KEY(direction), categoryId); } catch { /* private mode */ } }
      onSaved({ id: isEdit ? tx!.id : created.id, isEdit, amount: payload.amount, direction, categoryName: selectedCat?.name ?? "", occurredAt: date });
    } catch {
      // fetch only throws when the request never reached the server
      setError(navigator.onLine
        ? t("Couldn't reach MoneyMind. Check your connection; your entry is still here.")
        : t("You're offline. Your entry is still here, so save again when you're back online."));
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
        aria-hidden
      />

      {/* sheet */}
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={ids.title} tabIndex={-1}
        className="fixed bottom-0 left-0 right-0 z-50 max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl px-4 pt-4 pb-8 shadow-2xl outline-none"
        style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}>

        {/* drag handle (same as Sheet) */}
        <div aria-hidden className="w-12 h-1.5 bg-slate-300/70 dark:bg-slate-700 rounded-full mx-auto mb-4" />
        {/* New entries: the direction toggle says what this is, so the title is for screen readers only */}
        <h2 id={ids.title} className={isEdit ? "text-lg font-bold text-slate-900 dark:text-slate-100 text-center mb-4" : "sr-only"}>
          {isEdit ? (isExpense ? t("Edit expense") : t("Edit income")) : (isExpense ? t("New expense") : t("New income"))}
        </h2>

        {/* direction toggle (only for new entries) */}
        {!isEdit && (
          <div role="group" aria-label={t("Type")} className="flex rounded-2xl overflow-hidden mb-5 border border-slate-200 dark:border-slate-700">
            {(["EXPENSE", "INCOME"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={direction === d}
                onClick={() => setDirection(d)}
                className={`flex-1 py-3 text-base font-bold transition-colors ${
                  direction === d
                    ? d === "EXPENSE"
                      ? "bg-red-600 text-white"
                      : "bg-emerald-700 text-white"
                    : "text-slate-600 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-800"
                }`}
              >
                {d === "EXPENSE" ? t("− Expense") : t("+ Income")}
              </button>
            ))}
          </div>
        )}

        {/* Amount */}
        <div className={`flex items-center justify-center gap-2 mb-5 px-4 py-3 rounded-2xl focus-within:ring-2 focus-within:ring-emerald-500 ${
          isExpense ? "bg-red-50 dark:bg-red-950/40" : "bg-emerald-50 dark:bg-emerald-950/40"
        }`}>
          {!currencyAfterAmount() && <span aria-hidden className={`text-3xl font-bold ${isExpense ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>€</span>}
          {/* Text, not type=number: number inputs reject "12,50" from Portuguese keyboards in some browsers */}
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            aria-label={t("Amount in euros")}
            aria-invalid={!!fieldErrors.amount}
            aria-describedby={fieldErrors.amount ? ids.amountErr : undefined}
            placeholder={amountToInput(0)}
            value={amount}
            onChange={(e) => { setAmount(e.target.value.replace(/[^\d.,\s]/g, "")); if (fieldErrors.amount) setFieldErrors((f) => ({ ...f, amount: undefined })); }}
            autoFocus
            className={`w-full min-w-0 text-4xl font-bold tabular-nums bg-transparent outline-none text-center ${
              isExpense ? "text-red-700 dark:text-red-300 placeholder-red-300 dark:placeholder-red-900" : "text-emerald-700 dark:text-emerald-300 placeholder-emerald-300 dark:placeholder-emerald-900"
            }`}
          />
          {currencyAfterAmount() && <span aria-hidden className={`text-3xl font-bold ${isExpense ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>€</span>}
        </div>
        {fieldErrors.amount && (
          <p id={ids.amountErr} role="alert" className="-mt-3 mb-4 text-base text-center text-red-700 dark:text-red-400">{fieldErrors.amount}</p>
        )}

        {/* Account */}
        {wallets.length > 1 && (
          <div className="mb-4">
            <p id={ids.account} className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">{t("Account")}</p>
            <div role="group" aria-labelledby={ids.account} className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 no-scrollbar">
              {wallets.map((w) => (
                <button key={w.id} type="button" aria-pressed={walletId === w.id} onClick={() => setWalletId(w.id)}
                  className={`shrink-0 max-w-[70vw] flex items-center gap-2 min-h-11 px-4 rounded-xl text-base font-semibold transition-colors ${
                    walletId === w.id ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                  }`}>
                  <span aria-hidden className="text-lg">{w.icon}</span><span className="truncate">{w.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Category */}
        <div className="mb-3">
          <p id={ids.category} className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">{t("Category")}</p>
          <div role="group" aria-labelledby={ids.category} aria-describedby={fieldErrors.category ? ids.catErr : undefined} className="flex flex-wrap gap-2">
            {filteredCats.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={categoryId === c.id}
                onClick={() => { setCatId(c.id); if (fieldErrors.category) setFieldErrors((f) => ({ ...f, category: undefined })); }}
                className={`px-4 py-2.5 rounded-xl text-base font-medium transition-colors ${
                  categoryId === c.id
                    ? isExpense
                      ? "bg-red-600 text-white"
                      : "bg-emerald-700 text-white"
                    : "bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          {fieldErrors.category && <p id={ids.catErr} role="alert" className="mt-2 text-base text-red-700 dark:text-red-400">{fieldErrors.category}</p>}
        </div>

        {/* Description + Date */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div>
            <label htmlFor={ids.desc} className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Description")}</label>
            <input
              id={ids.desc}
              type="text"
              placeholder={t("Optional, e.g. Galp")}
              value={description}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base placeholder-slate-500 dark:placeholder-slate-500 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label htmlFor={ids.date} className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">{t("Date")}</label>
            <input
              id={ids.date}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Invoice PDFs in the user's Google Drive (existing transactions only) */}
        {isEdit && tx && <div className="mb-4"><AttachmentsPanel transactionId={tx.id} variant="sheet" /></div>}

        {error ? (
          <p role="alert" className="text-red-700 dark:text-red-400 text-base text-center mb-3">{error}</p>
        ) : !online && (
          <p role="status" className="text-amber-700 dark:text-amber-400 text-base text-center mb-3">{isEdit || !onQueued
            ? t("You're offline. Saving will work again once you reconnect.")
            : t("You're offline. This entry will be kept on this phone and sent when you reconnect.")}</p>
        )}

        {/* Save */}
        <button
          onClick={save}
          disabled={saving}
          className={`w-full py-3 rounded-2xl text-white font-bold text-lg transition-colors disabled:opacity-50 ${
            isExpense ? "bg-red-600 active:bg-red-700" : "bg-emerald-700 active:bg-emerald-800"
          }`}
        >
          {saving ? t("Saving…")
            : isEdit ? t("Save Changes")
            // Naming the category at the moment of saving makes the choice visible, even under the keyboard
            : selectedCat ? (isExpense ? t("Add expense to {category}", { category: selectedCat.name }) : t("Add income to {category}", { category: selectedCat.name }))
            : isExpense ? t("Add Expense") : t("Add Income")}
        </button>
      </div>
    </>
  );
}
