"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import LinkPurposePicker from "@/components/debts/LinkPurposePicker";
import { confirmDialog } from "@/components/ConfirmDialog";
import { formatMoney } from "@/lib/money";
import { roleForPurpose, type DebtRole, type DebtSummary, type LinkPurpose } from "@/lib/debts";

export interface LinkedDebt { id: string; name: string; role: DebtRole | null }

/**
 * "Part of a debt?" right inside the transaction: pick who it's with from the user's debts and what it does
 * to the balance (nothing preselected, as on the debts page), or unlink it. Saved at once, like attachments.
 */
export default function DebtLinkPanel({ transactionId, amount, linked, onChange, variant = "card" }: {
  transactionId: string;
  /** Full transaction amount (counted in full; a partial allocation is set on the debts page) */
  amount: number;
  linked: LinkedDebt | null;
  onChange: (linked: LinkedDebt | null) => void;
  /** "sheet" = larger, touch-sized look of the mobile sheets */
  variant?: "card" | "sheet";
}) {
  const { t } = useI18n();
  const sheet = variant === "sheet";
  const small = sheet ? "text-sm" : "text-xs";
  const [debts, setDebts] = useState<DebtSummary[] | null>(null);
  const [open, setOpen] = useState(false);
  const [debtId, setDebtId] = useState("");
  const [purpose, setPurpose] = useState<LinkPurpose | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || debts) return;
    fetch("/api/debts").then((r) => (r.ok ? r.json() : [])).then((x) => setDebts(Array.isArray(x) ? x : [])).catch(() => setDebts([]));
  }, [open, debts]);

  const debt = debts?.find((d) => d.id === debtId);

  async function link() {
    if (!debt || !purpose) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/debts/${encodeURIComponent(debt.id)}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionIds: [transactionId], purposes: { [transactionId]: purpose } }),
      });
      if (!res.ok) { setError(t(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't link it to the debt")); return; }
      onChange({ id: debt.id, name: debt.name, role: roleForPurpose(purpose) });
      setOpen(false); setDebtId(""); setPurpose(null); setDebts(null);
    } finally { setBusy(false); }
  }

  async function unlink() {
    if (!linked) return;
    if (!(await confirmDialog(t("Unlink this transaction from the debt with {name}? It stays in Transactions.", { name: linked.name })))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/debts/${encodeURIComponent(linked.id)}/link?transactionId=${encodeURIComponent(transactionId)}`, { method: "DELETE" });
      if (!res.ok) { setError(t("Couldn't unlink it")); return; }
      onChange(null);
    } finally { setBusy(false); }
  }

  const label = sheet ? "block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-1.5" : "block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1";
  if (linked) {
    return (
      <div>
        <span className={label}>{t("Debt")}</span>
        <div className={`flex items-center justify-between gap-2 border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 ${sheet ? "rounded-xl px-4 py-3 text-base" : "rounded-lg px-3 py-2 text-sm"}`}>
          <span className="min-w-0 text-amber-900 dark:text-amber-200">
            <span aria-hidden className="mr-1">{linked.role === "INCREASE" ? "↑" : linked.role === "EVIDENCE" ? "📎" : "↓"}</span>
            {t(linked.role === "INCREASE" ? "Increases the debt with {name}" : linked.role === "EVIDENCE" ? "Proof for the debt with {name}" : "Pays down the debt with {name}", { name: linked.name })}
          </span>
          <button type="button" onClick={unlink} disabled={busy} className={`shrink-0 ${small} font-semibold text-amber-800 dark:text-amber-300 hover:underline disabled:opacity-50 ${sheet ? "min-h-11 px-2" : ""}`}>
            {t("Unlink")}
          </button>
        </div>
        {error && <p className={`${small} text-red-700 dark:text-red-400 mt-1`}>{error}</p>}
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={sheet
        ? "w-full min-h-12 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-base font-semibold text-slate-600 dark:text-slate-300"
        : "text-xs text-emerald-700 dark:text-emerald-400 hover:underline"}>
        {t("+ Part of a debt?")}
      </button>
    );
  }

  return (
    <div className={`space-y-2 border border-slate-200 dark:border-slate-700 ${sheet ? "rounded-xl p-4" : "rounded-lg p-3"}`}>
      <div className="flex items-center justify-between">
        <span className={`${small} font-medium text-slate-600 dark:text-slate-400`}>{t("Part of a debt with…")}</span>
        <button type="button" onClick={() => { setOpen(false); setDebtId(""); setPurpose(null); }} className={`${small} text-slate-500 dark:text-slate-400 hover:underline ${sheet ? "min-h-11 px-2" : ""}`}>
          {t("Cancel")}
        </button>
      </div>
      {debts === null ? (
        <p className={`${small} text-slate-500 dark:text-slate-400`}>{t("Loading…")}</p>
      ) : debts.length === 0 ? (
        <p className={`${small} text-slate-500 dark:text-slate-400`}>
          {t("No debts yet.")}{" "}<a href={sheet ? "/mobile/debts" : "/debts"} className="text-emerald-700 dark:text-emerald-400 hover:underline">{t("Create one in Debts")}</a>
        </p>
      ) : (
        <>
          <select
            aria-label={t("Debt")}
            value={debtId}
            onChange={(e) => { setDebtId(e.target.value); setPurpose(null); }}
            className={`w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 ${sheet ? "min-h-12 text-base" : "py-2 text-sm"} text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50`}
          >
            <option value="">{t("Who is it with?")}</option>
            {debts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {t(d.kind === "I_OWE" ? "I owe" : "Owed to me")} {formatMoney(d.remaining)}
              </option>
            ))}
          </select>
          {debt && <LinkPurposePicker id={`debt-purpose-${transactionId}`} debt={debt} amount={amount} value={purpose} onChange={setPurpose} large={sheet} />}
          {debt && (
            <button type="button" onClick={link} disabled={!purpose || busy}
              className={`w-full ${sheet ? "min-h-12 rounded-xl text-base" : "py-1.5 rounded-lg text-sm"} font-medium bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors`}>
              {busy ? t("Linking…") : t("Link to {name}", { name: debt.name })}
            </button>
          )}
        </>
      )}
      {error && <p className={`${small} text-red-700 dark:text-red-400`}>{error}</p>}
    </div>
  );
}
