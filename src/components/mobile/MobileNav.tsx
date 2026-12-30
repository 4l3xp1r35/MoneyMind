"use client";

import { createPortal } from "react-dom";
import { useMobileShell } from "@/components/mobile/MobileShell";

/**
 * A screen's own actions, shown in a row on top of the bottom bar's tabs.
 * Build them from barPrimary / barSecondary / barDanger. The bar itself lives in <MobileShell>.
 */
export default function MobileNav({ children }: { children?: React.ReactNode }) {
  const slot = useMobileShell()?.slot;
  return slot ? createPortal(children, slot) : null;
}

/** Every control in the bar: 48px tall, one corner radius. */
const BAR_BASE = "mm-press h-12 rounded-xl inline-flex items-center justify-center font-semibold text-[17px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-40";
/** The screen's one primary action (New …): filled brand. */
export const barPrimary = `${BAR_BASE} flex-1 gap-2 px-4 bg-emerald-700 text-white active:bg-emerald-800`;
/** Other actions in the bar: the raised surface; add a text colour for meaning (money out, fuel…). */
export const barSecondary = `${BAR_BASE} flex-1 gap-2 px-4 bg-white dark:bg-slate-900 active:bg-slate-200 dark:active:bg-slate-800`;
/** Destructive confirmation while selecting (Delete 3). */
export const barDanger = `${BAR_BASE} flex-1 gap-2 px-4 bg-red-600 text-white active:bg-red-700`;

/** Space to leave at the bottom of a mobile screen: the bar's real height (measured by <MobileShell>) and a little air. */
export const MOBILE_NAV_PADDING = "calc(var(--mm-nav-h, calc(4.25rem + env(safe-area-inset-bottom))) + 1rem)";
