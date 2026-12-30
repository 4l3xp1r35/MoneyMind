"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/** One thing the bottom bar's "+" can create on the current screen. */
export interface AddAction {
  /** Stable within the screen. */
  id: string;
  /** Already translated. */
  label: string;
  /** Opens the screen's own form. */
  run: () => void;
  /** 16px glyph and its ink in the quick menu; a plain "+" in text ink by default. */
  icon?: React.ReactNode;
  tone?: string;
}

type Register = (path: string, actions: AddAction[]) => () => void;
const AddActionsContext = createContext<Register | null>(null);
export const AddActionsProvider = AddActionsContext.Provider;

/**
 * For <MobileShell>: what the screen at `pathname` registered.
 * `null` = nothing yet (still loading); an empty list = this view has nothing to create.
 * `register` never changes, so registering from an effect can't loop.
 */
export function useAddActionsHost(pathname: string) {
  const [entries, setEntries] = useState<{ path: string; actions: AddAction[] }[]>([]);
  const register = useCallback<Register>((path, actions) => {
    const entry = { path, actions };
    setEntries((all) => [...all, entry]);
    return () => setEntries((all) => all.filter((e) => e !== entry));
  }, []);
  // By path, so the screen being left never lends its actions to the next one
  const mine = entries.filter((e) => e.path === pathname);
  return { register, actions: mine.length ? mine.flatMap((e) => e.actions) : null };
}

/**
 * Hands the screen's create actions to the phone's "+". Does nothing on desktop.
 * One action opens at once; several open the quick menu. Pass `null` while their forms can't open yet.
 */
export function useAddActions(actions: AddAction[] | null) {
  const register = useContext(AddActionsContext);
  const path = usePathname() ?? "";
  const latest = useRef(actions);
  useEffect(() => { latest.current = actions; });
  // Re-register only when what is offered changes, not on every render
  const signature = actions && JSON.stringify(actions.map((a) => [a.id, a.label]));
  useEffect(() => {
    if (!register || signature === null) return;
    return register(path, (latest.current ?? []).map((a) => ({ ...a, run: () => latest.current?.find((x) => x.id === a.id)?.run() })));
  }, [register, path, signature]);
}

/** A screen's own "create" button: desktop only, since on the phone the bar's "+" does it. */
export function DesktopOnly({ children }: { children: React.ReactNode }) {
  return useContext(AddActionsContext) ? null : <>{children}</>;
}
