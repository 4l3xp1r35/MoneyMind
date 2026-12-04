"use client";

import { useEffect, useState } from "react";
import { applyTheme, readTheme, saveTheme, type ThemePreference } from "@/lib/theme";

export function useTheme() {
  const [theme, setTheme] = useState<ThemePreference>("system");

  useEffect(() => {
    setTheme(readTheme());
    const onChange = (e: Event) => setTheme((e as CustomEvent<ThemePreference>).detail);
    window.addEventListener("themechange", onChange);
    // "System" follows the device when it switches between light and dark
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => { if (readTheme() === "system") applyTheme("system"); };
    mq.addEventListener("change", onSystem);
    return () => { window.removeEventListener("themechange", onChange); mq.removeEventListener("change", onSystem); };
  }, []);

  return { theme, setTheme: saveTheme };
}
