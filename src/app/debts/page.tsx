"use client";

import { useCallback, useEffect, useState } from "react";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { IconButton } from "@/components/vehicles/shared";
import TransactionModal, { type TransactionFormData } from "@/components/transactions/TransactionModal";
import { balanceAfterLink, directionFor, isSettled, nextRole, type CountingRole, type DebtEntry, type DebtKind, type DebtRole, type DebtSummary, type LinkPurpose } from "@/lib/debts";
import { formatMoney } from "@/lib/money";

import { confirmDialog, noticeDialog } from "@/components/ConfirmDialog";
import MoreMenu from "@/components/MoreMenu";
import { noDoubleClickSelect, useDoubleTap } from "@/hooks/useDoubleTap";
import Icon from "@/components/Icon";
import DebtAmountInput, { allocationError, typedAmount } from "@/components/debts/DebtAmountInput";
import LinkPurposePicker from "@/components/debts/LinkPurposePicker";
interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }
interface Wallet { id: string; name: string; icon: string; isDefault: boolean }
interface Candidate {
  id: string; date: string; description: string | null; amount: number; direction: "INCOME" | "EXPENSE";
  category: string; wallet: { name: string; icon: string } | null; otherDebt: string | null; suggestedRole: DebtRole;
}

const eur = (n: number) => formatMoney(n);
const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const inputCls = "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";
const cardCls = "bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm";
const btnCls = "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50";
const ghostCls = "px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50";
const NEW_CATEGORY = "__new__";

/** Wording of each action depends on who owes whom. */
function actionLabels(kind: DebtKind) {
  return kind === "I_OWE"
    ? { DECREASE: "I paid", INCREASE: "I borrowed more", decreasedLabel: "Paid", increasedLabel: "Borrowed" }
    : { DECREASE: "I received", INCREASE: "I lent more", decreasedLabel: "Received", increasedLabel: "Lent" };
}

/** Icon, colours and label of a linked transaction's role in the history */
const roleIcon = (r: DebtRole) => (r === "DECREASE" ? "↓" : r === "INCREASE" ? "↑" : "📎");
const roleTone = (r: DebtRole) => r === "DECREASE" ? "bg-emerald-50 text-emerald-700 dark:text-emerald-400 dark:bg-emerald-950/40"
  : r === "INCREASE" ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400";
const roleLabel = (l: { decreasedLabel: string; increasedLabel: string }, r: DebtRole) =>
  r === "DECREASE" ? l.decreasedLabel : r === "INCREASE" ? l.increasedLabel : "Proof only";

// ── new debt ────────────────────────────────────────────────────────────────

function NewDebtForm({ onCreated, onCancel }: { onCreated: () => void; onCancel?: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<DebtKind>("I_OWE");
  const [initial, setInitial] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch("/api/debts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, kind, initialAmount: initial || 0, notes }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      setName(""); setInitial(""); setNotes("");
      onCreated();
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className={`${cardCls} p-5 space-y-4`}>
      <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("New debt")}</h2>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 max-w-md">
        {(["I_OWE", "OWED_TO_ME"] as DebtKind[]).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)}
            className={`py-2 rounded-lg text-sm font-semibold transition-colors ${kind === k ? "bg-white dark:bg-slate-900 shadow-sm " + (k === "I_OWE" ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400") : "text-slate-500"}`}>
            {k === "I_OWE" ? t("I owe") : t("Owed to me")}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-3">
        <div>
          <label htmlFor="debt-name" className={labelCls}>{kind === "I_OWE" ? t("Who do you owe?") : t("Who owes you?")}</label>
          <input id="debt-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "I_OWE" ? t("e.g. Bank X, credit card, Ana") : t("e.g. João")} className={inputCls} />
        </div>
        <div>
          <label htmlFor="debt-initial" className={labelCls}>{t("Amount owed today (€)")}</label>
          <input id="debt-initial" inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="0,00" className={inputCls} />
        </div>
      </div>
      <div>
        <label htmlFor="debt-notes" className={labelCls}>{t("Notes (optional)")}</label>
        <input id="debt-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Rate, due date, contract…")} className={inputCls} />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("Leave the amount at 0 if the debt starts now — then record the loan below as the first movement.")}</p>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || !name.trim()} className={btnCls}>{saving ? t("Saving…") : t("Create")}</button>
        {onCancel && <button type="button" onClick={onCancel} className={ghostCls}>{t("Cancel")}</button>}
      </div>
    </form>
  );
}

// ── record a movement (creates the transaction) ─────────────────────────────

function EntryForm({ debt, role, categories, wallets, onCategoryCreated, onDone, onCancel }: {
  debt: DebtSummary; role: CountingRole; categories: Category[]; wallets: Wallet[];
  onCategoryCreated: (c: Category) => void; onDone: () => void; onCancel: () => void;
}) {
  const { t } = useI18n();
  const direction = directionFor(debt.kind, role);
  const cats = categories.filter((c) => categoryFits(c, direction) && c.name !== "Transfer");
  const guess = cats.find((c) => /d[ií]vid|debt|empr[eé]st|loan|cr[eé]dit|presta/i.test(c.name));
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState(guess?.id ?? (cats.length ? cats[0].id : NEW_CATEGORY));
  const [walletId, setWalletId] = useState(wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labels = actionLabels(debt.kind);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      let cat = categoryId;
      if (cat === NEW_CATEGORY) {
        const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: direction === "EXPENSE" ? t("Debt payments") : t("Loans received"), direction }) });
        if (!res.ok) { setError(t("Failed to create category — name may already exist.")); return; }
        const c: Category = await res.json();
        onCategoryCreated(c); cat = c.id;
      }
      const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/entries`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, amount, date, description, categoryId: cat, walletId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      onDone();
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/10 p-4 space-y-3">
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t(labels[role])}</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label htmlFor="de-amount" className={labelCls}>{t("Amount (€)")}</label>
          <input id="de-amount" required autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className={inputCls} />
        </div>
        <div>
          <label htmlFor="de-date" className={labelCls}>{t("Date")}</label>
          <input id="de-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="de-wallet" className={labelCls}>{t("Account")}</label>
          <select id="de-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} className={inputCls}>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="de-cat" className={labelCls}>{direction === "EXPENSE" ? t("Expense category") : t("Income category")}</label>
          <select id="de-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputCls}>
            <option value={NEW_CATEGORY}>+ {t("New category:")} {direction === "EXPENSE" ? t("Debt payments") : t("Loans received")}</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="de-desc" className={labelCls}>{t("Description (optional)")}</label>
        <input id="de-desc" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={`${role === "DECREASE" ? "↓" : "↑"} ${debt.name}`} className={inputCls} />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{t(direction === "EXPENSE" ? "Creates an expense in Transactions, linked to this debt." : "Creates an income in Transactions, linked to this debt.")}</p>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || !amount.trim()} className={btnCls}>{saving ? t("Saving…") : t("Save")}</button>
        <button type="button" onClick={onCancel} className={ghostCls}>{t("Cancel")}</button>
      </div>
    </form>
  );
}

// ── link existing transactions ──────────────────────────────────────────────

function LinkPanel({ debt, onDone, onCancel }: { debt: DebtSummary; onDone: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState(debt.name);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<Candidate[] | null>(null);
  /** Picked transactions and what each one does to the debt — null until the user chooses (never preselected) */
  const [picked, setPicked] = useState<Map<string, LinkPurpose | null>>(new Map());
  /** Part of each picked transaction that goes to the debt; empty = all of it */
  const [amounts, setAmounts] = useState<Map<string, string>>(new Map());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invalid = rows?.some((r) => picked.get(r.id) !== "EVIDENCE" && picked.has(r.id) && allocationError(amounts.get(r.id) ?? "", r.amount)) ?? false;
  const undecided = [...picked.values()].some((p) => p === null);
  /** Part of a candidate that would count toward the debt */
  const share = (r: Candidate) => { const v = typedAmount(amounts.get(r.id) ?? ""); return v === null || Number.isNaN(v) ? r.amount : v; };
  const after = !undecided && picked.size > 0 && rows
    ? balanceAfterLink(debt, rows.filter((r) => picked.has(r.id)).map((r) => ({ purpose: picked.get(r.id)!, amount: share(r) })))
    : null;

  const search = useCallback(async () => {
    const sp = new URLSearchParams({ q, ...(from ? { from } : {}), ...(to ? { to } : {}) });
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link?${sp}`);
    setRows(res.ok ? await res.json() : []);
  }, [debt.id, q, from, to]);

  useEffect(() => { void search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function link() {
    setSaving(true); setError(null);
    try {
      // One request: every link is checked before any is written
      const transactionIds = [...picked.keys()];
      const purposes = Object.fromEntries(picked);
      const partial = Object.fromEntries(transactionIds.filter((id) => picked.get(id) !== "EVIDENCE" && amounts.get(id)?.trim()).map((id) => [id, amounts.get(id)]));
      const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionIds, purposes, amounts: partial }) });
      if (!res.ok) { setError(t((await res.json().catch(() => ({}))).error ?? "Could not link.")); return; }
      onDone();
    } finally { setSaving(false); }
  }

  return (
    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/10 p-4 space-y-3">
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("Link existing transactions")}</p>
      <form onSubmit={(e) => { e.preventDefault(); void search(); }} className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_auto] gap-2 items-end">
        <div>
          <label htmlFor="ln-q" className={labelCls}>{t("Description contains")}</label>
          <input id="ln-q" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="ln-from" className={labelCls}>{t("From")}</label>
          <input id="ln-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="ln-to" className={labelCls}>{t("To")}</label>
          <input id="ln-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        </div>
        <button type="submit" className={ghostCls}>{t("Search")}</button>
      </form>
      {rows === null ? <p className="text-xs text-slate-500 dark:text-slate-400">{t("Loading…")}</p> : rows.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">{t("No transactions found. Try another description or clear it.")}</p>
      ) : (
        <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {rows.map((r) => {
            const isPicked = picked.has(r.id);
            const purpose = picked.get(r.id) ?? null;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <input type="checkbox" checked={isPicked} aria-label={r.description || r.category} className="w-5 h-5 accent-emerald-500 shrink-0"
                  onChange={(e) => setPicked((m) => { const n = new Map(m); if (e.target.checked) n.set(r.id, null); else n.delete(r.id); return n; })} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-700 dark:text-slate-200 truncate">{r.description || r.category}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{day(r.date)} · {r.category}{r.wallet ? ` · ${r.wallet.icon} ${r.wallet.name}` : ""}{r.otherDebt ? ` · ${t("now in \"{0}\"", { 0: r.otherDebt })}` : ""}</p>
                </div>
                <span className={`text-sm font-semibold tabular-nums shrink-0 ${r.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-700 dark:text-slate-200"}`}>
                  {r.direction === "INCOME" ? "+" : "−"}{eur(r.amount)}
                </span>
                {isPicked && (
                  <div className="basis-full pl-8 grid gap-3 sm:grid-cols-[3fr_2fr] items-start">
                    <LinkPurposePicker id={`ln-p-${r.id}`} debt={debt} amount={share(r)} value={purpose}
                      onChange={(p) => setPicked((m) => new Map(m).set(r.id, p))} />
                    {purpose && purpose !== "EVIDENCE" && (
                      <DebtAmountInput id={`ln-amt-${r.id}`} total={r.amount} value={amounts.get(r.id) ?? ""}
                        onChange={(v) => setAmounts((m) => new Map(m).set(r.id, v))} />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {after !== null && (
        <p className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
          {t("Balance after linking: {before} → {after}", { before: eur(debt.remaining), after: eur(after) })}
        </p>
      )}
      {undecided && <p className="text-sm text-amber-700 dark:text-amber-400">{t("Choose what each transaction does to the debt.")}</p>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button onClick={() => void link()} disabled={saving || picked.size === 0 || invalid || undecided} className={btnCls}>{saving ? t("Saving…") : t("Link {n}", { n: picked.size })}</button>
        <button onClick={onCancel} className={ghostCls}>{t("Cancel")}</button>
      </div>
    </div>
  );
}

// ── one debt (card + expanded detail) ───────────────────────────────────────

function DebtCard({ debt, open, onToggle, onTap, selecting, selected, categories, wallets, onCategoryCreated, onChanged }: {
  debt: DebtSummary; open: boolean; onToggle: () => void; onTap: () => void; selecting: boolean; selected: boolean; categories: Category[]; wallets: Wallet[];
  onCategoryCreated: (c: Category) => void; onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [entries, setEntries] = useState<DebtEntry[] | null>(null);
  const [panel, setPanel] = useState<null | CountingRole | "link" | "edit">(null);
  const [editTx, setEditTx] = useState<TransactionFormData | null>(null);
  /** Entry whose debt amount is being changed, and the typed value */
  const [alloc, setAlloc] = useState<{ id: string; value: string; error?: string } | null>(null);
  /** The starting amount (typed by hand) being changed from the history, and the typed value */
  const [startAmt, setStartAmt] = useState<{ value: string; error?: string } | null>(null);
  const [editName, setEditName] = useState(debt.name);
  const [editInitial, setEditInitial] = useState(String(debt.initialAmount));
  const [editNotes, setEditNotes] = useState(debt.notes ?? "");
  const labels = actionLabels(debt.kind);
  const total = debt.initialAmount + debt.increased;
  const progress = total > 0 ? Math.min(100, (debt.decreased / total) * 100) : 0;
  const settled = isSettled(debt);
  const owe = debt.kind === "I_OWE";

  const loadEntries = useCallback(async () => {
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`);
    if (res.ok) setEntries((await res.json()).entries);
  }, [debt.id]);
  useEffect(() => { if (open) void loadEntries(); }, [open, loadEntries]);

  async function refresh() { setPanel(null); await Promise.all([loadEntries(), onChanged()]); }

  async function unlink(id: string) {
    if (!(await confirmDialog(t("Remove this transaction from the debt? It stays in Transactions.")))) return;
    await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link?transactionId=${encodeURIComponent(id)}`, { method: "DELETE" });
    await refresh();
  }
  /** The starting amount is a manual entry: it is edited and removed from the history like the linked transactions. */
  async function saveStartingAmount() {
    if (!startAmt) return;
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initialAmount: startAmt.value.trim() || 0 }) });
    if (!res.ok) { setStartAmt({ ...startAmt, error: t((await res.json().catch(() => ({}))).error ?? "Could not save.") }); return; }
    setStartAmt(null);
    await refresh();
  }
  async function removeStartingAmount() {
    if (!(await confirmDialog(t("Remove the starting amount of {amount}? No transaction is deleted.", { amount: eur(debt.initialAmount) })))) return;
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initialAmount: 0 }) });
    if (!res.ok) { void noticeDialog(t((await res.json().catch(() => ({}))).error ?? "Could not save.")); return; }
    setStartAmt(null);
    await refresh();
  }
  async function saveAllocation(e: DebtEntry) {
    if (!alloc) return;
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: e.id, amount: alloc.value.trim() || null }) });
    if (!res.ok) { setAlloc({ ...alloc, error: t((await res.json().catch(() => ({}))).error ?? "Could not save.") }); return; }
    setAlloc(null);
    await refresh();
  }
  async function flip(e: DebtEntry) {
    await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: e.id, role: nextRole(e.role) }) });
    await refresh();
  }
  async function saveEdit(ev: React.FormEvent) {
    ev.preventDefault();
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: editName, initialAmount: editInitial || 0, notes: editNotes }) });
    if (res.ok) await refresh();
    else void noticeDialog(t((await res.json().catch(() => ({}))).error ?? "Unknown error"));
  }
  async function del() {
    if (!(await confirmDialog(t("Delete the debt \"{name}\"? Its transactions stay in Transactions, only unlinked.", { name: debt.name })))) return;
    await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "DELETE" });
    await onChanged();
  }
  function startEdit() {
    setEditName(debt.name); setEditInitial(String(debt.initialAmount)); setEditNotes(debt.notes ?? "");
    if (!open) onToggle();
    setPanel("edit");
  }

  return (
    <>
    <div className={`${cardCls} ${selected ? "ring-2 ring-red-500 bg-red-50 dark:bg-red-950/30" : ""} ${settled && !selected ? "opacity-75" : ""}`}>
      <div className="relative">
      <button onClick={onTap} onMouseDown={noDoubleClickSelect} aria-expanded={selecting ? undefined : open} aria-pressed={selecting ? selected : undefined}
        title={selecting ? undefined : t("Double-click to select")}
        className={`w-full text-left pl-5 pr-14 py-4 select-none ${open ? "rounded-t-xl" : "rounded-xl"} ${selected ? "" : "hover:bg-slate-50 dark:hover:bg-slate-800/40"} transition-colors`}>
        <div className="flex items-start justify-between gap-4">
          {selecting && (
            <span aria-hidden className={`mt-0.5 w-5 h-5 shrink-0 rounded border-2 flex items-center justify-center ${selected ? "bg-red-600 border-red-600" : "border-slate-300 dark:border-slate-600"}`}>
              {selected && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-slate-800 dark:text-slate-100 truncate">{debt.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {settled ? `✓ ${t("Settled")}` : debt.lastActivity ? t("Last movement {date}", { date: day(debt.lastActivity) }) : t("No movements yet")}
              {debt.notes ? ` · ${debt.notes}` : ""}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">{owe ? t("Still to pay") : t("Still to receive")}</p>
            <p className={`text-xl font-semibold tabular-nums ${settled ? "text-slate-500" : owe ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>{eur(Math.max(0, debt.remaining))}</p>
          </div>
        </div>
        {total > 0 && (
          <div className="mt-3">
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full mm-progress bg-slate-500 dark:bg-slate-400" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t(labels.decreasedLabel)} {eur(debt.decreased)} {t("of")} {eur(total)} · {Math.round(progress)}%
              {debt.remaining < -0.005 && <span className="text-amber-600"> · {t("{amount} more than owed", { amount: eur(-debt.remaining) })}</span>}
            </p>
          </div>
        )}
      </button>
      {/* Edit / delete the debt itself: secondary actions, kept at the top next to the name */}
      <div className="absolute top-3 right-3">
        <MoreMenu label={t("Debt options")} items={[
          { label: t("Edit debt"), onSelect: startEdit },
          { label: t("Delete debt"), onSelect: () => void del(), danger: true },
        ]} />
      </div>
      </div>

      {open && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-5 py-4 space-y-4">
          {panel === "edit" && (
            <form onSubmit={saveEdit} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-3">
              <p className="sm:col-span-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t("Edit debt")}</p>
              <div>
                <label htmlFor={`ed-n-${debt.id}`} className={labelCls}>{t("Name")}</label>
                <input id={`ed-n-${debt.id}`} required maxLength={80} value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor={`ed-i-${debt.id}`} className={labelCls}>{t("Amount owed when you started (€)")}</label>
                <input id={`ed-i-${debt.id}`} inputMode="decimal" value={editInitial} onChange={(e) => setEditInitial(e.target.value)} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={`ed-o-${debt.id}`} className={labelCls}>{t("Notes (optional)")}</label>
                <input id={`ed-o-${debt.id}`} maxLength={500} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className={inputCls} />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" className={btnCls}>{t("Save")}</button>
                <button type="button" onClick={() => setPanel(null)} className={ghostCls}>{t("Cancel")}</button>
              </div>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setPanel(panel === "DECREASE" ? null : "DECREASE")} className={btnCls}>↓ {t(labels.DECREASE)}</button>
            <button onClick={() => setPanel(panel === "INCREASE" ? null : "INCREASE")} className={ghostCls}>↑ {t(labels.INCREASE)}</button>
            <button onClick={() => setPanel(panel === "link" ? null : "link")} className={ghostCls}>🔗 {t("Link existing transactions")}</button>
          </div>

          {(panel === "DECREASE" || panel === "INCREASE") && (
            <EntryForm key={panel} debt={debt} role={panel} categories={categories} wallets={wallets} onCategoryCreated={onCategoryCreated}
              onDone={() => void refresh()} onCancel={() => setPanel(null)} />
          )}
          {panel === "link" && <LinkPanel debt={debt} onDone={() => void refresh()} onCancel={() => setPanel(null)} />}

          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">{t("History")}</p>
            {entries === null ? <p className="text-xs text-slate-500 dark:text-slate-400">{t("Loading…")}</p> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {entries.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">
                    <button onClick={() => void flip(e)} title={t("Click to change: pays down, increases or proof only")}
                      className={`w-9 h-9 rounded-lg flex items-center justify-center text-base font-semibold shrink-0 ${roleTone(e.role)}`}>
                      {roleIcon(e.role)}
                    </button>
                    <div className="flex-1 min-w-0">
                      <p className="text-slate-700 dark:text-slate-200 truncate">{e.description || e.category}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{day(e.date)} · {t("Linked transaction")} · {t(roleLabel(labels, e.role))} · {e.category}{e.wallet ? ` · ${e.wallet.icon} ${e.wallet.name}` : ""}</p>
                    </div>
                    {e.role === "EVIDENCE" ? (
                      <span className="text-right px-1" title={t("Proof only: doesn't change the balance")}>
                        <span className="block tabular-nums text-slate-400 dark:text-slate-500 line-through decoration-slate-300 dark:decoration-slate-600">{eur(e.transactionAmount)}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{t("not counted")}</span>
                      </span>
                    ) : (
                    <button type="button" onClick={() => setAlloc(alloc?.id === e.id ? null : { id: e.id, value: e.partial ? String(e.amount).replace(".", ",") : "" })}
                      title={t("Change the amount that counts toward the debt")} className="text-right rounded-md px-1 hover:bg-slate-100 dark:hover:bg-slate-800">
                      <span className="block tabular-nums font-semibold text-slate-700 dark:text-slate-200">{e.role === "DECREASE" ? "−" : "+"}{eur(e.amount)}</span>
                      {e.partial && <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">{t("of {total}", { total: eur(e.transactionAmount) })}</span>}
                    </button>
                    )}
                    <IconButton kind="edit" label={t("Edit transaction")} onClick={() => setEditTx({
                      id: e.id, direction: e.direction, amount: String(e.transactionAmount), categoryId: e.categoryId, typeId: e.typeId ?? "",
                      description: e.description ?? "", occurredAt: e.date.slice(0, 10), recurrence: "", walletId: e.walletId ?? "",
                    })} />
                    <IconButton kind="delete" label={t("Remove from debt")} onClick={() => void unlink(e.id)} />
                    {alloc?.id === e.id && (
                      <form onSubmit={(ev) => { ev.preventDefault(); void saveAllocation(e); }} className="basis-full pl-12 flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-48 max-w-sm">
                          <DebtAmountInput id={`alloc-${e.id}`} autoFocus total={e.transactionAmount} value={alloc.value}
                            onChange={(v) => setAlloc({ id: e.id, value: v })} />
                        </div>
                        <button type="submit" disabled={!!allocationError(alloc.value, e.transactionAmount)} className={btnCls}>{t("Save")}</button>
                        <button type="button" onClick={() => setAlloc(null)} className={ghostCls}>{t("Cancel")}</button>
                        {alloc.error && <p role="alert" className="basis-full text-sm text-red-600 dark:text-red-400">{alloc.error}</p>}
                      </form>
                    )}
                  </li>
                ))}
                {debt.initialAmount > 0 && (
                  <li className="flex flex-wrap items-center gap-3 py-2">
                    <span className="w-9 h-9 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">•</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-slate-700 dark:text-slate-200 truncate">{t("Starting amount")}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{day(debt.createdAt)} · {t("Manual entry")}</p>
                    </div>
                    <span className="px-1 tabular-nums font-semibold text-slate-700 dark:text-slate-200">+{eur(debt.initialAmount)}</span>
                    <IconButton kind="edit" label={t("Edit starting amount")}
                      onClick={() => setStartAmt(startAmt ? null : { value: String(debt.initialAmount).replace(".", ",") })} />
                    <IconButton kind="delete" label={t("Remove starting amount")} onClick={() => void removeStartingAmount()} />
                    {startAmt && (
                      <form onSubmit={(ev) => { ev.preventDefault(); void saveStartingAmount(); }} className="basis-full pl-12 flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-48 max-w-sm">
                          <label htmlFor={`start-${debt.id}`} className={labelCls}>{t("Amount owed when you started (€)")}</label>
                          <input id={`start-${debt.id}`} autoFocus inputMode="decimal" value={startAmt.value}
                            onChange={(ev) => setStartAmt({ value: ev.target.value })} className={inputCls} />
                        </div>
                        <button type="submit" className={btnCls}>{t("Save")}</button>
                        <button type="button" onClick={() => setStartAmt(null)} className={ghostCls}>{t("Cancel")}</button>
                        {startAmt.error && <p role="alert" className="basis-full text-sm text-red-600 dark:text-red-400">{startAmt.error}</p>}
                      </form>
                    )}
                  </li>
                )}
                {entries.length === 0 && debt.initialAmount === 0 && <li className="py-4 text-center text-slate-500 dark:text-slate-400">{t("No movements yet")}</li>}
              </ul>
            )}
          </div>

        </div>
      )}
    </div>
    {/* Outside the card: a settled (faded) card would fade the dialog too */}
    <TransactionModal open={!!editTx} initial={editTx} onClose={() => setEditTx(null)} onSaved={() => void refresh()} />
    </>
  );
}

// ── page ────────────────────────────────────────────────────────────────────

export default function DebtsPage() {
  const { t } = useI18n();
  const [debts, setDebts] = useState<DebtSummary[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const tap = useDoubleTap();
  const selecting = selected.size > 0;

  const load = useCallback(async () => {
    const res = await fetch("/api/debts");
    if (res.ok) setDebts(await res.json());
  }, []);
  useEffect(() => {
    void load();
    fetch("/api/category").then((r) => (r.ok ? r.json() : [])).then(setCategories).catch(() => {});
    fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })).then((d) => setWallets(d.wallets ?? [])).catch(() => {});
  }, [load]);

  const active = (debts ?? []).filter((d) => !isSettled(d));
  const settled = (debts ?? []).filter(isSettled);
  const iOwe = active.filter((d) => d.kind === "I_OWE").reduce((s, d) => s + d.remaining, 0);
  const owedToMe = active.filter((d) => d.kind === "OWED_TO_ME").reduce((s, d) => s + d.remaining, 0);

  const visible = [...active, ...(showSettled ? settled : [])];
  const allSelected = visible.length > 0 && visible.every((d) => selected.has(d.id));

  function toggleSelected(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  async function deleteSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    const msg = ids.length === 1
      ? t("Delete the debt \"{name}\"? Its transactions stay in Transactions, only unlinked.", { name: debts?.find((d) => d.id === ids[0])?.name ?? "" })
      : t("Delete {n} debts? Their transactions stay in Transactions, only unlinked.", { n: ids.length });
    if (!(await confirmDialog(msg))) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/debts", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
      if (res.ok) setSelected(new Set());
      await load();
    } finally { setDeleting(false); }
  }

  const card = (d: DebtSummary) => (
    <DebtCard key={d.id} debt={d} open={openId === d.id} onToggle={() => setOpenId(openId === d.id ? null : d.id)}
      selecting={selecting} selected={selected.has(d.id)}
      onTap={() => (selecting ? toggleSelected(d.id) : tap(d.id, () => setOpenId((o) => (o === d.id ? null : d.id)), () => toggleSelected(d.id)))}
      categories={categories} wallets={wallets} onCategoryCreated={(c) => setCategories((cs) => [...cs, c])} onChanged={load} />
  );

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("nav.debts")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("What you owe and what others owe you — linked to your transactions.")}</p>
        </div>
        <button onClick={() => setShowNew((v) => !v)} className={ghostCls}>+ {t("New debt")}</button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className={`${cardCls} px-5 py-4`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t("I owe")}</p>
          <p className="text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400">{eur(iOwe)}</p>
        </div>
        <div className={`${cardCls} px-5 py-4`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t("Owed to me")}</p>
          <p className="text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{eur(owedToMe)}</p>
        </div>
      </div>

      {(showNew || debts?.length === 0) && <NewDebtForm onCreated={() => { setShowNew(false); void load(); }} onCancel={debts?.length ? () => setShowNew(false) : undefined} />}

      {selecting && (
        <div className={`${cardCls} sticky top-4 z-10 flex items-center justify-between gap-3 flex-wrap px-4 py-3`}>
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("{n} selected", { n: selected.size })}</span>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelected(allSelected ? new Set() : new Set(visible.map((d) => d.id)))} className={ghostCls}>
              {allSelected ? t("None") : t("Select all")}
            </button>
            <button onClick={() => setSelected(new Set())} className={ghostCls}>{t("Cancel")}</button>
            <button onClick={() => void deleteSelected()} disabled={deleting}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50">
              <Icon name="trash" className="mr-1.5 -mt-0.5" />{deleting ? t("Deleting…") : `${t("Delete")} ${selected.size}`}
            </button>
          </div>
        </div>
      )}

      {debts === null ? <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p> : (
        <>
          {(["I_OWE", "OWED_TO_ME"] as DebtKind[]).map((k) => {
            const list = active.filter((d) => d.kind === k);
            if (list.length === 0) return null;
            return (
              <section key={k} className="space-y-3">
                <h2 className="text-sm font-semibold text-slate-600 dark:text-slate-300">{k === "I_OWE" ? t("I owe") : t("Owed to me")}</h2>
                {list.map(card)}
              </section>
            );
          })}
          {settled.length > 0 && (
            <section className="space-y-3">
              <button onClick={() => setShowSettled((v) => !v)} className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                {showSettled ? "▾" : "▸"} {t("Settled")} ({settled.length})
              </button>
              {showSettled && settled.map(card)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
