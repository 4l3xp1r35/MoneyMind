"use client";

import { useEffect, useId, useRef, useState } from "react";
import AttachmentsPanel from "@/components/transactions/AttachmentsPanel";
import DebtLinkPanel, { type LinkedDebt } from "@/components/transactions/DebtLinkPanel";
import { categoryFits, isTransferCategoryName, isUncategorizedName } from "@/lib/categories";
import { createQuickRule, quickRulePattern, ruleAlreadyThere } from "@/lib/quickRule";
import { useDragToClose } from "@/hooks/useDragToClose";
import { useSheetClose } from "@/hooks/useSheetClose";
import { haptic } from "@/lib/haptics";
import { useI18n } from "@/components/I18nProvider";
import { amountToInput, currencyAfterAmount, parseAmount } from "@/lib/money";
import { useOnline } from "@/hooks/useOnline";
import { useDialog } from "@/hooks/useDialog";
import { useSession } from "next-auth/react";
import { addToOutbox, newClientId, type OutboxPayload } from "@/lib/outbox";
import { useScrollLock } from "@/hooks/useScrollLock";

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
  debt?: { id: string; name: string } | null;
  debtRole?: "INCREASE" | "DECREASE" | "EVIDENCE" | null;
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

/** A new entry being typed, kept for this session so a reload or the OS closing the app doesn't lose it. */
interface Draft { direction: "INCOME" | "EXPENSE"; amount: string; categoryId: string; description: string; date: string; walletId: string; clientId: string }
const DRAFT_KEY = "mm.txDraft";
function readDraft(): Draft | null {
  try { const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null"); return d && typeof d.amount === "string" ? d : null; } catch { return null; }
}
function clearDraft() { try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ } }

/** How long a save may take before the entry goes to the phone's queue instead of hanging */
const SAVE_TIMEOUT_MS = 8000;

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
  /** Existing entries: delete it (the list handles the undo) */
  onDelete?: () => void;
  /** Hide the debt section (e.g. when opened from the debt itself) */
  hideDebt?: boolean;
  /** Something changed without closing the sheet (e.g. it was linked to a debt) */
  onChanged?: () => void;
}

export default function TransactionSheet({ mode, defaultDate, categories, wallets, defaultWalletId, onClose, onSaved, onQueued, onDelete, hideDebt, onChanged }: SheetProps) {
  const { closing, close, onAnimationEnd } = useSheetClose(onClose, () => dialogRef.current);
  useScrollLock();
  const { t } = useI18n();
  const isEdit = mode?.type === "edit";
  const tx = isEdit ? (mode as { type: "edit"; tx: EditableTransaction }).tx : null;
  const initDir: "INCOME" | "EXPENSE" =
    tx?.direction ?? (mode as { type: "add"; direction: "INCOME" | "EXPENSE" })?.direction ?? "EXPENSE";

  // A draft of the same kind (expense/income) left from an interrupted entry is restored
  const [draft] = useState<Draft | null>(() => { if (isEdit) return null; const d = readDraft(); return d && d.direction === initDir ? d : null; });
  const [direction, setDirection] = useState<"INCOME" | "EXPENSE">(initDir);
  const [amount, setAmount]       = useState(tx ? amountToInput(tx.amount) : draft?.amount ?? "");
  const [categoryId, setCatId]    = useState(tx?.category.id ?? draft?.categoryId ?? "");
  const [description, setDesc]    = useState(tx?.description ?? draft?.description ?? "");
  const [date, setDate]           = useState(
    tx ? tx.occurredAt.slice(0, 10) : draft?.date ?? defaultDate
  );
  // Transactions without an account belong to the default one
  const [walletId, setWalletId] = useState(tx?.wallet?.id ?? (tx ? wallets.find((w) => w.isDefault)?.id : draft?.walletId || defaultWalletId) ?? "");
  // One id per new entry: a resend after a timeout or from the queue is created only once
  const clientId = useRef(draft?.clientId ?? newClientId());
  const submitting = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Edits: "make it a rule" once the category changes, and the debt the transaction belongs to
  const [rules, setRules] = useState<{ pattern: string; categoryId: string; transferWalletId?: string | null }[]>([]);
  const [ruleOn, setRuleOn] = useState(false);
  const [debt, setDebt] = useState<LinkedDebt | null>(tx?.debt ? { id: tx.debt.id, name: tx.debt.name, role: tx.debtRole ?? null } : null);
  useEffect(() => {
    if (!isEdit) return;
    fetch("/api/category-rules").then((r) => (r.ok ? r.json() : [])).then((x) => setRules(Array.isArray(x) ? x : [])).catch(() => {});
  }, [isEdit]);

  // Unsaved work: a new entry with anything typed, or an edit that differs from what was saved
  const dirty = isEdit
    ? amount !== amountToInput(tx!.amount) || description !== (tx!.description ?? "") || date !== tx!.occurredAt.slice(0, 10) || categoryId !== tx!.category.id
    : amount.trim() !== "" || description.trim() !== "";

  useEffect(() => {
    if (isEdit) return;
    try {
      if (dirty) sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ direction, amount, categoryId, description, date, walletId, clientId: clientId.current } satisfies Draft));
      else clearDraft();
    } catch { /* storage unavailable: the draft lives only while the sheet is open */ }
  }, [isEdit, dirty, direction, amount, categoryId, description, date, walletId]);

  /** Closing with unsaved work asks first (a tap above the sheet is often just meant to hide the keyboard). */
  function requestClose() {
    if (!dirty) { close(); return; }
    (document.activeElement as HTMLElement | null)?.blur?.();
    setConfirmDiscard(true);
    dialogRef.current?.scrollTo({ top: 0 });
  }
  function discard() { clearDraft(); close(); }
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; category?: string }>({});
  const online = useOnline();
  const dialogRef = useDialog(requestClose);
  const userId = useSession().data?.user?.id;
  const drag = useDragToClose(dialogRef, requestClose);
  const uid = useId();
  const ids = { title: `${uid}-title`, account: `${uid}-account`, category: `${uid}-category`, desc: `${uid}-desc`, date: `${uid}-date`, amountErr: `${uid}-amount-error`, catErr: `${uid}-category-error`, discard: `${uid}-discard` };
  const [draftNote, setDraftNote] = useState(!!draft);

  const filteredCats = categories.filter((c) => categoryFits(c, direction) && !isTransferCategoryName(c.name));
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

  const ruleCat = categories.find((c) => c.id === categoryId);
  const rulePattern = quickRulePattern(description);
  const canRule = isEdit && !!ruleCat && !!rulePattern && !isUncategorizedName(ruleCat.name)
    && categoryId !== tx?.category.id && !ruleAlreadyThere(rules, rulePattern, categoryId);

  async function save() {
    if (submitting.current) return; // a double tap must not save (or queue) twice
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
      ...(isEdit ? {} : { clientId: clientId.current }),
    };
    const categoryName = categories.find((c) => c.id === categoryId)?.name ?? "";
    /** New entries that can't reach the server are kept on the phone (edits still need the server). */
    const queue = () => {
      if (addToOutbox(payload, categoryName, userId)) { clearDraft(); haptic("success"); close(onQueued!); return true; }
      setError(t("You're offline and this phone can't store the entry. Save again when you're back online."));
      return false;
    };
    submitting.current = true;
    if (!isEdit && onQueued && !navigator.onLine) { queue(); submitting.current = false; return; }
    setSaving(true);
    try {
      const url    = isEdit ? `/api/transactions/${tx!.id}` : "/api/transactions";
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        // A weak signal can leave a request hanging for minutes; give up and queue instead
        signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
      });
      if (!res.ok) {
        // Error bodies may not be JSON (e.g. a proxy's 502 page)
        const body = await res.json().catch(() => ({})) as { error?: unknown };
        setError(saveFailure(res.status, typeof body.error === "string" ? body.error : ""));
        return;
      }
      const created = await res.json().catch(() => ({})) as { id?: string };
      // The transaction is saved either way; a failed rule isn't worth keeping the sheet open for
      if (canRule && ruleOn) await createQuickRule(rulePattern, categoryId).catch(() => null);
      if (!isEdit) { try { localStorage.setItem(LAST_CATEGORY_KEY(direction), categoryId); } catch { /* private mode */ } clearDraft(); }
      const info = { id: isEdit ? tx!.id : created.id, isEdit, amount: payload.amount, direction, categoryName: selectedCat?.name ?? "", occurredAt: date };
      haptic("success");
      close(() => onSaved(info));
    } catch {
      // No answer (no connection, or the timeout): a new entry goes to the queue, which resends it
      // with the same client id, so it is created once even if this request did arrive
      if (!isEdit && onQueued) { queue(); return; }
      setError(navigator.onLine
        ? t("Couldn't reach MoneyMind. Check your connection; your entry is still here.")
        : t("You're offline. Your entry is still here, so save again when you're back online."));
    } finally {
      setSaving(false);
      submitting.current = false;
    }
  }

  const isExpense = direction === "EXPENSE";

  return (
    <>
      {/* backdrop */}
      <div
        className="mm-backdrop fixed inset-0 z-40 bg-black/50"
        data-closing={closing || undefined}
        onClick={requestClose}
        aria-hidden
      />

      {/* sheet */}
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={ids.title} tabIndex={-1}
        data-closing={closing || undefined}
        onAnimationEnd={onAnimationEnd}
        className="mm-sheet fixed bottom-0 left-0 right-0 z-50 max-h-[92dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 rounded-t-3xl px-4 pt-4 pb-8 shadow-2xl outline-none"
        style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}>

        {/* drag handle (same as Sheet) */}
        <div aria-hidden {...drag} className="-mt-4 pt-4 pb-4 -mx-4 cursor-grab"><div className="w-12 h-1.5 bg-slate-300/70 dark:bg-slate-700 rounded-full mx-auto" /></div>
        {/* New entries: the direction toggle says what this is, so the title is for screen readers only */}
        <h2 id={ids.title} className={isEdit ? "text-lg font-semibold text-slate-900 dark:text-slate-100 text-center mb-4" : "sr-only"}>
          {isEdit ? (isExpense ? t("Edit expense") : t("Edit income")) : (isExpense ? t("New expense") : t("New income"))}
        </h2>
        <button type="button" onClick={requestClose} aria-label={t("Close")}
          className="absolute top-2 right-2 w-11 h-11 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-400 active:bg-slate-200/60 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700 dark:focus-visible:outline-emerald-400">
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
        </button>

        {confirmDiscard && (
          <div role="alertdialog" aria-labelledby={ids.discard} className="mb-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 p-4">
            <p id={ids.discard} className="text-base font-semibold text-amber-900 dark:text-amber-200">
              {isEdit ? t("Discard your changes?") : t("Discard this entry?")}
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" autoFocus onClick={() => setConfirmDiscard(false)}
                className="flex-1 min-h-12 rounded-xl bg-white dark:bg-slate-900 text-base font-semibold text-slate-900 dark:text-slate-100 active:bg-slate-100 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700 dark:focus-visible:outline-emerald-400">
                {t("Keep editing")}
              </button>
              <button type="button" onClick={discard}
                className="flex-1 min-h-12 rounded-xl text-base font-semibold text-red-700 dark:text-red-400 active:bg-red-100 dark:active:bg-red-950/50 focus-visible:outline-2 focus-visible:outline-emerald-700 dark:focus-visible:outline-emerald-400">
                {t("Discard")}
              </button>
            </div>
          </div>
        )}
        {draftNote && !confirmDiscard && (
          <p role="status" className="mb-4 flex flex-wrap items-center gap-x-2 text-sm text-slate-600 dark:text-slate-400">
            {t("Restored the entry you hadn't saved.")}
            <button type="button" onClick={() => { clearDraft(); setAmount(""); setDesc(""); setDate(defaultDate); clientId.current = newClientId(); setDraftNote(false); }}
              className="min-h-11 font-semibold text-slate-900 dark:text-slate-100 underline underline-offset-4">
              {t("Start over")}
            </button>
          </p>
        )}

        {/* direction toggle (only for new entries) */}
        {!isEdit && (
          <div role="group" aria-label={t("Type")} className="relative flex rounded-2xl overflow-hidden mb-5 bg-slate-200/60 dark:bg-slate-800">
            {/* One thumb slides to the chosen side and takes its colour */}
            <span aria-hidden className={`absolute inset-y-0 left-0 w-1/2 rounded-2xl transition-[transform,background-color] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${direction === "INCOME" ? "translate-x-full bg-emerald-700" : "bg-red-600"}`} />
            {(["EXPENSE", "INCOME"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={direction === d}
                onClick={() => { if (direction !== d) haptic("tap"); setDirection(d); }}
                className={`relative flex-1 py-3 text-base font-semibold transition-colors duration-200 ${
                  direction === d ? "text-white" : "text-slate-600 dark:text-slate-400"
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
          {!currencyAfterAmount() && <span aria-hidden className={`text-3xl font-semibold ${isExpense ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>€</span>}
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
            className={`w-full min-w-0 text-4xl font-semibold tabular-nums bg-transparent outline-none text-center ${
              isExpense ? "text-red-700 dark:text-red-300 placeholder-red-300 dark:placeholder-red-900" : "text-emerald-700 dark:text-emerald-300 placeholder-emerald-300 dark:placeholder-emerald-900"
            }`}
          />
          {currencyAfterAmount() && <span aria-hidden className={`text-3xl font-semibold ${isExpense ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>€</span>}
        </div>
        {fieldErrors.amount && (
          <p id={ids.amountErr} role="alert" className="-mt-3 mb-4 text-base text-center text-red-700 dark:text-red-400">{fieldErrors.amount}</p>
        )}

        {/* Account */}
        {wallets.length > 1 && (
          <div className="mb-4">
            <p id={ids.account} className="text-sm font-semibold text-slate-600 dark:text-slate-400 mb-1.5">{t("Account")}</p>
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
          <p id={ids.category} className="text-sm font-semibold text-slate-600 dark:text-slate-400 mb-1.5">{t("Category")}</p>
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
          {canRule && (
            <label className="mt-3 flex items-start gap-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-4 py-3">
              <input type="checkbox" checked={ruleOn} onChange={(e) => setRuleOn(e.target.checked)} className="mt-0.5 w-6 h-6 shrink-0 rounded accent-amber-500" />
              <span className="text-base text-amber-900 dark:text-amber-200">
                ⚡ {t("Make it a rule: description contains \"{pattern}\" → {category}", { pattern: rulePattern, category: ruleCat!.name })}
                <span className="block text-sm text-amber-800/80 dark:text-amber-300/80">{t("Also sorts saved transactions still uncategorized. You can rename it later in the rules.")}</span>
              </span>
            </label>
          )}
        </div>

        {/* Description + Date */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div>
            <label htmlFor={ids.desc} className="text-sm font-semibold text-slate-600 dark:text-slate-400 mb-1.5 block">{t("Description")}</label>
            <input
              id={ids.desc}
              type="text"
              placeholder={t("Optional, e.g. Galp")}
              value={description}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base placeholder-slate-600 dark:placeholder-slate-400 outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          <div>
            <label htmlFor={ids.date} className="text-sm font-semibold text-slate-600 dark:text-slate-400 mb-1.5 block">{t("Date")}</label>
            <input
              id={ids.date}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>

        {/* Invoice PDFs in the user's Google Drive (existing transactions only) */}
        {isEdit && tx && <div className="mb-4"><AttachmentsPanel transactionId={tx.id} variant="sheet" /></div>}

        {/* Part of a debt — saved at once, like the invoices */}
        {isEdit && tx && !hideDebt && (
          <div className="mb-4">
            <DebtLinkPanel transactionId={tx.id} amount={tx.amount} linked={debt} variant="sheet" onChange={(d) => { setDebt(d); onChanged?.(); }} />
          </div>
        )}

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
          className="w-full min-h-12 py-3 rounded-xl bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-[17px] transition-colors disabled:opacity-50"
        >
          {saving ? t("Saving…")
            : isEdit ? t("Save Changes")
            // Naming the category at the moment of saving makes the choice visible, even under the keyboard
            : selectedCat ? (isExpense ? t("Add expense to {category}", { category: selectedCat.name }) : t("Add income to {category}", { category: selectedCat.name }))
            : isExpense ? t("Add Expense") : t("Add Income")}
        </button>
        {isEdit && onDelete && (
          <button type="button" onClick={() => close(onDelete)} disabled={saving}
            className="mt-2 w-full min-h-11 rounded-xl text-base font-semibold text-red-700 dark:text-red-400 active:bg-red-50 dark:active:bg-red-950/40 disabled:opacity-50">
            {t("Delete transaction")}
          </button>
        )}
      </div>
    </>
  );
}
