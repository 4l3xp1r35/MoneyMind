"use client";

import { useAppHref } from "@/hooks/useAppHref";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/components/I18nProvider";
import type { MessageKey } from "@/lib/i18n/dictionaries";

interface RawItem { id: string; done: boolean; count: number; href: string }
interface SetupItem extends RawItem { title: string; description: string; action: string }

const DISMISS_KEY = "moneymind:setup-reminder-dismissed";

function readDismissed(): string | null {
  try { return localStorage.getItem(DISMISS_KEY); } catch { return null; }
}
function writeDismissed(value: string | null) {
  try { if (value) localStorage.setItem(DISMISS_KEY, value); else localStorage.removeItem(DISMISS_KEY); } catch { /* storage unavailable */ }
}

/**
 * Setup reminder.
 * - "full": every task with its status, plus "Run setup again" (Settings).
 * - "banner": compact reminder of pending tasks, hideable (Dashboard).
 */
export default function SetupChecklist({ variant = "full" }: { variant?: "full" | "banner" }) {
  const { t } = useI18n();
  const appHref = useAppHref();
  const [raw, setRaw] = useState<RawItem[] | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    setDismissed(readDismissed());
    fetch("/api/onboarding")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: RawItem[] }) => setRaw(d.items))
      .catch(() => setRaw([]));
  }, []);

  if (!raw) return null;

  const k = (id: string, part: string) => `setup.${id}.${part}` as MessageKey;
  const items: SetupItem[] = raw.map((i) => ({
    ...i,
    title: t(k(i.id, "title")),
    description: t(k(i.id, i.done ? "done" : "todo"), { n: i.count }),
    action: t(k(i.id, "action")),
  }));

  const pending = items.filter((i) => !i.done);
  const doneCount = items.length - pending.length;
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 100;

  if (variant === "banner") {
    // Hidden until the set of pending tasks changes, so new reminders still show up
    const signature = pending.map((i) => i.id).join(",");
    if (pending.length === 0 || dismissed === signature) return null;
    const next = pending[0];
    return (
      <div className="mb-6 rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
            {t("setup.banner", { done: doneCount, total: items.length })}
          </p>
          <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
            {t("setup.next")} <strong>{next.title}</strong> — {next.description}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link href={next.href} className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors">
            {next.action}
          </Link>
          <Link href={appHref("/settings?tab=setup")} className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline">
            {t("setup.seeAll")}
          </Link>
          <button
            onClick={() => { writeDismissed(signature); setDismissed(signature); }}
            className="text-xs text-slate-500 dark:text-slate-400 hover:underline"
          >
            {t("setup.hide")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("setup.progress")}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("setup.doneOf", { done: doneCount, total: items.length })}</p>
          </div>
          <Link href="/onboarding?restart=1"
            className="px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t("setup.runAgain")}
          </Link>
        </div>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <ul className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-3 p-4">
            <span className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold ${i.done ? "bg-emerald-700 text-white" : "border-2 border-slate-300 dark:border-slate-600"}`}>
              {i.done ? "✓" : ""}
            </span>
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-medium ${i.done ? "text-slate-500" : "text-slate-800 dark:text-slate-100"}`}>{i.title}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{i.description}</p>
            </div>
            <Link href={i.href}
              className={`shrink-0 text-xs font-medium hover:underline ${i.done ? "text-slate-500" : "text-emerald-700 dark:text-emerald-400"}`}>
              {i.done ? t("setup.open") : i.action} →
            </Link>
          </li>
        ))}
      </ul>

      {dismissed && (
        <button onClick={() => { writeDismissed(null); setDismissed(null); }} className="text-xs text-slate-500 dark:text-slate-400 hover:underline">
          {t("setup.showReminder")}
        </button>
      )}
    </div>
  );
}
