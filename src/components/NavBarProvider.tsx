"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useWorkspace } from "@/components/workspace";
import { DEFAULT_NAV, cleanNav, navCookieName, parseNav, serializeNav } from "@/lib/navBar";
import { modulesFor, type ModuleDef } from "@/lib/modules";

interface NavBarValue {
  /** The modules in the bar, in order. */
  items: ModuleDef[];
  /** Every module that can be in the bar (Settings lives in the profile header instead). */
  options: ModuleDef[];
  setItems: (ids: readonly string[]) => void;
  reset: () => void;
  isDefault: boolean;
}

const NavBarContext = createContext<NavBarValue | null>(null);

const readCookie = (name: string) => document.cookie.split("; ").find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const writeCookie = (name: string, value: string) => { document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`; };

/** The user's bottom-bar choice, shared by the bar and Settings: a change shows everywhere at once. */
export function NavBarProvider({ initial, children }: { initial?: string; children: React.ReactNode }) {
  const { kind } = useWorkspace();
  const userId = useSession().data?.user?.id;
  const options = useMemo(() => modulesFor(kind).filter((m) => m.family !== "system"), [kind]);
  const known = useMemo(() => options.map((m) => m.id), [options]);
  const [ids, setIds] = useState(() => parseNav(initial, known));

  // Another user signed in without a reload → their bar. Writing it again renews the cookie's year.
  useEffect(() => {
    if (!userId) return;
    const saved = readCookie(navCookieName(userId));
    setIds(parseNav(saved, known));
    if (saved) writeCookie(navCookieName(userId), saved);
  }, [userId, known]);

  const setItems = useCallback((next: readonly string[]) => {
    const clean = cleanNav(next, known);
    setIds(clean);
    if (userId) writeCookie(navCookieName(userId), serializeNav(clean));
  }, [known, userId]);

  const value = useMemo<NavBarValue>(() => ({
    items: ids.map((id) => options.find((m) => m.id === id)!),
    options,
    setItems,
    reset: () => setItems(DEFAULT_NAV),
    isDefault: serializeNav(ids) === serializeNav(DEFAULT_NAV),
  }), [ids, options, setItems]);

  return <NavBarContext.Provider value={value}>{children}</NavBarContext.Provider>;
}

export function useNavBar() {
  const ctx = useContext(NavBarContext);
  if (!ctx) throw new Error("useNavBar must be used inside <NavBarProvider>");
  return ctx;
}
