import type { MessageKey } from "@/lib/i18n/dictionaries";

/**
 * The module registry: every area of MoneyMind, described once.
 * Navigation (desktop sidebar, phone module sheet, bottom-bar switcher), phone routing,
 * the module's identity colour and the dashboard all read from here.
 * Plain data (no JSX), so the middleware can import the routes; glyphs live in <ModuleIcon>.
 *
 * Adding a module (e.g. inventory, clients, invoices):
 *   1. add its routes under src/app (and, if it needs its own phone screen, under src/app/mobile);
 *   2. add one entry below (id, label key, family, workspaces, routes) and its glyph in components/layout/ModuleIcon.tsx;
 *   3. add its hue pair `--mod-<id>` to globals.css (:root and .dark) — see "Module identity" in DESIGN.md.
 * Nothing else in the shell changes.
 */

/**
 * A workspace is a context the whole app can be scoped to (today only "personal").
 * A business workspace would be one more kind here; modules list the workspaces they belong to,
 * and navigation, the dashboard and global actions show only the active workspace's modules.
 */
export type WorkspaceKind = "personal";

/** Module families, in navigation order. A new domain (e.g. business operations) is a new family, never a new bar. */
export type ModuleFamily = "overview" | "finance" | "life" | "system";

export const moduleFamilies: readonly { id: ModuleFamily; label?: MessageKey }[] = [
  { id: "overview" },
  { id: "finance", label: "nav.group.finance" },
  { id: "life", label: "nav.group.life" },
  { id: "system" },
];

export interface ModuleDef {
  /** Stable key: `data-module`, the `--mod-<id>` hue pair, dashboard panels. */
  id: string;
  label: MessageKey;
  family: ModuleFamily;
  workspaces: readonly WorkspaceKind[];
  /** Desktop route (also the module's root for "am I inside it?"). */
  href: string;
  /**
   * Phone route and how the phone screen is built:
   *   "own"    a phone-specific page under /mobile (its layout evolves separately from desktop);
   *   "shared" the desktop page rendered inside <MobileScreen> (phone type scale, table→card rules, bottom bar).
   */
  mobile: { href: string; screen: "own" | "shared" };
}

export const modules: readonly ModuleDef[] = [
  {
    id: "overview", label: "nav.dashboard", family: "overview", workspaces: ["personal"],
    href: "/dashboard", mobile: { href: "/mobile/dashboard", screen: "shared" },
  },
  {
    id: "accounts", label: "nav.accounts", family: "finance", workspaces: ["personal"],
    href: "/wallets", mobile: { href: "/mobile/wallets", screen: "shared" },
  },
  {
    id: "transactions", label: "nav.transactions", family: "finance", workspaces: ["personal"],
    href: "/transactions", mobile: { href: "/mobile", screen: "own" },
  },
  {
    id: "budget", label: "nav.budget", family: "finance", workspaces: ["personal"],
    href: "/budget", mobile: { href: "/mobile/budget", screen: "shared" },
  },
  {
    id: "debts", label: "nav.debts", family: "finance", workspaces: ["personal"],
    href: "/debts", mobile: { href: "/mobile/debts", screen: "own" },
  },
  {
    id: "investments", label: "nav.investments", family: "finance", workspaces: ["personal"],
    href: "/investments", mobile: { href: "/mobile/investments", screen: "shared" },
  },
  {
    id: "goals", label: "nav.goals", family: "life", workspaces: ["personal"],
    href: "/goals", mobile: { href: "/mobile/goals", screen: "shared" },
  },
  {
    id: "vehicles", label: "nav.vehicles", family: "life", workspaces: ["personal"],
    href: "/vehicles", mobile: { href: "/mobile/vehicles", screen: "own" },
  },
  {
    id: "shopping", label: "nav.shopping", family: "life", workspaces: ["personal"],
    href: "/shopping", mobile: { href: "/mobile/shopping", screen: "own" },
  },
  {
    id: "settings", label: "nav.settings", family: "system", workspaces: ["personal"],
    href: "/settings", mobile: { href: "/mobile/settings", screen: "shared" },
  },
];

/** The module's identity colour as a CSS value (light/dark handled by the variable). */
export const moduleHue = (id: string) => `var(--mod-${id})`;

/** Modules of a workspace, in registry order. */
export const modulesFor = (workspace: WorkspaceKind) => modules.filter((m) => m.workspaces.includes(workspace));

/** Families that have at least one module in the workspace, each with its modules. */
export function familiesFor(workspace: WorkspaceKind) {
  const list = modulesFor(workspace);
  return moduleFamilies
    .map((f) => ({ ...f, modules: list.filter((m) => m.family === f.id) }))
    .filter((f) => f.modules.length > 0);
}

const inside = (pathname: string, root: string) => pathname === root || pathname.startsWith(`${root}/`);

/** Is `pathname` (desktop or phone route) inside module `m`? The phone root "/mobile" only owns /mobile and /mobile/import. */
export function isInModule(pathname: string, m: ModuleDef) {
  if (inside(pathname, m.href)) return true;
  if (m.mobile.href === "/mobile") return pathname === "/mobile" || inside(pathname, "/mobile/import");
  return inside(pathname, m.mobile.href);
}

/** The module a route belongs to (desktop or phone), if any. */
export const moduleForPath = (pathname: string) => modules.find((m) => isInModule(pathname, m));
