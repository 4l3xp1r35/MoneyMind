"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

type Action = { label: string; run: () => void };
type Ctx = { set: (a: Action | null) => void };

const BarActionContext = createContext<Ctx | null>(null);

/** Holds the screen's primary action for <MobileNav> (used by <MobileScreen>). */
export function useBarActionHost() {
  const [action, setAction] = useState<Action | null>(null);
  return { action, provider: (children: React.ReactNode) => <BarActionContext.Provider value={{ set: setAction }}>{children}</BarActionContext.Provider> };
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
