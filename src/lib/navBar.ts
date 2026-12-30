/**
 * The three modules a user keeps in the phone's bottom bar ("More" is fixed; the central "+" depends on the screen).
 * Saved in a cookie per user, so the server already renders the right bar.
 */
export const NAV_SLOTS = 3;
export const DEFAULT_NAV: readonly string[] = ["overview", "transactions", "budget"];

export const navCookieName = (userId: string) => `mm_nav_${userId}`;
export const serializeNav = (ids: readonly string[]) => ids.join(".");

/** Always three different, known modules: anything unknown, repeated or missing is filled from the defaults. */
export function cleanNav(ids: readonly string[], known: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of [...ids, ...DEFAULT_NAV, ...known]) {
    if (out.length === NAV_SLOTS) break;
    if (known.includes(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

export const parseNav = (value: string | null | undefined, known: readonly string[]) => cleanNav((value ?? "").split("."), known);

/** Puts `id` in a slot; if it is already in another slot, the two swap. */
export function replaceSlot(ids: readonly string[], slot: number, id: string): string[] {
  const from = ids.indexOf(id);
  return ids.map((x, i) => (i === slot ? id : i === from ? ids[slot] : x));
}

export function moveSlot(ids: readonly string[], from: number, to: number): string[] {
  const out = [...ids];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

/** Phone screens with something to create. The bar draws their "+" at once, before the screen registers what it does. */
const ADD_ROUTES: readonly string[] = ["", "/wallets", "/budget", "/goals", "/investments", "/debts", "/vehicles", "/shopping"].map((r) => `/mobile${r}`);
export const routeHasAdd = (pathname: string) => ADD_ROUTES.includes(pathname);
