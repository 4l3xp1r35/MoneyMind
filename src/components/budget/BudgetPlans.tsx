"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useKeptState } from "@/hooks/useKeptState";
import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import { confirmDialog } from "@/components/ConfirmDialog";
import BackToClose from "@/components/BackToClose";
import Icon from "@/components/Icon";
import { DesktopOnly, useAddActions } from "@/components/mobile/AddActions";
import MoreMenu from "@/components/MoreMenu";
import LoadError from "@/components/ui/LoadError";
import PlanWheel from "@/components/budget/PlanWheel";
import PlanItemModal, { type PlanItemDraft } from "@/components/budget/PlanItemModal";
import { PLAN_LIMITS, PLAN_PALETTE, planToSvg, planToText, sliceColor, wheelSlices } from "@/lib/budgetPlans";
import { downloadImage, openWhatsApp, printPlan, shareImage } from "@/lib/sharePlan";

interface PlanItem { id: string; name: string; amount: number | null; note: string | null }
interface Plan { id: string; name: string; note: string | null; color: string; items: PlanItem[] }

/** A category group of the monthly budget, offered as a starting point for a new plan. */
export interface PlanSourceGroup { id: string; name: string; categories: { name: string; limit: number | null }[] }

const input = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500";
const ghostBtn = "inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50";

async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

// ── New / rename plan ────────────────────────────────────────────────────────
function PlanModal({ initial, groups, onClose, onSave }: {
  initial: Plan | null;
  groups: PlanSourceGroup[];
  onClose: () => void;
  onSave: (name: string, color: string, groupId: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? PLAN_PALETTE[0]);
  const [groupId, setGroupId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const finalName = name.trim() || groups.find((g) => g.id === groupId)?.name || "";
    if (!finalName) return setError(t("Give it a name."));
    setSaving(true);
    try { await onSave(finalName, color, groupId); } catch (err) {
      setError(err instanceof Error ? err.message : t("Something went wrong"));
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/45 pointer-events-none" />
      <div role="dialog" aria-modal="true" aria-labelledby="plan-title"
        className="relative bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-sm border border-slate-200 dark:border-slate-700 pb-[env(safe-area-inset-bottom)]">
        <form onSubmit={submit} className="px-6 py-5 space-y-4">
          <h2 id="plan-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">{initial ? t("Edit plan") : t("New plan")}</h2>
          <div>
            <label htmlFor="plan-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Name")}</label>
            <input id="plan-name" autoFocus value={name} maxLength={PLAN_LIMITS.name} onChange={(e) => setName(e.target.value)}
              placeholder={t("House, Gym, Car…")} className={input} />
          </div>
          {!initial && groups.length > 0 && (
            <div>
              <label htmlFor="plan-source" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Start from")}</label>
              <select id="plan-source" value={groupId} onChange={(e) => setGroupId(e.target.value)} className={input}>
                <option value="">{t("An empty wheel")}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{t("Group: {name}", { name: g.name })} ({g.categories.length})</option>)}
              </select>
              {groupId && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Its categories become slices, with this month's budget as the amount. You can change them freely.")}</p>}
            </div>
          )}
          <fieldset>
            <legend className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">{t("Color")}</legend>
            <div className="flex gap-2 flex-wrap">
              {PLAN_PALETTE.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)} aria-label={c} aria-pressed={color === c}
                  className={`w-7 h-7 rounded-full ${color === c ? "ring-2 ring-offset-2 ring-emerald-600 dark:ring-offset-slate-900" : ""}`} style={{ backgroundColor: c }} />
              ))}
            </div>
          </fieldset>
          {error && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800">{t("Cancel")}</button>
            <button type="submit" disabled={saving} className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">
              {saving ? t("Saving…") : initial ? t("Save") : t("Create plan")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Plans view ───────────────────────────────────────────────────────────────
export default function BudgetPlans({ groups }: { groups: PlanSourceGroup[] }) {
  const { t } = useI18n();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useKeptState<string | null>("budget.plan", null);
  const [planModal, setPlanModal] = useState<"new" | "edit" | null>(null);
  /** index of the item being edited; -1 = adding one */
  const [itemModal, setItemModal] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [noteState, setNoteState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const { plans } = await api<{ plans: Plan[] }>("/api/budget/plans", "GET");
      setPlans(plans);
      setSelectedId((cur) => (cur && plans.some((p) => p.id === cur) ? cur : plans[0]?.id ?? null));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [setSelectedId]);
  useEffect(() => { load(); }, [load]);

  const plan = plans.find((p) => p.id === selectedId) ?? null;
  useEffect(() => { setNote(plan?.note ?? ""); setNoteState("idle"); }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const replace = (p: Plan) => setPlans((list) => list.map((x) => (x.id === p.id ? p : x)));
  const flash = (msg: string) => {
    setStatus(msg);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(""), 4000);
  };

  async function savePlan(name: string, color: string, groupId: string) {
    if (planModal === "edit" && plan) {
      replace(await api<Plan>(`/api/budget/plans/${plan.id}`, "PATCH", { name, color }));
    } else {
      const g = groups.find((x) => x.id === groupId);
      const items = (g?.categories ?? []).slice(0, PLAN_LIMITS.items).map((c) => ({ name: c.name, amount: c.limit }));
      const created = await api<Plan>("/api/budget/plans", "POST", { name, color, items });
      setPlans((list) => [...list, created]);
      setSelectedId(created.id);
    }
    setPlanModal(null);
  }

  async function saveItems(items: PlanItemDraft[]) {
    if (!plan) return;
    replace(await api<Plan>(`/api/budget/plans/${plan.id}`, "PATCH", { items }));
  }
  const drafts = (p: Plan): PlanItemDraft[] => p.items.map(({ name, amount, note }) => ({ name, amount, note }));

  async function saveItem(item: PlanItemDraft) {
    if (!plan || itemModal === null) return;
    const list = drafts(plan);
    if (itemModal < 0) list.push(item); else list[itemModal] = item;
    await saveItems(list);
    setItemModal(null);
  }

  async function deleteItem() {
    if (!plan || itemModal === null || itemModal < 0) return;
    const name = plan.items[itemModal]?.name ?? "";
    if (!(await confirmDialog(t("Remove “{name}” from the plan?", { name })))) return;
    try {
      await saveItems(drafts(plan).filter((_, i) => i !== itemModal));
      setItemModal(null);
    } catch (err) {
      flash(err instanceof Error ? err.message : t("Something went wrong"));
    }
  }

  async function deletePlan() {
    if (!plan) return;
    if (!(await confirmDialog(t("Delete the plan “{name}”?", { name: plan.name })))) return;
    try {
      await api(`/api/budget/plans/${plan.id}`, "DELETE");
      setPlans((list) => list.filter((p) => p.id !== plan.id));
      setSelectedId(plans.find((p) => p.id !== plan.id)?.id ?? null);
    } catch (err) {
      flash(err instanceof Error ? err.message : t("Something went wrong"));
    }
  }

  async function saveNote() {
    if (!plan || (note.trim() || null) === (plan.note ?? null)) return;
    setNoteState("saving");
    try {
      replace(await api<Plan>(`/api/budget/plans/${plan.id}`, "PATCH", { note }));
      setNoteState("saved");
    } catch {
      setNoteState("error");
    }
  }

  // Sharing
  const labels = useMemo(() => ({ total: t("Total"), noAmount: "—", madeWith: "MoneyMind" }), [t]);
  const sharePlan = plan && { name: plan.name, note: note.trim() || null, color: plan.color, items: plan.items };
  async function run(fn: () => Promise<unknown> | void) {
    setBusy(true);
    try { await fn(); } catch { flash(t("Couldn't create the image.")); } finally { setBusy(false); }
  }
  const onShareImage = () => run(async () => {
    const r = await shareImage(planToSvg(sharePlan!, formatMoney, labels), sharePlan!.name, planToText(sharePlan!, formatMoney, labels));
    if (r === "downloaded") flash(t("This browser can't share images — the image was downloaded instead."));
  });

  // The phone's "+": a new plan, or an item in the plan on show
  useAddActions(loading ? null : failed ? [] : [
    { id: "plan", label: t("New plan"), run: () => setPlanModal("new") },
    ...(plan && plan.items.length < PLAN_LIMITS.items ? [{ id: "item", label: t("Add an item"), run: () => setItemModal(-1), icon: <Icon name="list" /> }] : []),
  ]);

  if (loading) return <div className="h-80 max-w-3xl rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse motion-reduce:animate-none" />;
  if (failed) return <LoadError title={t("Couldn't load your plans")} onRetry={() => { setLoading(true); void load(); }} />;

  const editing = plan && itemModal !== null && itemModal >= 0 ? plan.items[itemModal] : null;
  const slices = plan ? wheelSlices(plan.items, plan.color) : null;

  return (
    <div>
      {/* Plan picker */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 -mx-1 px-1 mb-4" role="tablist" aria-label={t("Plans")}>
        {plans.map((p) => (
          <button key={p.id} role="tab" aria-selected={p.id === selectedId} onClick={() => setSelectedId(p.id)}
            className={`shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${p.id === selectedId
              ? "border-emerald-600 text-slate-900 dark:text-slate-100 bg-emerald-50/60 dark:bg-emerald-950/30"
              : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
            <span className="max-w-[12rem] truncate">{p.name}</span>
          </button>
        ))}
        <DesktopOnly>
          <button onClick={() => setPlanModal("new")}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30">
            <span aria-hidden>+</span> {t("New plan")}
          </button>
        </DesktopOnly>
      </div>

      {!plan ? (
        <div className="py-16 text-center max-w-md mx-auto">
          <p className="text-lg font-semibold text-slate-700 dark:text-slate-300">{t("Plan anything as a wheel")}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">
            {t("A house (insurance, IMI, water, electricity…) or the gym. Each slice is a note, with an amount if you want one. Share it as an image or on WhatsApp.")}
          </p>
          <button onClick={() => setPlanModal("new")} className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg">
            {t("Create your first plan")}
          </button>
        </div>
      ) : (
        <section aria-label={plan.name}>
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">{plan.name}</h2>
            <MoreMenu label={t("Plan options")} items={[
              { label: t("Rename / colour"), onSelect: () => setPlanModal("edit") },
              { label: t("Delete plan"), onSelect: deletePlan, danger: true },
            ]} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-6 lg:gap-10 items-start">
            <div>
              <PlanWheel name={plan.name} color={plan.color} items={plan.items} onEdit={(i) => setItemModal(i)} onAdd={() => setItemModal(-1)} />
              {slices && slices.mode === "equal" && plan.items.some((i) => i.amount) && (
                <p className="text-xs text-center text-slate-500 dark:text-slate-400 mt-2">{t("Slices are equal until every item has an amount.")}</p>
              )}
            </div>

            <div className="space-y-6">
              {/* Items */}
              <div>
                {plan.items.length > 0 && (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {plan.items.map((it, i) => (
                      <li key={it.id}>
                        <button onClick={() => setItemModal(i)} className="w-full flex items-start gap-3 py-2.5 px-1 text-left rounded hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <span className="mt-1.5 w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: slices?.slices[i]?.color ?? sliceColor(plan.color, i) }} />
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm text-slate-800 dark:text-slate-100 truncate">{it.name}</span>
                            {it.note && <span className="block text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{it.note}</span>}
                          </span>
                          <span className="text-sm tabular-nums font-semibold text-slate-700 dark:text-slate-200 shrink-0">{it.amount ? formatMoney(it.amount) : ""}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {plan.items.length < PLAN_LIMITS.items && (
                  <DesktopOnly><button onClick={() => setItemModal(-1)} className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline">+ {t("Add an item")}</button></DesktopOnly>
                )}
              </div>

              {/* The plan's own notes / objectives */}
              <div>
                <label htmlFor="plan-note" className="flex items-baseline justify-between text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                  {t("Notes and objectives")}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400" aria-live="polite">
                    {noteState === "saving" ? t("Saving…") : noteState === "saved" ? t("Saved") : noteState === "error" ? <span className="text-red-700 dark:text-red-400">{t("Not saved")}</span> : ""}
                  </span>
                </label>
                <textarea id="plan-note" rows={4} value={note} maxLength={PLAN_LIMITS.note}
                  onChange={(e) => { setNote(e.target.value); setNoteState("idle"); }} onBlur={saveNote}
                  placeholder={t("What is this plan for? E.g. buy a house by 2028, keep the gym under €50/month…")}
                  className={`${input} resize-y`} />
              </div>

              {/* Share */}
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">{t("Share")}</p>
                <div className="flex flex-wrap gap-2">
                  <button disabled={busy} onClick={onShareImage} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">
                    {t("Share image")}
                  </button>
                  <button disabled={busy} onClick={() => openWhatsApp(planToText(sharePlan!, formatMoney, labels))} className={ghostBtn}>WhatsApp</button>
                  <button disabled={busy} onClick={() => run(() => downloadImage(planToSvg(sharePlan!, formatMoney, labels), plan.name))} className={ghostBtn}>{t("Download image")}</button>
                  <button disabled={busy} onClick={() => printPlan(planToSvg(sharePlan!, formatMoney, labels), plan.name)} className={ghostBtn}>{t("Print / PDF")}</button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2" aria-live="polite">
                  {status || t("“Share image” opens your phone's share menu, so you can send it on WhatsApp — to someone or to yourself.")}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {planModal && (
        <PlanModal initial={planModal === "edit" ? plan : null} groups={groups} onClose={() => setPlanModal(null)} onSave={savePlan} />
      )}
      {plan && itemModal !== null && (
        <PlanItemModal
          key={`${plan.id}:${itemModal}`}
          initial={editing ? { name: editing.name, amount: editing.amount, note: editing.note } : null}
          onClose={() => setItemModal(null)}
          onSave={saveItem}
          onDelete={editing ? deleteItem : undefined}
        />
      )}
    </div>
  );
}
