"use client";

import { useEffect, useRef, useState } from "react";
import AttachmentsPanel from "@/components/transactions/AttachmentsPanel";
import DebtLinkPanel, { type LinkedDebt } from "@/components/transactions/DebtLinkPanel";
import { categoryFits, isUncategorizedName } from "@/lib/categories";
import { createQuickRule, quickRulePattern, ruleAlreadyThere } from "@/lib/quickRule";

import { useI18n } from "@/components/I18nProvider";
import BackToClose from "@/components/BackToClose";
import Icon from "@/components/Icon";
interface Category {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE" | "BOTH";
  archivedAt?: string | null;
}

interface TxType {
  id: string;
  name: string;
  appliesTo: "INCOME" | "EXPENSE" | "BOTH";
}

export interface TransactionFormData {
  id?: string;
  direction: "INCOME" | "EXPENSE";
  amount: string;
  categoryId: string;
  typeId: string;
  description: string;
  occurredAt: string;
  recurrence: "" | "WEEKLY" | "MONTHLY" | "YEARLY";
  walletId?: string;
  /** Debt it's linked to (shown and changed in the modal; saved at once, not with the form) */
  debt?: LinkedDebt | null;
}

interface Wallet {
  id: string;
  name: string;
  icon: string;
  isDefault: boolean;
}

interface Props {
  open: boolean;
  initial?: TransactionFormData | null;
  onClose: () => void;
  onSaved: () => void;
  /** Hide the debt section (e.g. when opened from the debts page itself) */
  hideDebt?: boolean;
}

const emptyForm = (): TransactionFormData => ({
  direction: "EXPENSE",
  amount: "",
  categoryId: "",
  typeId: "",
  description: "",
  occurredAt: new Date().toISOString().slice(0, 10),
  recurrence: "",
  walletId: "",
});

export default function TransactionModal({ open, initial, onClose, onSaved, hideDebt }: Props) {
  const { t } = useI18n();
  const [form, setForm] = useState<TransactionFormData>(emptyForm());
  const [categories, setCategories] = useState<Category[]>([]);
  const [types, setTypes] = useState<TxType[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const firstInput = useRef<HTMLInputElement>(null);
  const [newCatName, setNewCatName] = useState("");
  const [addingCat, setAddingCat] = useState(false);
  const [catError, setCatError] = useState("");
  const [showNewCat, setShowNewCat] = useState(false);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [rules, setRules] = useState<{ pattern: string; categoryId: string; transferWalletId?: string | null }[]>([]);
  const [ruleOn, setRuleOn] = useState(false);
  const [debt, setDebt] = useState<LinkedDebt | null>(null);

  // Archived ones too, so editing an old transaction still shows its category (it isn't offered otherwise)
  const reloadCategories = () => fetch("/api/category?archived=include").then((r) => r.json()).then((x) => setCategories(Array.isArray(x) ? x : [])).catch(() => {});

  useEffect(() => {
    if (!open) return;
    setForm(initial ?? emptyForm());
    setError("");
    setShowNewCat(false);
    setNewCatName("");
    setCatError("");
    setRuleOn(false);
    setDebt(initial?.debt ?? null);
    reloadCategories();
    fetch("/api/category-rules").then((r) => (r.ok ? r.json() : [])).then((x) => setRules(Array.isArray(x) ? x : [])).catch(() => {});
    fetch("/api/type").then((r) => r.json()).then((x) => setTypes(Array.isArray(x) ? x : [])).catch(() => {});
    fetch("/api/wallets").then((r) => r.json()).then((d) => {
      const list: Wallet[] = d.wallets ?? [];
      setWallets(list);
      // Pre-select default wallet for new transactions
      if (!initial?.walletId) {
        const def = list.find((w) => w.isDefault);
        if (def) setForm((prev) => ({ ...prev, walletId: def.id }));
      }
    });
    setTimeout(() => firstInput.current?.focus(), 50);
  }, [open, initial]);

  async function handleAddCategory() {
    if (!newCatName.trim()) return;
    setAddingCat(true);
    setCatError("");
    const res = await fetch("/api/category", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCatName.trim(), direction: form.direction }),
    });
    const data = await res.json();
    if (!res.ok) { setCatError(data.error ?? "Failed"); setAddingCat(false); return; }
    await reloadCategories();
    setForm((prev) => ({ ...prev, categoryId: data.id }));
    setNewCatName("");
    setShowNewCat(false);
    setAddingCat(false);
  }

  const filteredCategories = categories.filter((c) => categoryFits(c, form.direction) && c.name !== "Transfer"
    && (!c.archivedAt || (c.id === form.categoryId && c.id === initial?.categoryId)));
  const filteredTypes = types.filter(
    (t) => t.appliesTo === "BOTH" || t.appliesTo === form.direction
  );

  // "Make it a rule": offered once a real category is picked for a description that can make a pattern
  const ruleCat = categories.find((c) => c.id === form.categoryId);
  const rulePattern = quickRulePattern(form.description);
  const canRule = !!ruleCat && !!rulePattern && !isUncategorizedName(ruleCat.name)
    && form.categoryId !== initial?.categoryId && !ruleAlreadyThere(rules, rulePattern, form.categoryId);

  function set(field: keyof TransactionFormData, value: string) {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      // Reset categoryId when direction changes if it no longer matches
      if (field === "direction") {
        const valid = categories.some((c) => c.id === prev.categoryId && categoryFits(c, value as "INCOME" | "EXPENSE"));
        if (!valid) next.categoryId = "";
      }
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.amount || !form.categoryId) {
      setError(t("Amount and category are required."));
      return;
    }
    setSaving(true);
    setError("");

    const payload = {
      amount: parseFloat(form.amount),
      direction: form.direction,
      categoryId: form.categoryId,
      typeId: form.typeId || null,
      description: form.description || null,
      occurredAt: form.occurredAt,
      recurrence: form.recurrence || null,
      walletId: form.walletId || null,
    };

    try {
      const url = form.id ? `/api/transactions/${form.id}` : "/api/transactions";
      const method = form.id ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Request failed");
      // The transaction is saved either way; a failed rule is only reported
      if (canRule && ruleOn) {
        const r = await createQuickRule(rulePattern, form.categoryId);
        if ("error" in r) { setError(t(r.error)); onSaved(); return; }
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("Something went wrong"));
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <BackToClose onClose={onClose} />
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/45" />

      {/* Modal */}
      <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-200 dark:border-slate-700">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            {form.id ? t("Edit Transaction") : t("New Transaction")}
          </h2>
          <button
            onClick={onClose}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Direction toggle */}
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            {(["EXPENSE", "INCOME"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => set("direction", d)}
                className={`flex-1 py-2 text-sm font-medium transition-colors ${
                  form.direction === d
                    ? d === "INCOME"
                      ? "bg-emerald-700 text-white"
                      : "bg-red-600 text-white"
                    : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {d === "INCOME" ? t("Income") : t("Expense")}
              </button>
            ))}
          </div>

          {/* Amount */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t("Amount (€)")}
            </label>
            <input
              ref={firstInput}
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={form.amount}
              onChange={(e) => set("amount", e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
              required
            />
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t("Category")}
            </label>
            <select
              value={form.categoryId}
              onChange={(e) => set("categoryId", e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
              required
            >
              <option value="">{t("Select category…")}</option>
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.archivedAt ? `${c.name} (${t("archived")})` : c.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => { setShowNewCat((v) => !v); setCatError(""); setNewCatName(""); }}
              className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              {form.direction === "INCOME" ? t("New income category") : t("New expense category")}
            </button>

            {showNewCat && (
              <div className="mt-2 flex gap-2">
                <input
                  autoFocus
                  type="text"
                  placeholder={`e.g. ${form.direction === "INCOME" ? "Salary" : "Groceries"}`}
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddCategory(); } }}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  disabled={addingCat || !newCatName.trim()}
                  className="px-3 py-1.5 text-sm rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 transition-colors"
                >
                  {addingCat ? "…" : t("Add")}
                </button>
              </div>
            )}
            {catError && <p className="text-xs text-red-700 dark:text-red-400 mt-1">{catError}</p>}
            {canRule && (
              <label className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                <input type="checkbox" checked={ruleOn} onChange={(e) => setRuleOn(e.target.checked)} className="mt-0.5 accent-amber-600" />
                <span>
                  ⚡ {t("Make it a rule: description contains \"{pattern}\" → {category}", { pattern: rulePattern, category: ruleCat!.name })}
                  <span className="block text-amber-800/80 dark:text-amber-300/80">{t("Also sorts saved transactions still uncategorized. You can rename it later in the rules.")}</span>
                </span>
              </label>
            )}
          </div>

          {/* Type (optional) */}
          {filteredTypes.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t("Type")}{" "}<span className="text-slate-500 dark:text-slate-400 font-normal">{t("(optional)")}</span>
              </label>
              <select
                value={form.typeId}
                onChange={(e) => set("typeId", e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
              >
                <option value="">{t("No type")}</option>
                {filteredTypes.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t("Description")}{" "}<span className="text-slate-500 dark:text-slate-400 font-normal">{t("(optional)")}</span>
            </label>
            <input
              type="text"
              placeholder={t("e.g. Supermarket, Netflix…")}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
            />
          </div>

          {/* Date */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t("Date")}
            </label>
            <input
              type="date"
              value={form.occurredAt}
              onChange={(e) => set("occurredAt", e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
              required
            />
          </div>

          {/* Account / Wallet */}
          {wallets.length > 1 && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t("Account")}
              </label>
              <select
                value={form.walletId ?? ""}
                onChange={(e) => set("walletId", e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.icon} {w.name}{w.isDefault ? " " + t("(default)") : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Recurrence */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t("Repeat")}{" "}<span className="text-slate-500 dark:text-slate-400 font-normal">{t("(optional)")}</span>
            </label>
            <div className="flex gap-2 flex-wrap">
              {([["", "Once"], ["WEEKLY", "Weekly"], ["MONTHLY", "Monthly"], ["YEARLY", "Yearly"]] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => set("recurrence", val)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    form.recurrence === val
                      ? "bg-emerald-700 border-emerald-500 text-white"
                      : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            {form.recurrence && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                {t("A new transaction will be created automatically every")}{" "}{form.recurrence.toLowerCase()}{" "}{t("from the selected date.")}
              </p>
            )}
          </div>

          {error && (
            <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {/* Invoice PDFs (kept in the user's Google Drive) — needs a saved transaction */}
          {form.id
            ? <AttachmentsPanel transactionId={form.id} />
            : <p className="text-xs text-slate-500 dark:text-slate-400"><Icon name="paperclip" size={13} className="mr-1 -mt-0.5" />{t("Save the transaction first to attach its invoice.")}</p>}

          {/* Part of a debt — saved at once, like the attachments */}
          {form.id && !hideDebt && (
            <DebtLinkPanel transactionId={form.id} amount={parseFloat(initial?.amount ?? form.amount) || 0} linked={debt}
              onChange={(d) => { setDebt(d); onSaved(); }} />
          )}

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {t("Cancel")}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? t("Saving…") : form.id ? t("Save Changes") : t("Add Transaction")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
