"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import { confirmDialog } from "@/components/ConfirmDialog";
import BackToClose from "@/components/BackToClose";
import { DesktopOnly, useAddActions } from "@/components/mobile/AddActions";
import MoreMenu from "@/components/MoreMenu";
import LoadError from "@/components/ui/LoadError";
interface Goal {
  id: string;
  name: string;
  emoji: string;
  targetAmount: number;
  savedAmount: number;
  deadline: string | null;
  color: string;
}

const PRESET_COLORS = ["#6366f1","#10b981","#f59e0b","#ef4444","#3b82f6","#8b5cf6","#ec4899","#14b8a6"];

function fmt(n: number) {
  return formatMoney(n);
}

function daysLeft(deadline: string) {
  const diff = new Date(deadline).getTime() - Date.now();
  return Math.ceil(diff / 86_400_000);
}

// ── Modal ────────────────────────────────────────────────────────────────────
function GoalModal({ initial, onClose, onSaved }: { initial: Goal | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [name,    setName]    = useState(initial?.name          ?? "");
  const [emoji,   setEmoji]   = useState(initial?.emoji         ?? "🎯");
  const [target,  setTarget]  = useState(initial?.targetAmount?.toString() ?? "");
  const [saved,   setSaved]   = useState(initial?.savedAmount?.toString()  ?? "");
  const [deadline,setDeadline]= useState(initial?.deadline ? initial.deadline.slice(0,10) : "");
  const [color,   setColor]   = useState(initial?.color         ?? "#6366f1");
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState("");
  const ref = useRef<HTMLDivElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !target) return setError(t("Name and target amount are required."));
    setSaving(true);
    setError("");
    try {
      const url    = initial ? `/api/goals/${initial.id}` : "/api/goals";
      const method = initial ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), emoji, targetAmount: parseFloat(target), savedAmount: parseFloat(saved || "0"), deadline: deadline || null, color }),
      });
      if (!res.ok) { const j = await res.json(); throw new Error(j.error ?? "Failed"); }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Unknown error"));
    } finally { setSaving(false); }
  }

  return (
    <div ref={ref} onClick={(e) => e.target === ref.current && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45">
      <BackToClose onClose={onClose} />
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md mx-4 p-6">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100 mb-5">{initial ? t("Edit Goal") : t("New Goal")}</h2>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[64px_1fr] gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Emoji")}</label>
              <input value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={2}
                className="w-full px-2 py-2 text-xl text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Goal Name *")}</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Buy a car, Emergency fund…")}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Target Amount (€) *")}</label>
              <input type="number" step="any" min="0" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="10000"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Saved So Far (€)")}</label>
              <input type="number" step="any" min="0" value={saved} onChange={(e) => setSaved(e.target.value)} placeholder="0"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Deadline (optional)")}</label>
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">{t("Color")}</label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-transform ${color === c ? "scale-125 ring-2 ring-offset-2 ring-slate-400" : ""}`}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">{t("Cancel")}</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">
              {saving ? t("Saving…") : initial ? t("Save Changes") : t("Create Goal")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Goal Card ─────────────────────────────────────────────────────────────────
function GoalCard({ goal, onEdit, onDelete }: { goal: Goal; onEdit: (g: Goal) => void; onDelete: (id: string) => void }) {
  const { t } = useI18n();
  const pct      = goal.targetAmount > 0 ? Math.min((goal.savedAmount / goal.targetAmount) * 100, 100) : 0;
  const done     = pct >= 100;
  const days     = goal.deadline ? daysLeft(goal.deadline) : null;
  const overdue  = days !== null && days < 0;

  return (
    <li className="py-4 flex items-start gap-3">
      <span className="text-xl leading-7 w-7 text-center shrink-0" aria-hidden>{goal.emoji}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{goal.name}</p>
          <span className="text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">{pct.toFixed(0)}%</span>
        </div>
        <div className="w-full h-1.5 bg-slate-200/70 dark:bg-slate-800 rounded-full my-2">
          <div className="h-1.5 rounded-full mm-progress" style={{ width: `${pct}%`, backgroundColor: goal.color }} />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {t("{amount} saved", { amount: fmt(goal.savedAmount) })} · {t("of {amount}", { amount: fmt(goal.targetAmount) })}
          {done ? (
            <> · <span className="text-emerald-700 dark:text-emerald-400 font-medium">{t("Completed!")}</span></>
          ) : days !== null ? (
            <> · <span className={overdue ? "text-red-700 dark:text-red-400 font-medium" : ""}>{overdue ? t("{0}d overdue", { 0: Math.abs(days) }) : t("{0}d left", { 0: days })}</span></>
          ) : null}
        </p>
      </div>
      <MoreMenu label={t("Goal options")} items={[
        { label: t("Edit"), onSelect: () => onEdit(goal) },
        { label: t("Delete"), onSelect: () => onDelete(goal.id), danger: true },
      ]} />
    </li>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function GoalsPage() {
  const { t } = useI18n();
  const [goals,   setGoals]   = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal,   setModal]   = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);

  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/goals");
      if (!res.ok) throw new Error(String(res.status));
      setGoals(await res.json());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useAddActions([{ id: "goal", label: t("New Goal"), run: () => setModal(true) }]);

  async function handleDelete(id: string) {
    if (!(await confirmDialog(t("Delete this goal?")))) return;
    await fetch(`/api/goals/${id}`, { method: "DELETE" });
    load();
  }

  const totalSaved  = goals.reduce((s, g) => s + g.savedAmount,  0);
  const totalTarget = goals.reduce((s, g) => s + g.targetAmount, 0);
  const doneCount   = goals.filter((g) => g.savedAmount >= g.targetAmount).length;

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto">
      {(modal || editing) && (
        <GoalModal
          initial={editing}
          onClose={() => { setModal(false); setEditing(null); }}
          onSaved={() => { setModal(false); setEditing(null); load(); }}
        />
      )}

      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Goals")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("Track your savings targets")}</p>
        </div>
        <DesktopOnly>
          <button onClick={() => setModal(true)} className="flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors shadow-sm">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            {t("New Goal")}
          </button>
        </DesktopOnly>
      </div>

      {/* Summary */}
      {!loading && goals.length > 0 && (
        <div className="flex flex-wrap gap-x-8 gap-y-3 mb-6">
          {[
            { label: "Total Saved",   value: fmt(totalSaved),  color: "text-emerald-700 dark:text-emerald-400" },
            { label: "Total Target",  value: fmt(totalTarget), color: "text-slate-700 dark:text-slate-200" },
            { label: "Goals Reached", value: `${doneCount} / ${goals.length}`, color: "text-slate-700 dark:text-slate-200" },
          ].map((s) => (
            <div key={s.label}>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mb-0.5">{t(s.label)}</p>
              <p className={`text-lg font-semibold tabular-nums ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="max-w-2xl space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />)}
        </div>
      ) : failed ? (
        <LoadError title={t("Couldn't load your goals")} onRetry={() => { setLoading(true); void load(); }} />
      ) : goals.length === 0 ? (
        <div className="py-24 text-center">
          <p className="text-lg font-semibold text-slate-700 dark:text-slate-300">{t("No goals yet")}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">{t("Set a savings target and track your progress")}</p>
          <button onClick={() => setModal(true)} className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors">
            {t("Create your first goal")}
          </button>
        </div>
      ) : (
        <ul className="max-w-2xl divide-y divide-slate-200 dark:divide-slate-800">
          {goals.map((g) => (
            <GoalCard key={g.id} goal={g} onEdit={(g) => setEditing(g)} onDelete={handleDelete} />
          ))}
        </ul>
      )}
    </div>
  );
}
