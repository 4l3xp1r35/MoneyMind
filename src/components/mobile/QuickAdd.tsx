"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import Sheet, { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import TransactionSheet from "@/components/mobile/TransactionSheet";
import { notifyDataChanged } from "@/hooks/useDataChanged";
import { useDialog } from "@/hooks/useDialog";
import { useSheetClose } from "@/hooks/useSheetClose";
import { haptic } from "@/lib/haptics";
import { amountToInput, formatMoney, localDateKey, parseAmount } from "@/lib/money";

export type QuickKind = "EXPENSE" | "INCOME" | "TRANSFER";

interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }
interface Wallet { id: string; name: string; icon: string; isDefault: boolean }
interface Meta { wallets: Wallet[]; categories: Category[] }

/** Same cache the transactions screen keeps, so entries can be added offline from any screen. */
const META_CACHE_KEY = "mm.mobile.meta";

async function loadMeta(): Promise<Meta | null> {
  try {
    const [c, w] = await Promise.all([fetch("/api/category"), fetch("/api/wallets")]);
    if (!c.ok || !w.ok) throw new Error("accounts/categories");
    return { categories: await c.json(), wallets: (await w.json()).wallets ?? [] };
  } catch {
    try {
      const cached = JSON.parse(localStorage.getItem(META_CACHE_KEY) ?? "null") as Meta | null;
      return cached?.wallets && cached?.categories ? cached : null;
    } catch { return null; }
  }
}

const ACTIONS: { kind: QuickKind; label: string; tone: string; path: string }[] = [
  { kind: "EXPENSE", label: "Expense", tone: "bg-red-600 text-white", path: "M6 12h12" },
  { kind: "INCOME", label: "Income", tone: "bg-emerald-600 text-white", path: "M12 6v12M6 12h12" },
  { kind: "TRANSFER", label: "Transfer", tone: "bg-slate-600 text-white", path: "M4 9h15l-4-4M20 15H5l4 4" },
];

/** The small menu that grows out of the "+". */
export function QuickMenu({ closeRef, onClose, onPick }: {
  /** Lets the "+" itself close the menu with its animation. */
  closeRef: React.RefObject<(() => void) | null>;
  onClose: () => void; onPick: (kind: QuickKind) => void;
}) {
  const { t } = useI18n();
  const { closing, close, onAnimationEnd } = useSheetClose(onClose, () => ref.current);
  const dismiss = () => close();
  const ref = useDialog(dismiss);
  useEffect(() => { closeRef.current = () => close(); return () => { closeRef.current = null; }; }, [closeRef, close]);

  return (
    <>
      {/* Under the bar, so the "+" stays clear and closes the menu */}
      <div aria-hidden onClick={dismiss} data-closing={closing || undefined} className="mm-backdrop fixed inset-0 z-[29] bg-black/40 dark:bg-black/60" />
      <div className="fixed inset-x-0 z-40 flex justify-center pointer-events-none" style={{ bottom: "calc(var(--mm-tabs-h, 5rem) + 0.5rem)" }}>
        <div ref={ref} role="dialog" aria-modal="true" aria-label={t("Quick add")} tabIndex={-1}
          data-closing={closing || undefined} onAnimationEnd={onAnimationEnd}
          className="mm-quick pointer-events-auto w-56 p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 outline-none">
          {ACTIONS.map((a) => (
            <button key={a.kind} type="button" onClick={() => close(() => { onClose(); onPick(a.kind); })}
              className="w-full h-[52px] flex items-center gap-3 px-3 rounded-xl text-left text-base font-medium text-slate-900 dark:text-slate-100 active:bg-slate-100 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand">
              <span aria-hidden className={`w-8 h-8 rounded-full flex items-center justify-center ${a.tone}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d={a.path} /></svg>
              </span>
              {t(a.label)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function TransferSheet({ wallets, onClose, onSaved }: { wallets: Wallet[]; onClose: () => void; onSaved: (text: string) => void }) {
  const { t } = useI18n();
  const first = wallets.find((w) => w.isDefault) ?? wallets[0];
  const [from, setFrom] = useState(first?.id ?? "");
  const [to, setTo] = useState(wallets.length === 2 ? wallets.find((w) => w.id !== first?.id)!.id : "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(localDateKey);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const parsed = parseAmount(amount);
    if (!parsed.ok) {
      setError(parsed.reason === "zero" ? t("The amount must be more than zero.") : parsed.reason === "decimals" ? t("Use at most 2 decimal places.")
        : parsed.reason === "empty" ? t("Enter the amount.") : t("That isn't an amount. Type digits, for example {example}.", { example: amountToInput(12.5) }));
      return;
    }
    setSaving(true); setError("");
    try {
      const res = await fetch("/api/transfers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromWalletId: from, toWalletId: to, amount: parsed.value, description: description.trim() || undefined, occurredAt: date }),
      });
      if (!res.ok) { setError(t((await res.json().catch(() => ({}))).error ?? "Unknown error")); return; }
      haptic("success");
      const name = (id: string) => wallets.find((w) => w.id === id)?.name ?? "";
      onSaved(t("{amount} transferred from {from} to {to}", { amount: formatMoney(parsed.value), from: name(from), to: name(to) }));
    } catch {
      setError(t("Couldn't reach MoneyMind. Check your connection; your entry is still here."));
    } finally { setSaving(false); }
  }

  if (wallets.length < 2) {
    return <Sheet onClose={onClose} title={t("Transfer")}><p className="text-base text-slate-600 dark:text-slate-400">{t("You need at least two accounts to make a transfer.")}</p></Sheet>;
  }
  const picker = (id: string, label: string, value: string, other: string, set: (v: string) => void) => (
    <div className="min-w-0">
      <label htmlFor={id} className={sheetLabelCls}>{label}</label>
      <select id={id} required value={value} onChange={(e) => set(e.target.value)} className={sheetInputCls}>
        <option value="">{t("Select…")}</option>
        {wallets.filter((w) => w.id !== other).map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
      </select>
    </div>
  );
  return (
    <Sheet onClose={onClose} title={t("Transfer")}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="qt-amount" className={sheetLabelCls}>{t("Amount (€)")}</label>
          <input id="qt-amount" autoFocus required inputMode="decimal" autoComplete="off" value={amount} placeholder={amountToInput(0)}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,\s]/g, ""))} className={`${sheetInputCls} text-2xl font-semibold tabular-nums`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {picker("qt-from", t("From"), from, to, setFrom)}
          {picker("qt-to", t("To account"), to, from, setTo)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="qt-desc" className={sheetLabelCls}>{t("Description")}</label>
            <input id="qt-desc" value={description} placeholder={t("(optional)")} onChange={(e) => setDescription(e.target.value)} className={sheetInputCls} />
          </div>
          <div className="min-w-0">
            <label htmlFor="qt-date" className={sheetLabelCls}>{t("Date")}</label>
            <input id="qt-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={sheetInputCls} />
          </div>
        </div>
        {error && <p role="alert" className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !from || !to}
          className="w-full min-h-12 py-3 rounded-xl bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-[17px] disabled:opacity-50">
          {saving ? t("Transferring…") : t("Transfer")}
        </button>
      </form>
    </Sheet>
  );
}

/** The entry sheets behind the "+", on any screen. The transactions screen brings its own for expense and income. */
export function QuickAddSheets({ kind, onClose }: { kind: QuickKind | null; onClose: () => void }) {
  const { t } = useI18n();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [notice, setNotice] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const say = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setNotice(text);
    timer.current = window.setTimeout(() => setNotice(""), 4000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const latestClose = useRef(onClose);
  useEffect(() => { latestClose.current = onClose; });
  useEffect(() => {
    if (!kind) return;
    let live = true;
    setMeta(null);
    void loadMeta().then((m) => {
      if (!live) return;
      if (m) setMeta(m);
      else { latestClose.current(); say(t("Couldn't reach MoneyMind. Check your connection and try again.")); }
    });
    return () => { live = false; };
  }, [kind, say, t]);

  const done = (text: string) => { onClose(); say(text); notifyDataChanged(); };

  return (
    <>
      {kind && meta && (kind === "TRANSFER" ? (
        <TransferSheet wallets={meta.wallets} onClose={onClose} onSaved={done} />
      ) : (
        <TransactionSheet
          mode={{ type: "add", direction: kind }}
          defaultDate={localDateKey()}
          categories={meta.categories}
          wallets={meta.wallets}
          defaultWalletId={(meta.wallets.find((w) => w.isDefault) ?? meta.wallets[0])?.id ?? ""}
          onClose={onClose}
          onSaved={(i) => done(t("{amount} added to {category}", { amount: formatMoney(i.direction === "INCOME" ? i.amount : -i.amount, { sign: "always" }), category: i.categoryName }))}
          onQueued={() => { onClose(); say(t("Saved on this phone. It will be sent when you're back online.")); }}
        />
      ))}
      <div role="status" aria-live="polite" className="fixed inset-x-4 z-30 pointer-events-none" style={{ bottom: "calc(var(--mm-nav-h, 5rem) + 0.75rem)" }}>
        {notice && <p className="mm-dialog rounded-2xl bg-slate-900 dark:bg-slate-100 px-4 py-3 text-base text-white dark:text-slate-900">{notice}</p>}
      </div>
    </>
  );
}
