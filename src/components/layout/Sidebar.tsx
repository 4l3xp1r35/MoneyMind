"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import UserMenu from "@/components/layout/UserMenu";
import BrandMark from "@/components/layout/BrandMark";
import { useI18n } from "@/components/I18nProvider";
import type { MessageKey } from "@/lib/i18n/dictionaries";

export type NavGroup = "overview" | "finance" | "life" | "system";

/** Section headings, in order. Modules join a group; a new domain gets a new group here. */
export const navGroups: { id: NavGroup; label?: MessageKey }[] = [
  { id: "overview" },
  { id: "finance", label: "nav.group.finance" },
  { id: "life", label: "nav.group.life" },
  { id: "system" },
];

/**
 * Every module of the app. `tone` is the module's muted hue (globals.css --mod-*), used only on its icon.
 */
export const navItems = [
  {
    href: "/dashboard",
    group: "overview" as NavGroup,
    tone: "text-mod-overview",
    label: "nav.dashboard" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" />
      </svg>
    ),
  },
  {
    href: "/wallets",
    group: "finance" as NavGroup,
    tone: "text-mod-accounts",
    label: "nav.accounts" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>
      </svg>
    ),
  },
  {
    href: "/transactions",
    group: "finance" as NavGroup,
    tone: "text-mod-transactions",
    label: "nav.transactions" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    ),
  },
  {
    href: "/budget",
    group: "finance" as NavGroup,
    tone: "text-mod-budget",
    label: "nav.budget" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a9 9 0 1 1-9-9v9z" /><path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
      </svg>
    ),
  },
  {
    href: "/goals",
    group: "finance" as NavGroup,
    tone: "text-mod-goals",
    label: "nav.goals" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
      </svg>
    ),
  },
  {
    href: "/debts",
    group: "finance" as NavGroup,
    tone: "text-mod-debts",
    label: "nav.debts" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 3l4 4-4 4" /><path d="M3 7h18" /><path d="M7 21l-4-4 4-4" /><path d="M21 17H3" />
      </svg>
    ),
  },
  {
    href: "/investments",
    group: "finance" as NavGroup,
    tone: "text-mod-investments",
    label: "nav.investments" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" />
      </svg>
    ),
  },
  {
    href: "/vehicles",
    group: "life" as NavGroup,
    tone: "text-mod-vehicles",
    label: "nav.vehicles" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" /><path d="M9 17h6" /><circle cx="17" cy="17" r="2" />
      </svg>
    ),
  },
  {
    href: "/shopping",
    group: "life" as NavGroup,
    tone: "text-mod-shopping",
    label: "nav.shopping" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6h12M9 12h12M9 18h12" /><path d="M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2" />
      </svg>
    ),
  },
  {
    href: "/settings",
    group: "system" as NavGroup,
    tone: "text-mod-settings",
    label: "nav.settings" as MessageKey,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

export default function Sidebar() {
  const pathname = usePathname() ?? "";
  const { t } = useI18n();

  return (
    <aside className="sticky top-0 h-screen w-[232px] shrink-0 flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
      {/* Brand */}
      <div className="px-4 pt-5 pb-4">
        <Link href="/dashboard" className="flex items-center gap-2.5 w-fit rounded-md px-1 -mx-1 outline-offset-2">
          <BrandMark size={26} />
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">MoneyMind</span>
        </Link>
      </div>

      {/* Modules, grouped */}
      <nav aria-label={t("Sections")} className="flex-1 overflow-y-auto px-2.5 pb-4">
        {navGroups.map((g) => {
          const items = navItems.filter((i) => i.group === g.id);
          if (!items.length) return null;
          return (
            <div key={g.id} className={g.id === "overview" ? "" : "mt-5"}>
              {g.label && <p className="px-2.5 mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t(g.label)}</p>}
              <ul className="space-y-px">
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`flex items-center gap-2.5 h-8 px-2.5 rounded-md text-[13.5px] transition-colors duration-150 ${
                          active
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium"
                            : "hover:bg-slate-100/70 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100"
                        }`}
                      >
                        <span aria-hidden className={`[&>svg]:w-4 [&>svg]:h-4 ${item.tone}`}>{item.icon}</span>
                        {t(item.label)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Account */}
      <div className="px-2.5 py-3 border-t border-slate-200 dark:border-slate-800">
        <UserMenu />
      </div>
    </aside>
  );
}
