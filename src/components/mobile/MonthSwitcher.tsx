"use client";

import { useRef } from "react";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";

/** "YYYY-MM" for the current month (local time). */
export function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Moves a "YYYY-MM" key by `n` months. */
export function shiftMonth(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** The last `count` month keys ending at the current month, oldest first. */
export function recentMonthKeys(count: number): string[] {
  const now = currentMonthKey();
  return Array.from({ length: count }, (_, i) => shiftMonth(now, i - count + 1));
}

export function formatMonth(key: string, style: "long" | "short" = "long"): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(intlLocale(), style === "long" ? { month: "long", year: "numeric" } : { month: "short" });
}

/** Touches that start this close to the screen's edge belong to the system's back gesture. */
const EDGE_SWIPE_PX = 24;

/** Swipe left → next month, swipe right → previous month. Spread the result onto any element. */
export function useMonthSwipe(month: string, onChange: (m: string) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const isCurrent = month >= currentMonthKey();
  return {
    // Swipes from the screen's left edge are the system's Back, not the previous month
    onTouchStart: (e: React.TouchEvent) => { const p = e.touches[0]; start.current = p.clientX <= EDGE_SWIPE_PX ? null : { x: p.clientX, y: p.clientY }; },
    // An interrupted gesture (system swipe, incoming call) must not leave a stale start point
    onTouchCancel: () => { start.current = null; },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x;
      const dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return; // not a horizontal swipe
      if (dx > 0) onChange(shiftMonth(month, -1));
      else if (!isCurrent) onChange(shiftMonth(month, 1));
    },
  };
}

/** ‹ December 2026 › with a "This month" shortcut when looking at another month. Shared by the phone feed, the dashboard and the budget. */
export default function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const { t } = useI18n();
  const isCurrent = month >= currentMonthKey();
  const arrow = "shrink-0 w-11 h-11 -my-1 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200/70 dark:active:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-brand";

  // Compact and borderless: ‹ December 2026 ›, left-aligned with the content
  return (
    <div className="flex items-center -ml-3">
      <button onClick={() => onChange(shiftMonth(month, -1))} aria-label={t("Previous month")} className={arrow}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
      </button>
      <p aria-live="polite" className="min-w-0 px-0.5 text-base font-semibold text-slate-900 dark:text-slate-100 capitalize truncate">{formatMonth(month)}</p>
      <button onClick={() => onChange(shiftMonth(month, 1))} disabled={isCurrent} aria-label={t("Next month")} className={arrow}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
      </button>
      {/* Beside the switcher, not under it: going back doesn't make the header taller */}
      {!isCurrent && (
        <button type="button" onClick={() => onChange(currentMonthKey())}
          className="shrink-0 min-h-11 px-2 rounded-xl text-sm font-semibold text-brand dark:text-brand-lit hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200/60 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-brand">
          {t("This month")}
        </button>
      )}
    </div>
  );
}
