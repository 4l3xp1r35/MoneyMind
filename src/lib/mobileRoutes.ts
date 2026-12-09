/** Phone versions of the app's routes. Every desktop section has a /mobile twin. */
const SPECIAL: Record<string, string> = {
  "/transactions": "/mobile",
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
