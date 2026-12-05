"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/I18nProvider";

/**
 * Bottom bar of the mobile app: the screen's quick actions on top, the section tabs underneath.
 * Each screen passes its own actions (e.g. − Expense / + Income, or ⛽ Refuel / 🛣️ Km).
 */
export default function MobileNav({ children }: { children?: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";

  const tabs = [
    {
      href: "/mobile",
      label: t("nav.transactions"),
      active: pathname === "/mobile" || pathname.startsWith("/mobile/import"),
      icon: <><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></>,
    },
    {
      href: "/mobile/vehicles",
      label: t("nav.vehicles"),
      active: pathname.startsWith("/mobile/vehicles"),
      icon: <><path d="M5 17h14M5 17a2 2 0 1 1-4 0v-5l2.5-6h13L19 12v5a2 2 0 1 1-4 0" /><path d="M3 12h16" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /></>,
    },
    {
      href: "/mobile/shopping",
      label: t("Shopping"),
      active: pathname.startsWith("/mobile/shopping"),
      icon: <><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" /></>,
    },
    {
      href: "/mobile/debts",
      label: t("nav.debts"),
      active: pathname.startsWith("/mobile/debts"),
      icon: <><path d="M17 3l4 4-4 4" /><path d="M3 7h18" /><path d="M7 21l-4-4 4-4" /><path d="M21 17H3" /></>,
    },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-30 bg-slate-950/95 backdrop-blur border-t border-slate-800"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {children && <div className="flex gap-3 px-4 pt-3">{children}</div>}
      <div className="flex">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? "page" : undefined}
            className={`flex-1 flex flex-col items-center gap-1 pt-2.5 pb-2 min-h-14 text-sm font-semibold transition-colors ${
              tab.active ? "text-emerald-400" : "text-slate-500 active:text-slate-300"
            }`}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {tab.icon}
            </svg>
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Space to leave at the bottom of a mobile screen so content isn't hidden by <MobileNav> (with actions). */
export const MOBILE_NAV_PADDING = "calc(10rem + env(safe-area-inset-bottom))";
