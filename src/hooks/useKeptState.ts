"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { usePathname } from "next/navigation";
import { isMobilePath } from "@/lib/mobileRoutes";

/** In memory only: gone on reload or sign-out, and never written on the server (effects don't run there). */
const kept = new Map<string, unknown>();

/**
 * useState that survives leaving the screen: coming back through the navigation bar
 * finds the same month, filter or tab. Phone app only: on the desktop it is a plain useState. `key` must be unique in the app.
 */
export function useKeptState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const phone = isMobilePath(usePathname());
  const [value, setValue] = useState<T>(() => (phone && kept.has(key) ? (kept.get(key) as T) : initial instanceof Function ? initial() : initial));
  useEffect(() => { if (phone) kept.set(key, value); }, [phone, key, value]);
  return [value, setValue];
}
