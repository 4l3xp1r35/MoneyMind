"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Tells a single tap/click apart from a double one on list items.
 * `tap(id, single, double)` waits `delay` ms before running `single`; a second
 * tap on the same id within that window runs `double` instead.
 */
export function useDoubleTap(delay = 260) {
  const pending = useRef<{ id: string; timer: ReturnType<typeof setTimeout>; single: () => void } | null>(null);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current.timer); }, []);

  return useCallback((id: string, single: () => void, double: () => void) => {
    const p = pending.current;
    if (p) {
      clearTimeout(p.timer);
      pending.current = null;
      if (p.id === id) { double(); return; }
      p.single(); // a quick tap on another item: don't swallow the first one
    }
    const timer = setTimeout(() => { pending.current = null; single(); }, delay);
    pending.current = { id, timer, single };
  }, [delay]);
}

/** Stops a double-click from highlighting the text under the cursor. */
export const noDoubleClickSelect = (e: React.MouseEvent) => { if (e.detail > 1) e.preventDefault(); };
