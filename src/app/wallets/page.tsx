"use client";

import { useEffect, useState } from "react";
import DeleteTransactionsDialog from "@/components/wallets/DeleteTransactionsDialog";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { confirmDialog } from "@/components/ConfirmDialog";
interface Wallet {
  id: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  balance: number;
}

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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [txs, setTxs]               = useState<Tx[]>([]);
  const [txLoading, setTxLoading]   = useState(false);
  const [hideTransfers, setHideTransfers] = useState(false);
  const [reloadKey, setReloadKey]   = useState(0);
  const [menuId, setMenuId]         = useState<string | null>(null);   // account whose ⋯ menu is open
  const [deleteTxWallet, setDeleteTxWallet] = useState<Wallet | null>(null);

  // Close the ⋯ menu on any outside click
  useEffect(() => {
    if (!menuId) return;
    const close = () => setMenuId(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuId]);

  useEffect(() => {
    if (!selectedId && wallets.length > 0) {
      setSelectedId((wallets.find(w => w.isDefault) ?? wallets[0]).id);
    }
  }, [wallets, selectedId]);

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

  async function fetchWallets() {
    setLoading(true);
    try {
      const res = await fetch("/api/wallets");
      if (res.ok) setWallets((await res.json()).wallets ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { fetchWallets(); }, []);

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

  async function handleDeleteTx(t: Tx) {
    const msg = t.isTransfer
      ? "Delete this transfer? Both sides (in both accounts) will be removed."
      : "Delete this transaction?";
    if (!(await confirmDialog(msg))) return;
    await fetch(`/api/transactions/${t.id}`, { method: "DELETE" });
    fetchWallets();
    setReloadKey(k => k + 1);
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
      setTError(err instanceof Error ? err.message : "Failed");
    } finally { setTransferring(false); }
  }

  const totalBalance = wallets.reduce((s, w) => s + w.balance, 0);

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t("Accounts")}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t("Manage your accounts and transfers")}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => { setShowTransfer(true); setFromId(wallets.find(w => w.isDefault)?.id ?? ""); }}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
            </svg>
            {t("Transfer")}
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            {t("New Account")}
          </button>
        </div>
      </div>

      {/* Total */}
      {!loading && wallets.length > 0 && (
        <div className="mb-6 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-white px-6 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-100 mb-0.5">{t("Total Balance")}</p>
          <p className="text-3xl font-bold">{fmt(totalBalance)}</p>
          <p className="text-xs text-emerald-100 mt-1">{t(wallets.length === 1 ? "{n} account" : "{n} accounts", { n: wallets.length })}</p>
        </div>
      )}

      {/* Wallet cards */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[1,2].map(i => <div key={i} className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {wallets.map((w) => (
            <div key={w.id} onClick={() => setSelectedId(w.id)}
              className={`bg-white dark:bg-slate-900 rounded-xl border p-5 cursor-pointer transition-colors ${selectedId === w.id ? "border-emerald-500 ring-1 ring-emerald-500" : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"}`}>
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl" style={{ backgroundColor: w.color + "22" }}>
                    {w.icon}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{w.name}</p>
                    {w.isDefault && (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{t("Default")}</span>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <button
                    onClick={(e) => { e.stopPropagation(); setMenuId(menuId === w.id ? null : w.id); }}
                    className="p-1 -m-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    aria-label={t("Account options")}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
                  </button>
                  {menuId === w.id && (
                    <div onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-7 z-20 w-52 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
                      <button
                        onClick={() => { setMenuId(null); setDeleteTxWallet(w); }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
                        {t("Delete transactions…")}
                      </button>
                      {!w.isDefault && (
                        <button
                          onClick={() => { setMenuId(null); handleDelete(w.id); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                          {t("Delete account")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <p className={`text-2xl font-bold ${w.balance >= 0 ? "text-slate-800 dark:text-slate-100" : "text-red-700 dark:text-red-400"}`}>
                {fmt(w.balance)}
              </p>
              <div className="mt-3 h-1 rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-1 rounded-full" style={{ backgroundColor: w.color, width: `${Math.min(100, Math.max(0, (w.balance / (totalBalance || 1)) * 100))}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Transactions of selected account */}
      {selectedWallet && (
        <div className="mt-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {selectedWallet.icon} {selectedWallet.name}{" "}{t("— Transactions")}
            </h2>
            <label className="flex items-center gap-2 text-xs text-slate-500 cursor-pointer select-none">
              <input type="checkbox" checked={hideTransfers} onChange={(e) => setHideTransfers(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500" />
              {t("Hide transfers")}
            </label>
          </div>
          {txLoading ? (
            <div className="p-5 text-sm text-slate-400">{t("Loading…")}</div>
          ) : txs.length === 0 ? (
            <div className="p-5 text-sm text-slate-400">{t("No transactions in this account.")}</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {txs.map(tx => {
                const isOut = tx.direction === "EXPENSE";
                const amountColor = tx.isTransfer
                  ? "text-indigo-500"
                  : tx.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400";
                const title = tx.isTransfer && tx.transferPeer
                  ? `${isOut ? "→" : "←"} ${tx.transferPeer.icon} ${tx.transferPeer.name}`
                  : tx.description || tx.category.name;
                return (
                  <li key={tx.id} className="group flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-800 dark:text-slate-100 truncate">
                        {tx.isTransfer && (
                          <span className="mr-2 inline-block px-1.5 py-0.5 rounded text-xs bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 font-medium">{t("⇄ Transfer")}</span>
                        )}
                        {title}
                      </p>
                      <p className="text-xs text-slate-400">
                        {tx.isTransfer ? (tx.description ?? "") : tx.category.name} · {new Date(tx.occurredAt).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" })}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`text-sm font-semibold ${amountColor}`}>
                        {isOut ? "-" : "+"}{fmt(Math.abs(tx.amount))}
                      </span>
                      <button onClick={() => handleDeleteTx(tx)} title={t("Delete")}
                        className="text-slate-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                        </svg>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setShowCreate(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("New Account")}</h2>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600">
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
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("Transfer Between Accounts")}</h2>
              <button onClick={() => setShowTransfer(false)} className="text-slate-400 hover:text-slate-600">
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
