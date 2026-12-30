"use client";

import { useEffect, useState } from "react";
import { useKeptState } from "@/hooks/useKeptState";
import { useDataChanged } from "@/hooks/useDataChanged";
import DeleteTransactionsDialog from "@/components/wallets/DeleteTransactionsDialog";
import MonthlyBudget from "@/components/budget/MonthlyBudget";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { amountTone } from "@/lib/amountTone";
import { confirmDialog } from "@/components/ConfirmDialog";
import BackToClose from "@/components/BackToClose";
import { DesktopOnly, useAddActions } from "@/components/mobile/AddActions";
import Icon from "@/components/Icon";
import MoreMenu from "@/components/MoreMenu";
import LoadError from "@/components/ui/LoadError";
interface Wallet {
  id: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  balance: number;
}

/** The Main Account's figure for this month (see /api/wallets?main=1) */
interface MainLeftover { month: string; income: number; tax: number; fixed: number; savings: number; leftover: number; configured: boolean }

interface Tx {
  id: string;
  description: string | null;
  amount: number;
  direction: "INCOME" | "EXPENSE";
  occurredAt: string;
  category: { id: string; name: string };
  isTransfer?: boolean;
  transferId?: string | null;
  transferPeer?: { id: string; name: string; icon: string } | null;
}

function fmt(n: number) {
  return formatMoney(n);
}

const BankIcon = ({ size = 20 }: { size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10 12 4l9 6" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" /><path d="M3 21h18" />
  </svg>
);
const MenuIcon = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);
const PENCIL = "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z";
const LINES = "M4 6h16M4 12h16M4 18h16";
const TRASH = "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6";

const ICONS = ["🏦", "💳", "💰", "🏧", "📈", "💵", "🏠", "🚗", "✈️", "🎯", "🛒"];
const COLORS = ["#10b981", "#6366f1", "#f59e0b", "#ef4444", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#64748b"];

export default function WalletsPage() {
  const { t } = useI18n();
  const [wallets, setWallets]         = useState<Wallet[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showCreate, setShowCreate]   = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [newName, setNewName]         = useState("");
  const [newIcon, setNewIcon]         = useState("💳");
  const [newColor, setNewColor]       = useState("#6366f1");
  const [saving, setSaving]           = useState(false);
  const [error, setError]             = useState("");

  // Transfer state
  const [fromId, setFromId]           = useState("");
  const [toId, setToId]               = useState("");
  const [tAmount, setTAmount]         = useState("");
  const [tDesc, setTDesc]             = useState("");
  const [tDate, setTDate]             = useState(() => new Date().toISOString().slice(0, 10));
  const [transferring, setTransferring] = useState(false);
  const [tError, setTError]           = useState("");

  const [selectedId, setSelectedId] = useKeptState<string | null>("wallets.selected", null);
  const [txs, setTxs]               = useState<Tx[]>([]);
  const [txLoading, setTxLoading]   = useState(false);
  const [hideTransfers, setHideTransfers] = useKeptState("wallets.hideTransfers", false);
  const [reloadKey, setReloadKey]   = useState(0);
  const [deleteTxWallet, setDeleteTxWallet] = useState<Wallet | null>(null);
  const [main, setMain]             = useState<MainLeftover | null>(null);
  const [renaming, setRenaming]     = useState<Wallet | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");

  useEffect(() => {
    // None chosen yet, or the remembered one was deleted
    if (wallets.length > 0 && !wallets.some(w => w.id === selectedId)) {
      setSelectedId((wallets.find(w => w.isDefault) ?? wallets[0]).id);
    }
  }, [wallets, selectedId, setSelectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setTxLoading(true);
    fetch(`/api/transactions?walletId=${selectedId}&limit=50${hideTransfers ? "&excludeTransfers=true" : ""}`)
      .then(r => (r.ok ? r.json() : { transactions: [] }))
      .then(d => { if (!cancelled) setTxs(d.transactions ?? []); })
      .finally(() => { if (!cancelled) setTxLoading(false); });
    return () => { cancelled = true; };
  }, [selectedId, wallets, hideTransfers, reloadKey]);

  const selectedWallet = wallets.find(w => w.id === selectedId);

  const [failed, setFailed] = useState(false);
  async function fetchWallets() {
    setLoading(true);
    try {
      const res = await fetch("/api/wallets?main=1");
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setWallets(data.wallets ?? []);
      setMain(data.main ?? null);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { fetchWallets(); }, []);
  useDataChanged(fetchWallets);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true); setError("");
    try {
      const res = await fetch("/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), icon: newIcon, color: newColor }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed");
      setShowCreate(false); setNewName(""); setNewIcon("💳"); setNewColor("#6366f1");
      fetchWallets();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Failed"));
    } finally { setSaving(false); }
  }

  async function handleDeleteTx(tx: Tx) {
    const msg = tx.isTransfer
      ? t("Delete this transfer? Both sides (in both accounts) will be removed.")
      : t("Delete this transaction?");
    if (!(await confirmDialog(msg))) return;
    await fetch(`/api/transactions/${tx.id}`, { method: "DELETE" });
    fetchWallets();
    setReloadKey(k => k + 1);
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renaming || !renameValue.trim()) return;
    setRenameError("");
    const res = await fetch(`/api/wallets/${renaming.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: renameValue.trim() }),
    });
    if (!res.ok) { setRenameError(t((await res.json().catch(() => ({}))).error ?? "Failed")); return; }
    setRenaming(null);
    fetchWallets();
  }

  async function handleDelete(id: string) {
    if (!(await confirmDialog(t("Delete this account? Transactions will move to the Main Account.")))) return;
    await fetch(`/api/wallets/${id}`, { method: "DELETE" });
    fetchWallets();
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!fromId || !toId || !tAmount) return;
    setTransferring(true); setTError("");
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromWalletId: fromId, toWalletId: toId,
          amount: parseFloat(tAmount), description: tDesc || undefined,
          occurredAt: tDate,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed");
      setShowTransfer(false); setFromId(""); setToId(""); setTAmount(""); setTDesc("");
      fetchWallets();
    } catch (err) {
      setTError(err instanceof Error ? err.message : t("Failed"));
    } finally { setTransferring(false); }
  }

  const totalBalance = wallets.reduce((s, w) => s + w.balance, 0);

  function openTransfer() { setShowTransfer(true); setFromId(wallets.find(w => w.isDefault)?.id ?? ""); }

  // The phone's "+": the same two actions as the header
  useAddActions([
    { id: "account", label: t("New Account"), run: () => setShowCreate(true) },
    // A transfer needs two accounts
    ...(wallets.length > 1 ? [{ id: "transfer", label: t("Transfer"), run: openTransfer, icon: <Icon name="transfer" /> }] : []),
  ]);

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Accounts")}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">{t("Manage your accounts and transfers")}</p>
        </div>
        <div className="flex gap-2">
          {/* A transfer needs two accounts */}
          {wallets.length > 1 && <DesktopOnly><button
            onClick={openTransfer}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
            </svg>
            {t("Transfer")}
          </button></DesktopOnly>}
          <DesktopOnly>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              {t("New Account")}
            </button>
          </DesktopOnly>
        </div>
      </div>

      {/* Total */}
      {!loading && wallets.length > 0 && (
        <div className="mb-6">
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-0.5">{t("Total balance")}</p>
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">{fmt(totalBalance)}</p>
          <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-1">{t(wallets.length === 1 ? "{n} account" : "{n} accounts", { n: wallets.length })}</p>
        </div>
      )}

      {/* Wallet cards */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[1,2].map(i => <div key={i} className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse motion-reduce:animate-none" />)}
        </div>
      ) : failed ? (
        <LoadError title={t("Couldn't load your accounts")} onRetry={fetchWallets} />
      ) : wallets.length === 0 ? (
        <div className="max-w-2xl py-16 text-center">
          <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t("No accounts yet")}</p>
          <p className="text-base text-slate-600 dark:text-slate-400 mt-1">{t("Add the bank accounts, cards and cash you spend from. Each keeps its own balance.")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {wallets.map((w) => {
            const isMain = w.isDefault;
            const amount = isMain && main ? main.leftover : w.balance;
            const maxPositive = Math.max(1, ...wallets.filter((x) => !x.isDefault).map((x) => x.balance));
            const bar = isMain
              ? (main && main.income > 0 ? Math.max(0, Math.min(1, main.leftover / main.income)) : 0)
              : Math.max(0, w.balance) / maxPositive;
            const selected = selectedId === w.id;
            return (
              <li key={w.id}
                className={`relative rounded-xl border p-5 transition-colors ${selected
                  ? "border-emerald-500 dark:border-emerald-500 ring-1 ring-emerald-500/60 bg-white dark:bg-white/[0.03]"
                  : "border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-white/[0.02] hover:border-slate-300 dark:hover:border-slate-700"}`}>
                {/* The whole card selects the account; the menu sits above it */}
                <button type="button" onClick={() => setSelectedId(w.id)} aria-pressed={selected}
                  aria-label={`${w.name}, ${fmt(amount)}`}
                  className="absolute inset-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500" />
                <div className="flex items-start gap-3 pointer-events-none">
                  <span className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${w.color}26`, color: w.color }}>
                    <BankIcon />
                  </span>
                  <div className="flex-1 min-w-0 pt-0.5">
                    <p className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate">{w.name}</p>
                    {isMain && (
                      <p className="text-[13px] leading-snug text-slate-600 dark:text-slate-400 mt-0.5">
                        {t("Shows remaining income across all accounts after taxes, fixed monthly expenses, and savings.")}
                      </p>
                    )}
                  </div>
                  <span className="relative z-10 -mr-2 -mt-1 pointer-events-auto">
                    <MoreMenu label={t("Account options")} items={[
                      { label: t("Rename account"), icon: <MenuIcon d={PENCIL} />, onSelect: () => { setRenaming(w); setRenameValue(w.name); setRenameError(""); } },
                      { label: t("Delete transactions"), icon: <MenuIcon d={LINES} />, onSelect: () => setDeleteTxWallet(w), danger: true },
                      ...(isMain ? [] : [{ label: t("Delete account"), icon: <MenuIcon d={TRASH} />, onSelect: () => handleDelete(w.id), danger: true }]),
                    ]} />
                  </span>
                </div>
                <p className={`relative mt-4 text-[26px] font-semibold tracking-tight tabular-nums pointer-events-none ${amount < 0 ? "text-red-700 dark:text-red-400" : "text-slate-900 dark:text-slate-100"}`}>
                  {fmt(amount)}
                </p>
                <span className="relative block h-1 mt-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden pointer-events-none">
                  <span className="block h-full rounded-full mm-progress" style={{ width: `${bar * 100}%`, backgroundColor: isMain ? "var(--chart-in)" : w.color }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {/* The month's budget, counting only this account's spending */}
      {selectedWallet && (
        <section className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
          <MonthlyBudget key={selectedWallet.id} walletId={selectedWallet.id}
            title={t("{name} — Budget", { name: selectedWallet.name })} />
        </section>
      )}

      {/* Transactions of selected account */}
      {selectedWallet && (
        <section className="mt-8">
          <div className="pb-2 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {selectedWallet.name}{" "}{t("— Transactions")}
            </h2>
            <label className="flex items-center gap-2 min-h-11 text-[13px] text-slate-600 dark:text-slate-400 cursor-pointer select-none shrink-0">
              <input type="checkbox" checked={hideTransfers} onChange={(e) => setHideTransfers(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500" />
              {t("Hide transfers")}
            </label>
          </div>
          {txLoading ? (
            <div className="py-4 text-sm text-slate-600 dark:text-slate-400">{t("Loading…")}</div>
          ) : txs.length === 0 ? (
            <div className="py-4 text-sm text-slate-600 dark:text-slate-400">{t("No transactions in this account.")}</div>
          ) : (
            <ul className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
              {txs.map(tx => {
                const isOut = tx.direction === "EXPENSE";
                const amountColor = amountTone(tx.direction, tx.isTransfer);
                const title = tx.isTransfer && tx.transferPeer
                  ? `${isOut ? "→" : "←"} ${tx.transferPeer.name}`
                  : tx.description || tx.category.name;
                return (
                  <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900 dark:text-slate-100 truncate">
                        {title}
                      </p>
                      <p className="text-[13px] text-slate-600 dark:text-slate-400 truncate">
                        {tx.isTransfer && <span>{t("Transfer")} · </span>}
                        {tx.isTransfer ? (tx.description ?? "") : tx.category.name} · {new Date(tx.occurredAt).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-sm font-semibold tabular-nums ${amountColor}`}>
                        {isOut ? "−" : "+"}{fmt(Math.abs(tx.amount))}
                      </span>
                      <MoreMenu label={t("Transaction options")} items={[
                        { label: t(tx.isTransfer ? "Delete transfer" : "Delete"), onSelect: () => handleDeleteTx(tx), danger: true },
                      ]} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setShowCreate(false)}>
      <BackToClose onClose={() => setShowCreate(false)} />
          <div className="absolute inset-0 bg-black/45" />
          <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("New Account")}</h2>
              <button onClick={() => setShowCreate(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-600">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <form onSubmit={handleCreate} className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Account name")}</label>
                <input
                  autoFocus
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t("e.g. Investment Account")}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">{t("Icon")}</label>
                <div className="flex flex-wrap gap-2">
                  {ICONS.map(ic => (
                    <button key={ic} type="button" onClick={() => setNewIcon(ic)}
                      className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center border-2 transition-colors ${newIcon === ic ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30" : "border-transparent bg-slate-100 dark:bg-slate-800"}`}>
                      {ic}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">{t("Color")}</label>
                <div className="flex gap-2">
                  {COLORS.map(c => (
                    <button key={c} type="button" onClick={() => setNewColor(c)}
                      className={`w-7 h-7 rounded-full border-2 transition-all ${newColor === c ? "border-slate-400 scale-110" : "border-transparent"}`}
                      style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
              {error && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{error}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setShowCreate(false)} className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">{t("Cancel")}</button>
                <button type="submit" disabled={saving} className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">{saving ? t("Creating…") : t("Create")}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setShowTransfer(false)}>
      <BackToClose onClose={() => setShowTransfer(false)} />
          <div className="absolute inset-0 bg-black/45" />
          <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("Transfer Between Accounts")}</h2>
              <button onClick={() => setShowTransfer(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-600">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <form onSubmit={handleTransfer} className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("From")}</label>
                  <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" required>
                    <option value="">{t("Select…")}</option>
                    {wallets.filter(w => w.id !== toId).map(w => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("To")}</label>
                  <select value={toId} onChange={(e) => setToId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" required>
                    <option value="">{t("Select…")}</option>
                    {wallets.filter(w => w.id !== fromId).map(w => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Amount (€)")}</label>
                <input type="number" min="0.01" step="0.01" placeholder="0.00" value={tAmount} onChange={(e) => setTAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Date")}</label>
                <input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Description (optional)")}</label>
                <input type="text" placeholder={t("e.g. Moving to investment account")} value={tDesc} onChange={(e) => setTDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              {tError && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{tError}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setShowTransfer(false)} className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">{t("Cancel")}</button>
                <button type="submit" disabled={transferring} className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">{transferring ? t("Transferring…") : t("Transfer")}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {renaming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setRenaming(null)}>
          <BackToClose onClose={() => setRenaming(null)} />
          <div className="absolute inset-0 bg-black/45 pointer-events-none" />
          <form onSubmit={handleRename} role="dialog" aria-modal="true" aria-labelledby="rename-title"
            className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-200 dark:border-slate-700 px-6 py-5 space-y-4">
            <h2 id="rename-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("Rename account")}</h2>
            <input autoFocus value={renameValue} maxLength={60} onChange={(e) => setRenameValue(e.target.value)} aria-label={t("Account name")}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            {renameError && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{renameError}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setRenaming(null)} className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800">{t("Cancel")}</button>
              <button type="submit" disabled={!renameValue.trim()} className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">{t("Save")}</button>
            </div>
          </form>
        </div>
      )}
      {deleteTxWallet && (
        <DeleteTransactionsDialog
          wallet={deleteTxWallet}
          onClose={() => setDeleteTxWallet(null)}
          onDeleted={() => { setDeleteTxWallet(null); fetchWallets(); setReloadKey((k) => k + 1); }}
        />
      )}
    </div>
  );
}
