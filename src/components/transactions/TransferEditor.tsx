"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import BackToClose from "@/components/BackToClose";
import Icon from "@/components/Icon";

interface WalletRef { id: string; name: string; icon: string }
interface TransferView {
  transferId: string;
  from: WalletRef | null;
  to: WalletRef | null;
  out: { id: string; amount: number; occurredAt: string; description: string | null };
  in: { id: string; amount: number; occurredAt: string; description: string | null };
}

const eur = (n: number) => formatMoney(n);
const dec = (n: number) => n.toFixed(2).replace(".", ",");
const num = (v: string) => Number(v.replace(",", "."));

/**
 * Shows one transfer between the user's accounts (both legs) and lets the user change the
 * accounts, amount(s), date and description, or delete it. `variant="sheet"` = mobile look.
 */
export default function TransferEditor({ transferId, variant = "card", onSaved, onDeleted, onCancel }: {
  transferId: string; variant?: "card" | "sheet";
  onSaved: () => void; onDeleted: () => void; onCancel?: () => void;
}) {
  const { t } = useI18n();
  const sheet = variant === "sheet";
  const [data, setData] = useState<TransferView | null>(null);
  const [wallets, setWallets] = useState<WalletRef[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amountOut, setAmountOut] = useState("");
  const [amountIn, setAmountIn] = useState("");
  const [same, setSame] = useState(true);
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch(`/api/transfers/${encodeURIComponent(transferId)}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })),
    ]).then(([tr, w]: [TransferView | null, { wallets?: WalletRef[] }]) => {
      if (!alive) return;
      if (!tr) { setLoadError(true); return; }
      setData(tr); setWallets(w.wallets ?? []);
      setFromId(tr.from?.id ?? ""); setToId(tr.to?.id ?? "");
      setAmountOut(dec(tr.out.amount)); setAmountIn(dec(tr.in.amount));
      setSame(Math.abs(tr.out.amount - tr.in.amount) < 0.005);
      setDate(tr.out.occurredAt.slice(0, 10));
      setDescription(tr.out.description ?? "");
    }).catch(() => alive && setLoadError(true));
    return () => { alive = false; };
  }, [transferId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const out = num(amountOut), inn = same ? out : num(amountIn);
    if (!(out > 0) || !(inn > 0)) { setError(t("Enter a valid amount.")); return; }
    if (fromId === toId) { setError(t("Source and destination must be different")); return; }
    // Only what changed, so imported legs keep their own bank texts and dates
    const body: Record<string, unknown> = {};
    if (fromId !== data.from?.id) body.fromWalletId = fromId;
    if (toId !== data.to?.id) body.toWalletId = toId;
    if (Math.abs(out - data.out.amount) >= 0.005) body.amountOut = out;
    if (Math.abs(inn - data.in.amount) >= 0.005) body.amountIn = inn;
    if (date !== data.out.occurredAt.slice(0, 10) || date !== data.in.occurredAt.slice(0, 10)) body.occurredAt = date;
    if (description.trim() !== (data.out.description ?? "")) body.description = description;
    if (!Object.keys(body).length) { onSaved(); return; }
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/transfers/${encodeURIComponent(transferId)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t((j as { error?: string }).error ?? "Unknown error")); return; }
      onSaved();
    } finally { setSaving(false); }
  }

  async function remove() {
    setSaving(true);
    try {
      const res = await fetch(`/api/transfers?transferId=${encodeURIComponent(transferId)}`, { method: "DELETE" });
      if (res.ok) onDeleted(); else setError(t("Unknown error"));
    } finally { setSaving(false); }
  }

  const input = sheet
    ? "w-full px-4 py-3 rounded-xl bg-slate-800 text-slate-200 text-base placeholder-slate-600 outline-none focus:ring-2 focus:ring-indigo-500"
    : "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500";
  const label = sheet ? "text-sm font-semibold text-slate-500 dark:text-slate-400 mb-1.5 block" : "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";
  const muted = sheet ? "text-sm text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400";

  if (loadError) return <p className={sheet ? "text-base text-red-400 text-center py-6" : "text-sm text-red-700 dark:text-red-400"}>{t("Transfer not found.")}</p>;
  if (!data) return <div className={`${sheet ? "h-40 rounded-2xl bg-slate-800" : "h-32 rounded-xl bg-slate-100 dark:bg-slate-800"} animate-pulse`} />;

  const walletName = (id: string) => { const w = wallets.find((x) => x.id === id); return w ? `${w.icon} ${w.name}` : "?"; };
  const fid = `${variant}-${transferId}`;

  return (
    <form onSubmit={save} className={sheet ? "space-y-4" : "space-y-4"}>
      {/* Summary: from → to */}
      <div className={`flex items-center gap-3 rounded-2xl px-4 py-4 ${sheet ? "bg-indigo-950/40" : "bg-indigo-50 dark:bg-indigo-950/30"}`}>
        <div className="flex-1 min-w-0 text-center">
          <p className={muted}>{t("From")}</p>
          <p className={`truncate font-semibold ${sheet ? "text-base text-slate-100" : "text-sm text-slate-800 dark:text-slate-100"}`}>{walletName(fromId)}</p>
          <p className={`tabular-nums font-semibold ${sheet ? "text-red-400" : "text-red-700 dark:text-red-400"}`}>−{eur(num(amountOut) || 0)}</p>
        </div>
        <span className={`text-2xl ${sheet ? "text-indigo-300" : "text-indigo-500"}`} aria-hidden>→</span>
        <div className="flex-1 min-w-0 text-center">
          <p className={muted}>{t("To")}</p>
          <p className={`truncate font-semibold ${sheet ? "text-base text-slate-100" : "text-sm text-slate-800 dark:text-slate-100"}`}>{walletName(toId)}</p>
          <p className={`tabular-nums font-semibold ${sheet ? "text-emerald-400" : "text-emerald-700 dark:text-emerald-400"}`}>+{eur((same ? num(amountOut) : num(amountIn)) || 0)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`tr-from-${fid}`} className={label}>{t("From")}</label>
          <select id={`tr-from-${fid}`} value={fromId} onChange={(e) => setFromId(e.target.value)} className={input}>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`tr-to-${fid}`} className={label}>{t("To")}</label>
          <select id={`tr-to-${fid}`} value={toId} onChange={(e) => setToId(e.target.value)} className={input}>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
          </select>
        </div>
      </div>

      <div className={same ? "" : "grid grid-cols-2 gap-3"}>
        <div>
          <label htmlFor={`tr-out-${fid}`} className={label}>{same ? t("Amount (€)") : t("Amount sent (€)")}</label>
          <input id={`tr-out-${fid}`} required inputMode="decimal" value={amountOut} onChange={(e) => setAmountOut(e.target.value)}
            className={`${input} tabular-nums ${sheet ? "text-xl font-semibold" : ""}`} />
        </div>
        {!same && (
          <div>
            <label htmlFor={`tr-in-${fid}`} className={label}>{t("Amount received (€)")}</label>
            <input id={`tr-in-${fid}`} required inputMode="decimal" value={amountIn} onChange={(e) => setAmountIn(e.target.value)}
              className={`${input} tabular-nums ${sheet ? "text-xl font-semibold" : ""}`} />
          </div>
        )}
      </div>
      <label className={`flex items-center gap-2 ${sheet ? "min-h-11 text-base text-slate-300" : "text-sm text-slate-600 dark:text-slate-300"}`}>
        <input type="checkbox" checked={!same} onChange={(e) => { setSame(!e.target.checked); if (e.target.checked) setAmountIn(amountOut); }}
          className={`${sheet ? "w-5 h-5" : "w-4 h-4"} accent-indigo-500`} />
        {t("Different amount received (e.g. currency exchange)")}
      </label>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`tr-date-${fid}`} className={label}>{t("Date")}</label>
          <input id={`tr-date-${fid}`} type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor={`tr-desc-${fid}`} className={label}>{t("Description")}</label>
          <input id={`tr-desc-${fid}`} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("Optional")} className={input} />
        </div>
      </div>
      {data.out.description !== data.in.description && data.in.description && (
        <p className={muted}>{t("Received as: {text}", { text: data.in.description })}</p>
      )}
      <p className={muted}>{t("Transfers between your accounts don't count as income or expenses.")}</p>

      {error && <p className={sheet ? "text-base text-center text-red-400" : "text-sm text-red-700 dark:text-red-400"}>{error}</p>}

      {confirmDelete ? (
        <div className="space-y-2">
          <p className={`${muted} text-center`}>{t("Delete this transfer? Both sides are removed.")}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void remove()} disabled={saving}
              className={sheet ? "flex-1 min-h-12 rounded-xl bg-red-600 text-white text-base font-semibold active:bg-red-700 disabled:opacity-50" : "flex-1 py-2 text-sm font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"}>
              {t("Delete")}
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)}
              className={sheet ? "flex-1 min-h-12 rounded-xl bg-slate-800 text-slate-300 text-base font-medium" : "flex-1 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}>
              {t("Cancel")}
            </button>
          </div>
        </div>
      ) : sheet ? (
        <div className="space-y-2">
          <button type="submit" disabled={saving} className="w-full py-4 rounded-2xl bg-indigo-600 text-white font-semibold text-lg active:bg-indigo-700 disabled:opacity-50">
            {saving ? t("Saving…") : t("Save Changes")}
          </button>
          <button type="button" onClick={() => setConfirmDelete(true)} className="w-full py-3 rounded-2xl text-red-400 text-base font-semibold active:bg-red-950/40">
            {t("Delete transfer")}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-1">
          <button type="button" onClick={() => setConfirmDelete(true)} className="px-3 py-2 text-sm rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">
            {t("Delete transfer")}
          </button>
          <span className="flex-1" />
          {onCancel && (
            <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
              {t("Cancel")}
            </button>
          )}
          <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50">
            {saving ? t("Saving…") : t("Save Changes")}
          </button>
        </div>
      )}
    </form>
  );
}

/** Desktop dialog around the editor. */
export function TransferModal({ transferId, onClose, onChanged }: { transferId: string; onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/45 pointer-events-none" />
      <div role="dialog" aria-modal="true" className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-200 dark:border-slate-700">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">⇄ {t("Transfer")}</h2>
          <button onClick={onClose} aria-label={t("Close")} className="text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><Icon name="close" size={16} /></button>
        </div>
        <div className="px-6 py-5">
          <TransferEditor transferId={transferId} onCancel={onClose}
            onSaved={() => { onChanged(); onClose(); }} onDeleted={() => { onChanged(); onClose(); }} />
        </div>
      </div>
    </div>
  );
}
