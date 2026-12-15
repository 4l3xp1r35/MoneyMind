"use client";

import { useEffect, useId, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { useDialog } from "@/hooks/useDialog";
import { isTransferCategoryName, type CategoryScope } from "@/lib/categories";
import { scopeAfterMerge, type CategoryImpact, type RemovalAction } from "@/lib/categoryRemoval";

interface Option { id: string; name: string; direction: CategoryScope }

interface Info {
  category: { id: string; name: string; direction: CategoryScope; group: { id: string; name: string } | null; archivedAt: string | null; isTransfer: boolean; isUncategorized: boolean };
  impact: CategoryImpact;
  uncategorized: { id: string; name: string } | null;
}

/**
 * "Delete category" dialog (F06). A category in use is never force-deleted: its transactions
 * are moved to another category, moved to "Unknown", or the category is archived.
 * Budgets, rules and the group are handled by the server in the same step.
 */
export default function CategoryRemoveDialog({ category, categories, onClose, onDone }: {
  category: { id: string; name: string };
  /** Active categories that can receive the transactions */
  categories: Option[];
  onClose: () => void;
  /** Called after a successful change, with a short summary to show */
  onDone: (summary: string) => void;
}) {
  const { t } = useI18n();
  const ref = useDialog(onClose);
  const titleId = useId();
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState("");
  const [action, setAction] = useState<RemovalAction | null>(null);
  const [targetId, setTargetId] = useState("");
  const [targetSearch, setTargetSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/category/remove?id=${encodeURIComponent(category.id)}`)
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed"); return r.json(); })
      .then((d: Info) => {
        setInfo(d);
        setAction(d.impact.transactions === 0 ? "delete" : "merge");
      })
      .catch((e: Error) => setLoadError(t(e.message)));
  }, [category.id, t]);

  const used = info?.impact.transactions ?? 0;
  const targets = categories
    .filter((c) => c.id !== category.id && !isTransferCategoryName(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  const q = targetSearch.trim().toLocaleLowerCase();
  const shownTargets = q ? targets.filter((c) => c.name.toLocaleLowerCase().includes(q) || c.id === targetId) : targets;
  const target = targets.find((c) => c.id === targetId);
  const widened = info && target && scopeAfterMerge(target.direction, info.impact) !== target.direction;

  async function apply() {
    if (!action || !info) return;
    if (action === "merge" && !target) { setError(t("Choose the category that receives the transactions.")); return; }
    setBusy(true); setError("");
    const res = await fetch("/api/category/remove", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: category.id, action, targetId: action === "merge" ? targetId : undefined, uncategorizedName: t("Unknown") }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(t(data.error ?? "Failed")); return; }
    onDone(
      action === "merge" ? t("“{name}” merged into “{target}”: {n} transactions moved.", { name: category.name, target: data.into?.name ?? "", n: data.moved ?? 0 })
      : action === "uncategorize" ? t("“{name}” deleted: {n} transactions are now in “{target}”.", { name: category.name, target: data.into?.name ?? "", n: data.moved ?? 0 })
      : action === "archive" ? t("“{name}” archived. Its transactions keep it.", { name: category.name })
      : t("“{name}” deleted.", { name: category.name }),
    );
  }

  const n = info?.impact;
  /** What happens to budgets / rules / group for the chosen action */
  const consequences: string[] = [];
  if (n && action) {
    if (n.budgets) consequences.push(
      action === "merge" ? t("{n} budgets move to the chosen category (limits are added up in months both have).", { n: n.budgets })
      : action === "archive" ? t("{n} budgets are kept for history.", { n: n.budgets })
      : t("{n} budgets are deleted.", { n: n.budgets }));
    if (n.rules) consequences.push(
      action === "merge" ? t("{n} auto-categorization rules now point to the chosen category.", { n: n.rules })
      : t("{n} auto-categorization rules are deleted.", { n: n.rules }));
    if (info?.category.group && action !== "archive") consequences.push(t("It leaves the group “{name}”.", { name: info.category.group.name }));
    if (n.recurring && action === "archive") consequences.push(t("{n} recurring transactions still use it — change them to stop new entries in this category.", { n: n.recurring }));
  }

  const OPTIONS: { id: RemovalAction; title: string; text: string; hidden?: boolean }[] = [
    { id: "delete", title: t("Delete"), text: t("No transaction uses it."), hidden: used > 0 },
    { id: "merge", title: t("Move to another category"), text: t("Reclassify all existing transactions.") },
    { id: "uncategorize", title: t("Remove categorization"), text: info?.uncategorized
        ? t("Keep the transactions, in “{name}”.", { name: info.uncategorized.name })
        : t("Keep the transactions, in “{name}”.", { name: t("Unknown") }), hidden: used === 0 || info?.category.isUncategorized },
    { id: "archive", title: t("Archive category"), text: t("Keep the history, but stop new uses."), hidden: !!info?.category.archivedAt },
  ];

  const confirmLabel = action === "merge" ? t("Move and delete") : action === "uncategorize" ? t("Uncategorize and delete")
    : action === "archive" ? t("Archive") : t("Delete");

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="mm-backdrop absolute inset-0 bg-slate-900/50 pointer-events-none" aria-hidden />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="mm-adaptive relative w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 outline-none">
        <h2 id={titleId} className="text-base font-semibold text-slate-900 dark:text-slate-100 break-words">
          {t("Delete category — {name}", { name: category.name })}
        </h2>

        {!info && !loadError && <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{t("Loading…")}</p>}
        {loadError && <p className="mt-3 text-sm text-red-700 dark:text-red-400">{loadError}</p>}

        {info && info.category.isTransfer && (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{t("The internal Transfer category can't be removed.")}</p>
        )}

        {info && !info.category.isTransfer && (<>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {used > 0
              ? t(used === 1 ? "This category is used by {n} transaction. What do you want to do?" : "This category is used by {n} transactions. What do you want to do?", { n: used })
              : t("No transaction uses this category.")}
          </p>

          <div role="radiogroup" aria-label={t("What to do")} className="mt-4 space-y-2">
            {OPTIONS.filter((o) => !o.hidden).map((o) => (
              <label key={o.id}
                className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${action === o.id
                  ? "border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/20"
                  : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}>
                <input type="radio" name={`${titleId}-action`} checked={action === o.id} onChange={() => { setAction(o.id); setError(""); }}
                  className="mt-0.5 accent-emerald-700" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{o.title}</span>
                  <span className="block text-[13px] text-slate-600 dark:text-slate-400">{o.text}</span>

                  {o.id === "merge" && action === "merge" && (
                    <span className="block mt-2 space-y-1.5">
                      {targets.length > 8 && (
                        <input type="search" value={targetSearch} onChange={(e) => setTargetSearch(e.target.value)}
                          placeholder={t("Search categories…")} aria-label={t("Search categories…")}
                          className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                      )}
                      <select value={targetId} onChange={(e) => { setTargetId(e.target.value); setError(""); }} aria-label={t("Category that receives the transactions")}
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                        <option value="">{t("Choose a category…")}</option>
                        {shownTargets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      {widened && (
                        <span className="block text-xs text-amber-700 dark:text-amber-400">
                          {t("“{name}” will be usable for both income and expenses, so it can take every transaction.", { name: target!.name })}
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>

          {consequences.length > 0 && (
            <ul className="mt-3 space-y-1 text-[13px] text-slate-600 dark:text-slate-400 list-disc pl-5">
              {consequences.map((c) => <li key={c}>{c}</li>)}
            </ul>
          )}
        </>)}

        {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-5">
          <button type="button" onClick={onClose} disabled={busy}
            className="px-4 py-2.5 sm:py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t("Cancel")}
          </button>
          {info && !info.category.isTransfer && action && (
            <button type="button" onClick={() => void apply()} disabled={busy || (action === "merge" && !target)}
              className={`px-4 py-2.5 sm:py-2 text-sm font-medium rounded-lg text-white transition-colors disabled:opacity-50 ${action === "archive" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-red-600 hover:bg-red-700"}`}>
              {busy ? "…" : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
