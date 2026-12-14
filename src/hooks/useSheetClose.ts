"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** How long a sheet takes to leave; matches --dur-leave in globals.css. */
export const SHEET_LEAVE_MS = 180;

/**
 * Lets a bottom sheet play its exit before it unmounts.
 * `close(then?)` marks the sheet as closing (it gets `data-closing`); `then` (default `onClose`)
 * runs when the sheet's exit animation ends — spread `onAnimationEnd` on the sheet element.
 * If nothing animates (or the tab is hidden) it runs at once / after a safety delay.
 * Repeated calls while closing are ignored.
 */
export function useSheetClose(onClose: () => void, getSheet?: () => HTMLElement | null) {
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; }, [onClose]);
  const pending = useRef<(() => void) | null>(null);
  const safety = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(safety.current), []);

  const finish = useCallback(() => {
    const run = pending.current;
    if (!run) return;
    pending.current = null;
    window.clearTimeout(safety.current);
    run();
  }, []);

  const close = useCallback((then?: () => void) => {
    if (pending.current) return;
    pending.current = then ?? (() => latest.current());
    setClosing(true);
    // No exit animation to wait for (e.g. it was overridden): finish on the next frame
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = getSheet?.();
      if (el && typeof el.getAnimations === "function" && el.getAnimations().length === 0) finish();
    }));
    safety.current = window.setTimeout(finish, 1000);
  }, [finish, getSheet]);

  const onAnimationEnd = useCallback((e: React.AnimationEvent) => {
    if (e.target === e.currentTarget && pending.current) finish();
  }, [finish]);

  return { closing, close, onAnimationEnd };
}
