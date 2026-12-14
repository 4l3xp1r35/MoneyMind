"use client";

import Link from "next/link";
import { useState } from "react";
import MobileDrawer from "@/components/mobile/MobileDrawer";
import { usePathname } from "next/navigation";
import UserMenu from "@/components/layout/UserMenu";
import BrandMark from "@/components/layout/BrandMark";
import { useI18n } from "@/components/I18nProvider";

export { navGroups, navItems, type NavGroup } from "@/components/layout/nav";
import { navGroups, navItems } from "@/components/layout/nav";

export default function Sidebar() {
  const pathname = usePathname() ?? "";
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
    {/* Narrow windows: a slim top bar; the menu hub replaces the sidebar */}
    <header className="md:hidden sticky top-0 z-30 flex items-center justify-between gap-3 h-14 px-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800"
      style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <Link href="/dashboard" className="flex items-center gap-2.5 rounded-md">
        <BrandMark size={24} />
        <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">MoneyMind</span>
      </Link>
      <button type="button" onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen} aria-label={t("Open menu")}
        className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-800">
        <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
      </button>
    </header>
    <MobileDrawer open={menuOpen} onClose={() => setMenuOpen(false)} onAccount={() => { setMenuOpen(false); window.location.href = "/mobile/settings?tab=account"; }} />
    <aside className="hidden md:flex sticky top-0 h-dvh w-[232px] shrink-0 flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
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
    </>
  );
}
