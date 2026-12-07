"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import AccountSheet from "@/components/mobile/AccountSheet";

/**
 * Bottom bar of the mobile app: the screen's quick actions on top, the section tabs underneath.
 * Each screen passes its own actions (e.g. − Expense / + Income, or ⛽ Refuel / 🛣️ Km).
 */
export default function MobileNav({ children }: { children?: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const { data: session } = useSession();
  const [accountOpen, setAccountOpen] = useState(false);
  const who = session?.user?.name ?? session?.user?.email ?? "";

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
      // Same car as the desktop sidebar: the wheels sit in gaps of the body outline, so they line up
      icon: <><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" /><circle cx="7" cy="17" r="2" /><path d="M9 17h6" /><circle cx="17" cy="17" r="2" /></>,
    },
    {
      href: "/mobile/shopping",
      label: t("Lists"),
      active: pathname.startsWith("/mobile/shopping"),
      icon: <><path d="M9 6h12M9 12h12M9 18h12" /><path d="M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2" /></>,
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
      className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-t border-slate-200 dark:border-slate-800"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {children && <div className="flex gap-3 px-4 pt-3">{children}</div>}
      <div className="flex">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? "page" : undefined}
            className={`flex-1 flex flex-col items-center gap-1 pt-2.5 pb-2 min-h-12 text-xs min-[400px]:text-sm font-semibold transition-colors ${
              tab.active ? "text-emerald-700 dark:text-emerald-400" : "text-slate-600 dark:text-slate-400 active:text-slate-700 dark:active:text-slate-300"
            }`}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {tab.icon}
            </svg>
            {tab.label}
          </Link>
        ))}
        {/* Account: who is signed in, switch account, theme, language, sign out */}
        <button onClick={() => setAccountOpen(true)} aria-haspopup="dialog" aria-label={t("menu.open")}
          className="flex-1 flex flex-col items-center gap-1 pt-2.5 pb-2 min-h-12 text-sm font-semibold text-slate-600 dark:text-slate-400 active:text-slate-700 dark:active:text-slate-300">
          <span className="w-6 h-6 rounded-full bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center uppercase">{who.trim().charAt(0) || "?"}</span>
          {t("Me")}
        </button>
      </div>
      {/* Portal: the nav's backdrop-blur would otherwise trap the sheet's fixed position inside the bar */}
      {accountOpen && createPortal(<AccountSheet onClose={() => setAccountOpen(false)} />, document.body)}
    </nav>
  );
}

/** Space to leave at the bottom of a mobile screen so content isn't hidden by <MobileNav> (with actions). */
export const MOBILE_NAV_PADDING = "calc(10rem + env(safe-area-inset-bottom))";
