"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";

interface Tolerance { days: number; amountPct: number; amountAbs: number; autoThreshold: number }

/**
 * Tolerances for recognising a recurring transaction when the bank books it with some drift
 * (a day later, a few cents more). Matches inside them are reconciled; close calls are confirmed by hand.
 */
export default function MatchToleranceSettings() {
  const { t } = useI18n();
  const [tol, setTol] = useState<Tolerance | null>(null);
  const [defaults, setDefaults] = useState<Tolerance | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    fetch("/api/users/match-tolerance").then(async (r) => {
      if (!r.ok) return;
      const j = await r.json();
      setTol(j.tolerance); setDefaults(j.defaults);
    }).catch(() => {});
  }, []);

  async function save(body: Tolerance | null) {
    setStatus("saving");
    const r = await fetch("/api/users/match-tolerance", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r?.ok) { setStatus("error"); return; }
    setTol((await r.json()).tolerance);
    setStatus("saved");
  }

  if (!tol) return null;
  const field = (key: keyof Tolerance, label: string, hint: string, step: number, min: number, max: number, scale = 1) => (
    <label className="block">
      <span className="block text-[13px] font-medium text-slate-700 dark:text-slate-300">{label}</span>
      <input type="number" inputMode="decimal" step={step} min={min} max={max} value={Math.round(tol[key] * scale * 100) / 100}
        onChange={(e) => { setStatus("idle"); setTol({ ...tol, [key]: (parseFloat(e.target.value) || 0) / scale }); }}
        className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 tabular-nums" />
      <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">{hint}</span>
    </label>
  );

  return (
    <section className="mt-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">{t("Recurring transaction matching")}</h2>
      <p className="text-[13px] text-slate-600 dark:text-slate-400 mb-4">
        {t("When a statement is imported, a transaction close to a recurring one (date, amount, description, account) is reconciled with it instead of being added twice. Doubtful matches are left for you to confirm.")}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("days", t("Date tolerance (days)"), t("How many days early or late the bank may book it."), 1, 0, 15)}
        {field("amountPct", t("Amount tolerance (%)"), t("Difference allowed as a percentage of the expected amount."), 0.5, 0, 50)}
        {field("amountAbs", t("Amount tolerance (€)"), t("Or this fixed difference, whichever is larger."), 0.5, 0, 1000)}
        {field("autoThreshold", t("Automatic match from (%)"), t("Below this confidence, you're asked to confirm."), 5, 50, 100, 100)}
      </div>
      <div className="flex items-center gap-3 mt-4">
        <button onClick={() => save(tol)} disabled={status === "saving"}
          className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors">{t("Save")}</button>
        {defaults && <button onClick={() => save(null)} className="text-sm text-slate-600 dark:text-slate-400 underline">{t("Restore defaults")}</button>}
        {status === "saved" && <span className="text-xs text-emerald-700 dark:text-emerald-400">{t("Saved")}</span>}
        {status === "error" && <span className="text-xs text-red-600 dark:text-red-400">{t("Could not save")}</span>}
      </div>
    </section>
  );
}
