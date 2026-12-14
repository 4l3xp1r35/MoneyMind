"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

type Action = { label: string; run: () => void };
type Ctx = { set: (a: Action | null) => void };

const BarActionContext = createContext<Ctx | null>(null);

/**
 * Holds the screen's primary action for <MobileNav> (used by <MobileScreen>).
 * The context value is stable: a new one per render would re-run every <BarAction>'s effect,
 * which sets the action again, which re-renders the host: an endless render loop.
 */
export function useBarActionHost() {
  const [action, setAction] = useState<Action | null>(null);
  const ctx = useMemo<Ctx>(() => ({ set: setAction }), []);
  const provider = useCallback((children: React.ReactNode) => <BarActionContext.Provider value={ctx}>{children}</BarActionContext.Provider>, [ctx]);
  return { action, provider };
}

/**
 * A screen's primary action ("New account", "New goal"…).
 * On the phone (inside <MobileScreen>) it moves into the bottom bar, within thumb reach;
 * on desktop it renders `children` (the header button) where it stands.
 */
export default function BarAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  const ctx = useContext(BarActionContext);
  const latest = useRef(onClick);
  latest.current = onClick;
  useEffect(() => {
    if (!ctx) return;
    ctx.set({ label, run: () => latest.current() });
    return () => ctx.set(null);
  }, [ctx, label]);
  return ctx ? null : <>{children}</>;
}
