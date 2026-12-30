"use client";

import { amountTone } from "@/lib/amountTone";
import { useCallback, useEffect, useState } from "react";
import { useKeptState } from "@/hooks/useKeptState";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import MobileNav, { MOBILE_NAV_PADDING, barPrimary, barSecondary, barDanger } from "@/components/mobile/MobileNav";
import Sheet, { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import TransactionSheet, { type EditableTransaction } from "@/components/mobile/TransactionSheet";
import { balanceAfterLink, directionFor, isSettled, nextRole, type CountingRole, type DebtEntry, type DebtKind, type DebtRole, type DebtSummary, type LinkPurpose } from "@/lib/debts";
import { formatMoney } from "@/lib/money";

import { confirmDialog, noticeDialog } from "@/components/ConfirmDialog";
import MoreMenu from "@/components/MoreMenu";
import { useDoubleTap } from "@/hooks/useDoubleTap";
import Icon from "@/components/Icon";
import LoadError from "@/components/ui/LoadError";
import DebtAmountInput, { allocationError, typedAmount } from "@/components/debts/DebtAmountInput";
import LinkPurposePicker from "@/components/debts/LinkPurposePicker";
interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }
interface Wallet { id: string; name: string; icon: string; isDefault: boolean }
interface Candidate {
  id: string; date: string; description: string | null; amount: number; direction: "INCOME" | "EXPENSE";
  category: string; wallet: { name: string; icon: string } | null; otherDebt: string | null; suggestedRole: DebtRole;
}

type View =
  | null
  | { type: "new" }
  | { type: "debt"; id: string }
  | { type: "move"; id: string; role: CountingRole }
  | { type: "link"; id: string }
  | { type: "tx"; id: string; tx: EditableTransaction };

const NEW_CATEGORY = "__new__";
const eur = (n: number) => formatMoney(n);
const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function labels(kind: DebtKind) {
  return kind === "I_OWE"
    ? { DECREASE: "I paid", INCREASE: "I borrowed more", decreasedLabel: "Paid", increasedLabel: "Borrowed", left: "Still to pay" }
    : { DECREASE: "I received", INCREASE: "I lent more", decreasedLabel: "Received", increasedLabel: "Lent", left: "Still to receive" };
}

// ── sheets ──────────────────────────────────────────────────────────────────

function NewDebtSheet({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<DebtKind>("I_OWE");
  const [name, setName] = useState("");
  const [initial, setInitial] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch("/api/debts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, kind, initialAmount: initial || 0, notes }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      onCreated();
    } finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={t("New debt")}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/60 dark:bg-slate-800">
          {(["I_OWE", "OWED_TO_ME"] as DebtKind[]).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)}
              className={`h-11 rounded-xl text-base font-semibold ${kind === k ? (k === "I_OWE" ? "bg-red-600 text-white" : "bg-emerald-700 text-white") : "text-slate-500 dark:text-slate-400"}`}>
              {k === "I_OWE" ? t("I owe") : t("Owed to me")}
            </button>
          ))}
        </div>
        <div>
          <label htmlFor="m-debt-name" className={sheetLabelCls}>{kind === "I_OWE" ? t("Who do you owe?") : t("Who owes you?")}</label>
          <input id="m-debt-name" required maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)}
            placeholder={kind === "I_OWE" ? t("e.g. Bank X, credit card, Ana") : t("e.g. João")} className={`${sheetInputCls} text-lg`} />
        </div>
        <div>
          <label htmlFor="m-debt-initial" className={sheetLabelCls}>{t("Amount owed today (€)")}</label>
          <input id="m-debt-initial" inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="0,00" className={`${sheetInputCls} text-lg tabular-nums`} />
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">{t("Leave the amount at 0 if the debt starts now — then record the loan below as the first movement.")}</p>
        </div>
        <div>
          <label htmlFor="m-debt-notes" className={sheetLabelCls}>{t("Notes (optional)")}</label>
          <input id="m-debt-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Rate, due date, contract…")} className={sheetInputCls} />
        </div>
        {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !name.trim()} className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : t("Create")}
        </button>
      </form>
    </Sheet>
  );
}

function MoveSheet({ debt, role, categories, wallets, onCategoryCreated, onClose, onSaved }: {
  debt: DebtSummary; role: CountingRole; categories: Category[]; wallets: Wallet[];
  onCategoryCreated: (c: Category) => void; onClose: () => void; onSaved: () => void;
}) {
  const { t } = useI18n();
  const direction = directionFor(debt.kind, role);
  const cats = categories.filter((c) => categoryFits(c, direction) && c.name !== "Transfer");
  const guess = cats.find((c) => /d[ií]vid|debt|empr[eé]st|loan|cr[eé]dit|presta/i.test(c.name));
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [walletId, setWalletId] = useState(wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(guess?.id ?? NEW_CATEGORY);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const l = labels(debt.kind);
  const newCatName = direction === "EXPENSE" ? t("Debt payments") : t("Loans received");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      let cat = categoryId;
      if (cat === NEW_CATEGORY) {
        const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: newCatName, direction }) });
        if (!res.ok) { setError(t("Failed to create category — name may already exist.")); return; }
        const c: Category = await res.json(); onCategoryCreated(c); cat = c.id;
      }
      const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/entries`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, amount, date, description, categoryId: cat, walletId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      onSaved();
    } finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={`${role === "DECREASE" ? "↓" : "↑"} ${t(l[role])} · ${debt.name}`}>
      <form onSubmit={save} className="space-y-4">
        <div className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl ${role === "DECREASE" ? "bg-emerald-50 dark:bg-emerald-950/40" : "bg-amber-50 dark:bg-amber-950/40"}`}>
          <span className={`text-3xl font-semibold ${role === "DECREASE" ? "text-emerald-700 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>€</span>
          <input required autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00"
            className={`w-full text-4xl font-semibold bg-transparent outline-none text-center tabular-nums ${role === "DECREASE" ? "text-emerald-700 dark:text-emerald-300 placeholder-emerald-300 dark:placeholder-emerald-900" : "text-amber-700 dark:text-amber-300 placeholder-amber-300 dark:placeholder-amber-900"}`} />
        </div>
        {wallets.length > 1 && (
          <div>
            <span className={sheetLabelCls}>{t("Account")}</span>
            <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 no-scrollbar">
              {wallets.map((w) => (
                <button key={w.id} type="button" onClick={() => setWalletId(w.id)}
                  className={`shrink-0 flex items-center gap-2 min-h-11 px-4 rounded-xl text-base font-semibold ${walletId === w.id ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "bg-slate-200/60 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>
                  <span className="text-lg">{w.icon}</span>{w.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <span className={sheetLabelCls}>{direction === "EXPENSE" ? t("Expense category") : t("Income category")}</span>
          <div className="flex flex-wrap gap-2">
            {cats.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
                className={`px-4 py-2.5 rounded-xl text-base font-medium ${categoryId === c.id ? "bg-emerald-700 text-white" : "bg-slate-200/60 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>{c.name}</button>
            ))}
            {!cats.some((c) => c.name === newCatName) && (
              <button type="button" onClick={() => setCategoryId(NEW_CATEGORY)}
                className={`px-4 py-2.5 rounded-xl text-base font-medium border-2 border-dashed ${categoryId === NEW_CATEGORY ? "border-emerald-500 text-emerald-700 dark:text-emerald-300" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"}`}>+ {newCatName}</button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="m-move-date" className={sheetLabelCls}>{t("Date")}</label>
            <input id="m-move-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={sheetInputCls} />
          </div>
          <div>
            <label htmlFor="m-move-desc" className={sheetLabelCls}>{t("Note")}</label>
            <input id="m-move-desc" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("Optional")} className={sheetInputCls} />
          </div>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 text-center">{t(direction === "EXPENSE" ? "Creates an expense in Transactions, linked to this debt." : "Creates an income in Transactions, linked to this debt.")}</p>
        {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !amount.trim()} className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : t("Save")}
        </button>
      </form>
    </Sheet>
  );
}

function LinkSheet({ debt, onClose, onLinked }: { debt: DebtSummary; onClose: () => void; onLinked: () => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState(debt.name);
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

  const search = useCallback(async (text: string) => {
    setRows(null);
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link?${new URLSearchParams({ q: text })}`);
    setRows(res.ok ? await res.json() : []);
  }, [debt.id]);
  useEffect(() => { void search(debt.name); }, [search, debt.name]);

  async function link() {
    setSaving(true); setError(null);
    try {
      // One request: every link is checked before any is written
      const transactionIds = [...picked.keys()];
      const purposes = Object.fromEntries(picked);
      const partial = Object.fromEntries(transactionIds.filter((id) => picked.get(id) !== "EVIDENCE" && amounts.get(id)?.trim()).map((id) => [id, amounts.get(id)]));
      const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionIds, purposes, amounts: partial }) });
      if (!res.ok) { setError(t((await res.json().catch(() => ({}))).error ?? "Could not link.")); return; }
      onLinked();
    } finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={`🔗 ${t("Link existing transactions")}`}>
      <div className="space-y-3">
        <form onSubmit={(e) => { e.preventDefault(); void search(q); }} className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Description contains")} className={sheetInputCls} />
          <button type="submit" className="shrink-0 px-4 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base font-semibold active:bg-slate-300/70 dark:active:bg-slate-700">{t("Search")}</button>
        </form>
        {rows === null ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, k) => <div key={k} className="h-14 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />)}</div>
        ) : rows.length === 0 ? (
          <p className="text-center text-base text-slate-500 dark:text-slate-400 py-6">{t("No transactions found. Try another description or clear it.")}</p>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => {
              const role = picked.has(r.id);
              const purpose = picked.get(r.id) ?? null;
              return (
                <div key={r.id} className={`rounded-2xl border-2 ${role ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20" : "border-transparent bg-slate-200/60 dark:bg-slate-800"}`}>
                  <button type="button" onClick={() => setPicked((m) => { const n = new Map(m); if (n.has(r.id)) n.delete(r.id); else n.set(r.id, null); return n; })}
                    className="w-full flex items-center gap-3 px-3 py-3 text-left">
                    <span className={`w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 ${role ? "bg-emerald-700 border-emerald-700" : "border-slate-400 dark:border-slate-500"}`}>
                      {role && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-base font-medium text-slate-900 dark:text-slate-100 truncate">{r.description || r.category}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{day(r.date)} · {r.category}{r.otherDebt ? ` · ${t("now in \"{0}\"", { 0: r.otherDebt })}` : ""}</span>
                    </span>
                    <span className={`text-base font-semibold tabular-nums shrink-0 ${amountTone(r.direction)}`}>{r.direction === "INCOME" ? "+" : "−"}{eur(r.amount)}</span>
                  </button>
                  {role && (
                    <div className="mx-3 mb-3">
                      <LinkPurposePicker id={`ln-p-${r.id}`} large debt={debt} amount={share(r)} value={purpose}
                        onChange={(p) => setPicked((m) => new Map(m).set(r.id, p))} />
                    </div>
                  )}
                  {role && purpose && purpose !== "EVIDENCE" && (
                    <div className="mx-3 mb-3">
                      <DebtAmountInput id={`ln-amt-${r.id}`} large total={r.amount} value={amounts.get(r.id) ?? ""}
                        onChange={(v) => setAmounts((m) => new Map(m).set(r.id, v))} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {after !== null && (
          <p className="text-base tabular-nums text-center text-slate-600 dark:text-slate-300">
            {t("Balance after linking: {before} → {after}", { before: eur(debt.remaining), after: eur(after) })}
          </p>
        )}
        {undecided && <p className="text-base text-center text-amber-700 dark:text-amber-400">{t("Choose what each transaction does to the debt.")}</p>}
        {error && <p role="alert" className="text-base text-red-600 dark:text-red-400">{error}</p>}
        <button onClick={() => void link()} disabled={saving || picked.size === 0 || invalid || undecided} className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-40">
          {saving ? t("Saving…") : t("Link {n}", { n: picked.size })}
        </button>
      </div>
    </Sheet>
  );
}

function DebtSheet({ debt, onClose, onAction, onChanged }: {
  debt: DebtSummary; onClose: () => void; onAction: (v: View) => void; onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [entries, setEntries] = useState<DebtEntry[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(debt.name);
  const [initial, setInitial] = useState(String(debt.initialAmount).replace(".", ","));
  const [notes, setNotes] = useState(debt.notes ?? "");
  const [editError, setEditError] = useState<string | null>(null);
  /** Entry whose debt amount is being changed, and the typed value */
  const [alloc, setAlloc] = useState<{ id: string; value: string; error?: string } | null>(null);
  /** The starting amount (typed by hand) being changed from the history, and the typed value */
  const [startAmt, setStartAmt] = useState<{ value: string; error?: string } | null>(null);
  const l = labels(debt.kind);
  const owe = debt.kind === "I_OWE";
  const total = debt.initialAmount + debt.increased;
  const progress = total > 0 ? Math.min(100, (debt.decreased / total) * 100) : 0;

  const load = useCallback(async () => {
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`);
    if (res.ok) setEntries((await res.json()).entries);
  }, [debt.id]);
  useEffect(() => { void load(); }, [load]);

  /** The starting amount is a manual entry: it is edited and removed from the history like the linked transactions. */
  async function saveStartingAmount() {
    if (!startAmt) return;
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initialAmount: startAmt.value.trim() || 0 }) });
    if (!res.ok) { setStartAmt({ ...startAmt, error: t((await res.json().catch(() => ({}))).error ?? "Could not save.") }); return; }
    setStartAmt(null);
    await Promise.all([load(), onChanged()]);
  }
  async function removeStartingAmount() {
    if (!(await confirmDialog(t("Remove the starting amount of {amount}? No transaction is deleted.", { amount: eur(debt.initialAmount) })))) return;
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initialAmount: 0 }) });
    if (!res.ok) { void noticeDialog(t((await res.json().catch(() => ({}))).error ?? "Could not save.")); return; }
    setStartAmt(null);
    await Promise.all([load(), onChanged()]);
  }
  async function saveAllocation(e: DebtEntry) {
    if (!alloc) return;
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: e.id, amount: alloc.value.trim() || null }) });
    if (!res.ok) { setAlloc({ ...alloc, error: t((await res.json().catch(() => ({}))).error ?? "Could not save.") }); return; }
    setAlloc(null);
    await Promise.all([load(), onChanged()]);
  }
  async function flip(e: DebtEntry) {
    await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: e.id, role: nextRole(e.role) }) });
    await Promise.all([load(), onChanged()]);
  }
  async function unlink(e: DebtEntry) {
    if (!(await confirmDialog(t("Remove this transaction from the debt? It stays in Transactions.")))) return;
    await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link?transactionId=${encodeURIComponent(e.id)}`, { method: "DELETE" });
    await Promise.all([load(), onChanged()]);
  }
  async function saveEdit(ev: React.FormEvent) {
    ev.preventDefault();
    setEditError(null);
    const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, initialAmount: initial || 0, notes }) });
    if (!res.ok) { setEditError(t((await res.json().catch(() => ({}))).error ?? "Unknown error")); return; }
    setEditing(false);
    await onChanged();
  }
  async function del() {
    if (!(await confirmDialog(t("Delete the debt \"{name}\"? Its transactions stay in Transactions, only unlinked.", { name: debt.name })))) return;
    await fetch(`/api/debts/${encodeURIComponent(debt.id)}`, { method: "DELETE" });
    await onChanged();
    onClose();
  }

  return (
    <Sheet onClose={onClose} label={debt.name}>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 -mt-1">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">{debt.name}</h2>
          <MoreMenu size="lg" label={t("Debt options")} items={[
            { label: t("Edit debt"), onSelect: () => { setName(debt.name); setInitial(String(debt.initialAmount).replace(".", ",")); setNotes(debt.notes ?? ""); setEditError(null); setEditing(true); } },
            { label: t("Delete debt"), onSelect: () => void del(), danger: true },
          ]} />
        </div>
        {editing && (
          <form onSubmit={saveEdit} className="space-y-4 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 p-4">
            <div>
              <label htmlFor="m-ed-name" className={sheetLabelCls}>{t("Name")}</label>
              <input id="m-ed-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={sheetInputCls} />
            </div>
            <div>
              <label htmlFor="m-ed-initial" className={sheetLabelCls}>{t("Amount owed when you started (€)")}</label>
              <input id="m-ed-initial" inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} className={`${sheetInputCls} tabular-nums`} />
            </div>
            <div>
              <label htmlFor="m-ed-notes" className={sheetLabelCls}>{t("Notes (optional)")}</label>
              <input id="m-ed-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={sheetInputCls} />
            </div>
            {editError && <p className="text-base text-center text-red-700 dark:text-red-400">{editError}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={!name.trim()} className="flex-1 min-h-11 rounded-xl bg-emerald-700 text-white text-base font-semibold active:bg-emerald-800 disabled:opacity-50">{t("Save")}</button>
              <button type="button" onClick={() => setEditing(false)} className="flex-1 min-h-11 rounded-xl bg-slate-300/70 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-base font-medium">{t("Cancel")}</button>
            </div>
          </form>
        )}

        <div className="py-1">
          <p className="text-sm text-slate-600 dark:text-slate-400">{owe ? t("I owe") : t("Owed to me")} · {t(l.left)}</p>
          <p className={`text-3xl font-semibold tabular-nums ${isSettled(debt) ? "text-slate-500 dark:text-slate-400" : owe ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>{eur(Math.max(0, debt.remaining))}</p>
          {total > 0 && (
            <>
              <div className="mt-3 h-2.5 rounded-full bg-slate-300/70 dark:bg-slate-700 overflow-hidden">
                <div className="h-full rounded-full mm-progress bg-slate-500 dark:bg-slate-400" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">{t(l.decreasedLabel)} {eur(debt.decreased)} {t("of")} {eur(total)} · {Math.round(progress)}%</p>
            </>
          )}
          {debt.notes && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">{debt.notes}</p>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => onAction({ type: "move", id: debt.id, role: "DECREASE" })} className="h-12 rounded-2xl bg-emerald-700 text-white text-base font-semibold active:bg-emerald-800">↓ {t(l.DECREASE)}</button>
          <button onClick={() => onAction({ type: "move", id: debt.id, role: "INCREASE" })} className="h-12 rounded-2xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base font-semibold active:bg-slate-300/70 dark:active:bg-slate-700">↑ {t(l.INCREASE)}</button>
        </div>
        <button onClick={() => onAction({ type: "link", id: debt.id })} className="w-full h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-base font-semibold active:bg-indigo-100 dark:active:bg-indigo-900/60">🔗 {t("Link existing transactions")}</button>

        <div>
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-2">{t("History")}</p>
          {entries === null ? (
            <div className="space-y-2">{Array.from({ length: 2 }).map((_, k) => <div key={k} className="h-12 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />)}</div>
          ) : (
            <div className="space-y-2">
              {entries.map((e) => (
                <div key={e.id} className="flex flex-wrap items-center gap-3 bg-slate-200/60 dark:bg-slate-800/60 rounded-2xl pl-2 pr-1 py-2">
                  <button onClick={() => void flip(e)} aria-label={t("Click to change: pays down, increases or proof only")}
                    className={`w-11 h-11 rounded-xl flex items-center justify-center text-lg font-semibold shrink-0 ${e.role === "DECREASE" ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400" : e.role === "INCREASE" ? "bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400" : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>
                    {e.role === "DECREASE" ? "↓" : e.role === "INCREASE" ? "↑" : "📎"}
                  </button>
                  {/* Tap to edit the transaction */}
                  <button onClick={() => onAction({ type: "tx", id: debt.id, tx: { id: e.id, amount: e.transactionAmount, direction: e.direction, description: e.description, occurredAt: e.date, category: { id: e.categoryId }, wallet: e.walletId ? { id: e.walletId } : null } })}
                    aria-label={t("Edit transaction")} className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-xl py-1 active:bg-slate-300/50 dark:active:bg-slate-700/50">
                    <span className="flex-1 min-w-0">
                      <span className="block text-base text-slate-800 dark:text-slate-200 truncate">{e.description || e.category}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{day(e.date)} · {t("Linked transaction")} · {t(e.role === "DECREASE" ? l.decreasedLabel : e.role === "INCREASE" ? l.increasedLabel : "Proof only")} · {e.category}</span>
                    </span>
                    {e.role === "EVIDENCE" ? (
                      <span className="text-right shrink-0">
                        <span className="block text-base tabular-nums text-slate-400 dark:text-slate-500 line-through decoration-slate-300 dark:decoration-slate-600">{eur(e.transactionAmount)}</span>
                        <span className="block text-sm text-slate-500 dark:text-slate-400">{t("not counted")}</span>
                      </span>
                    ) : (
                    <span className="text-right shrink-0">
                      <span className="block text-base font-semibold tabular-nums text-slate-800 dark:text-slate-200">{e.role === "DECREASE" ? "−" : "+"}{eur(e.amount)}</span>
                      {e.partial && <span className="block text-sm tabular-nums text-slate-500 dark:text-slate-400">{t("of {total}", { total: eur(e.transactionAmount) })}</span>}
                    </span>
                    )}
                  </button>
                  {e.role !== "EVIDENCE" && (
                  <button onClick={() => setAlloc(alloc?.id === e.id ? null : { id: e.id, value: e.partial ? String(e.amount).replace(".", ",") : "" })}
                    aria-label={t("Change the amount that counts toward the debt")} aria-expanded={alloc?.id === e.id}
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-base font-semibold text-slate-500 dark:text-slate-400 active:bg-slate-300/50 dark:active:bg-slate-700/50 shrink-0">€</button>
                  )}
                  <button onClick={() => void unlink(e)} aria-label={t("Remove from debt")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-red-50 dark:active:bg-red-950/50 active:text-red-600 dark:active:text-red-400 shrink-0"><Icon name="close" size={16} /></button>
                  {alloc?.id === e.id && (
                    <form onSubmit={(ev) => { ev.preventDefault(); void saveAllocation(e); }} className="basis-full px-1 pb-1 space-y-2">
                      <DebtAmountInput id={`alloc-${e.id}`} large autoFocus total={e.transactionAmount} value={alloc.value}
                        onChange={(v) => setAlloc({ id: e.id, value: v })} />
                      {alloc.error && <p role="alert" className="text-base text-red-600 dark:text-red-400">{alloc.error}</p>}
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setAlloc(null)} className="py-3 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-semibold active:bg-slate-100 dark:active:bg-slate-800">{t("Cancel")}</button>
                        <button type="submit" disabled={!!allocationError(alloc.value, e.transactionAmount)} className="py-3 rounded-xl bg-emerald-700 text-white font-semibold active:bg-emerald-800 disabled:opacity-40">{t("Save")}</button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
              {debt.initialAmount > 0 && (
                <div className="flex flex-wrap items-center gap-3 bg-slate-200/60 dark:bg-slate-800/60 rounded-2xl pl-2 pr-1 py-2">
                  <span aria-hidden className="w-11 h-11 rounded-xl flex items-center justify-center text-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">•</span>
                  {/* Tap to edit the starting amount, like a linked transaction */}
                  <button onClick={() => setStartAmt(startAmt ? null : { value: String(debt.initialAmount).replace(".", ",") })}
                    aria-label={t("Edit starting amount")} aria-expanded={!!startAmt}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-xl py-1 active:bg-slate-300/50 dark:active:bg-slate-700/50">
                    <span className="flex-1 min-w-0">
                      <span className="block text-base text-slate-800 dark:text-slate-200 truncate">{t("Starting amount")}</span>
                      <span className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{day(debt.createdAt)} · {t("Manual entry")}</span>
                    </span>
                    <span className="text-base font-semibold tabular-nums text-slate-800 dark:text-slate-200 shrink-0">+{eur(debt.initialAmount)}</span>
                  </button>
                  <button onClick={() => void removeStartingAmount()} aria-label={t("Remove starting amount")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-red-50 dark:active:bg-red-950/50 active:text-red-600 dark:active:text-red-400 shrink-0"><Icon name="close" size={16} /></button>
                  {startAmt && (
                    <form onSubmit={(ev) => { ev.preventDefault(); void saveStartingAmount(); }} className="basis-full px-1 pb-1 space-y-2">
                      <label htmlFor={`start-${debt.id}`} className="block text-sm text-slate-500 dark:text-slate-400">{t("Amount owed when you started (€)")}</label>
                      <input id={`start-${debt.id}`} autoFocus inputMode="decimal" value={startAmt.value} onChange={(ev) => setStartAmt({ value: ev.target.value })}
                        className="w-full px-4 py-3 text-base rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                      {startAmt.error && <p role="alert" className="text-base text-red-600 dark:text-red-400">{startAmt.error}</p>}
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setStartAmt(null)} className="py-3 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-semibold active:bg-slate-100 dark:active:bg-slate-800">{t("Cancel")}</button>
                        <button type="submit" className="py-3 rounded-xl bg-emerald-700 text-white font-semibold active:bg-emerald-800">{t("Save")}</button>
                      </div>
                    </form>
                  )}
                </div>
              )}
              {entries.length === 0 && debt.initialAmount === 0 && <p className="text-center text-base text-slate-500 dark:text-slate-400 py-3">{t("No movements yet")}</p>}
            </div>
          )}
        </div>

      </div>
    </Sheet>
  );
}

// ── page ────────────────────────────────────────────────────────────────────

export default function MobileDebtsPage() {
  const { t } = useI18n();
  const [debts, setDebts] = useState<DebtSummary[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [view, setView] = useState<View>(null);
  const [showSettled, setShowSettled] = useKeptState("debts.showSettled", false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const tap = useDoubleTap();
  const selecting = selected.size > 0;

  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/debts");
      if (!res.ok) throw new Error(String(res.status));
      setDebts(await res.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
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
  const current = view && view.type !== "new" ? debts?.find((d) => d.id === view.id) : undefined;
  const visible = [...active, ...(showSettled ? settled : [])];
  const allSelected = visible.length > 0 && visible.every((d) => selected.has(d.id));

  function toggle(id: string) {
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

  function card(d: DebtSummary) {
    const owe = d.kind === "I_OWE";
    const total = d.initialAmount + d.increased;
    const progress = total > 0 ? Math.min(100, (d.decreased / total) * 100) : 0;
    const isSel = selected.has(d.id);
    return (
      <button key={d.id} aria-pressed={selecting ? isSel : undefined}
        onClick={() => (selecting ? toggle(d.id) : tap(d.id, () => setView({ type: "debt", id: d.id }), () => toggle(d.id)))}
        className={`w-full text-left rounded-xl px-1 py-3 touch-manipulation select-none ${isSel ? "bg-red-50 dark:bg-red-950/30" : "active:bg-slate-200/60 dark:active:bg-slate-800"} ${isSettled(d) && !isSel ? "opacity-60" : ""}`}>
        <div className="flex items-start gap-3">
          {selecting ? (
            <div aria-hidden className="w-7 h-7 flex items-center justify-center shrink-0">
              <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${isSel ? "bg-red-600 border-red-600" : "border-slate-300 dark:border-slate-600"}`}>
                {isSel && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
              </span>
            </div>
          ) : null}
          <div className="flex-1 min-w-0">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{d.name}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">{isSettled(d) ? `✓ ${t("Settled")}` : d.lastActivity ? t("Last movement {date}", { date: day(d.lastActivity) }) : t("No movements yet")}</p>
          </div>
          <p className={`text-lg font-semibold tabular-nums shrink-0 ${isSettled(d) ? "text-slate-500 dark:text-slate-400" : owe ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}>{eur(Math.max(0, d.remaining))}</p>
        </div>
        {total > 0 && (
          <div className="mt-2 h-1.5 rounded-full bg-slate-200/60 dark:bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full mm-progress bg-slate-500 dark:bg-slate-400" style={{ width: `${progress}%` }} />
          </div>
        )}
      </button>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col" style={{ paddingBottom: MOBILE_NAV_PADDING }}>
      <div className="px-4 pb-4" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}>
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-3">{t("nav.debts")}</h1>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <dt className="text-sm text-slate-500 dark:text-slate-400">{t("I owe")}</dt>
            <dd className="text-xl font-semibold tabular-nums text-red-700 dark:text-red-400">{eur(iOwe)}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500 dark:text-slate-400">{t("Owed to me")}</dt>
            <dd className="text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{eur(owedToMe)}</dd>
          </div>
        </dl>
      </div>

      <div className="flex-1 px-4 pt-4 space-y-5">
        {selecting && (
          <div className="sticky z-10 flex items-center justify-between gap-2 px-4 h-12 rounded-2xl bg-white dark:bg-slate-900 shadow-sm" style={{ top: "calc(0.5rem + env(safe-area-inset-top))" }}>
            <span className="text-base font-semibold text-slate-700 dark:text-slate-200">{t("{n} selected", { n: selected.size })}</span>
            <button onClick={() => setSelected(allSelected ? new Set() : new Set(visible.map((d) => d.id)))}
              className="h-11 px-3 -mr-3 text-base font-semibold text-emerald-700 dark:text-emerald-400">
              {allSelected ? t("None") : t("Select all")}
            </button>
          </div>
        )}
        {debts === null && failed ? (
          <LoadError title={t("Couldn't load your debts")} onRetry={() => void load()} />
        ) : debts === null ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, k) => <div key={k} className="h-20 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />)}</div>
        ) : debts.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-base text-slate-500 dark:text-slate-400">{t("No debts yet")}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t("Tap “New debt” below to add one.")}</p>
          </div>
        ) : (
          <>
            {(["I_OWE", "OWED_TO_ME"] as DebtKind[]).map((k) => {
              const list = active.filter((d) => d.kind === k);
              if (!list.length) return null;
              return (
                <section key={k} className="space-y-2">
                  <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 px-1">{k === "I_OWE" ? t("I owe") : t("Owed to me")}</p>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">{list.map(card)}</div>
                </section>
              );
            })}
            {settled.length > 0 && (
              <section className="space-y-2">
                <button onClick={() => setShowSettled((v) => !v)} className="h-11 px-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  {showSettled ? "▾" : "▸"} {t("Settled")} ({settled.length})
                </button>
                {showSettled && <div className="divide-y divide-slate-200 dark:divide-slate-800">{settled.map(card)}</div>}
              </section>
            )}
          </>
        )}
      </div>

      <MobileNav>
        {selecting ? (
          <>
            <button onClick={() => setSelected(new Set())} className={`${barSecondary} flex-none text-slate-700 dark:text-slate-200`}>
              {t("Cancel")}
            </button>
            <button onClick={() => void deleteSelected()} disabled={deleting} className={barDanger}>
              <Icon name="trash" />{deleting ? t("Deleting…") : `${t("Delete")} ${selected.size}`}
            </button>
          </>
        ) : (
          <button onClick={() => setView({ type: "new" })} className={barPrimary}>
            + {t("New debt")}
          </button>
        )}
      </MobileNav>

      {view?.type === "new" && <NewDebtSheet onClose={() => setView(null)} onCreated={() => { setView(null); void load(); }} />}
      {view?.type === "debt" && current && <DebtSheet debt={current} onClose={() => setView(null)} onAction={setView} onChanged={load} />}
      {view?.type === "move" && current && (
        <MoveSheet debt={current} role={view.role} categories={categories} wallets={wallets}
          onCategoryCreated={(c) => setCategories((cs) => [...cs, c])}
          onClose={() => setView({ type: "debt", id: current.id })}
          onSaved={() => { void load(); setView({ type: "debt", id: current.id }); }} />
      )}
      {view?.type === "tx" && current && (
        <TransactionSheet mode={{ type: "edit", tx: view.tx }} defaultDate={today()} categories={categories} wallets={wallets} defaultWalletId="" hideDebt
          onClose={() => setView({ type: "debt", id: current.id })}
          onSaved={() => { void load(); setView({ type: "debt", id: current.id }); }} />
      )}
      {view?.type === "link" && current && (
        <LinkSheet debt={current} onClose={() => setView({ type: "debt", id: current.id })}
          onLinked={() => { void load(); setView({ type: "debt", id: current.id }); }} />
      )}
    </div>
  );
}
