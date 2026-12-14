"use client";

import { useEffect, useState } from "react";
import { applyTheme, readTheme, saveTheme, type ThemePreference } from "@/lib/theme";

export function useTheme() {
  const [theme, setTheme] = useState<ThemePreference>("system");

  useEffect(() => {
    setTheme(readTheme());
    const onChange = (e: Event) => setTheme((e as CustomEvent<ThemePreference>).detail);
    window.addEventListener("themechange", onChange);
    return () => window.removeEventListener("themechange", onChange);
  }, []);

  return { theme, setTheme: saveTheme };
}

/**
 * Mounted once at the root: with "System" chosen, the page (and the Android/iOS system bars)
 * follow the device when it switches between light and dark, on every screen.
 */
export function useSystemThemeSync() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => { if (readTheme() === "system") applyTheme("system"); };
    mq.addEventListener("change", onSystem);
    return () => mq.removeEventListener("change", onSystem);
  }, []);
}
