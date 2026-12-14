import { modules } from "@/lib/modules";

/**
 * Phone versions of the app's routes. Every module declares its phone route in the registry;
 * routes that are not a plain "/mobile" + desktop path are listed here.
 */
const SPECIAL: Record<string, string> = {
  ...Object.fromEntries(modules.filter((m) => m.mobile.href !== `/mobile${m.href}`).map((m) => [m.href, m.mobile.href])),
  "/transactions/import": "/mobile/import",
};

/** "/wallets" → "/mobile/wallets", "/transactions" → "/mobile" (query and hash kept). */
export function toMobileHref(href: string): string {
  if (!href.startsWith("/") || href.startsWith("/mobile") || href.startsWith("/api") || href.startsWith("/login") || href.startsWith("/onboarding")) return href;
  const cut = href.search(/[?#]/);
  const path = cut < 0 ? href : href.slice(0, cut);
  const rest = cut < 0 ? "" : href.slice(cut);
  return (SPECIAL[path] ?? `/mobile${path}`) + rest;
}

export const isMobilePath = (pathname: string | null | undefined) => !!pathname && (pathname === "/mobile" || pathname.startsWith("/mobile/"));
