export type ThemePreference = "light" | "dark" | "system";
export const THEME_KEY = "theme";

/** The app is dark-first: with nothing saved, it opens dark. */
export const DEFAULT_THEME: ThemePreference = "dark";

export function readTheme(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" || v === "system" ? v : DEFAULT_THEME;
  } catch { return DEFAULT_THEME; }
}

/** Applies the preference to <html> (the `dark` class drives Tailwind's dark: variant). */
export function applyTheme(pref: ThemePreference) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  syncSystemBars(dark);
}

/** Android's status/navigation bar colour and iOS's status bar text follow the theme. */
function syncSystemBars(dark: boolean) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e0f11" : "#f7f7f8");
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute("content", dark ? "black-translucent" : "default");
}

export function saveTheme(pref: ThemePreference) {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch { /* storage unavailable: applies for this page only */ }
  applyTheme(pref);
  window.dispatchEvent(new CustomEvent("themechange", { detail: pref }));
}

/** Inline script run before first paint, so the page never flashes the wrong theme. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t!=="light"&&(t!=="system"||window.matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",d?"#0e0f11":"#f7f7f8");}catch(_){}})();`;
