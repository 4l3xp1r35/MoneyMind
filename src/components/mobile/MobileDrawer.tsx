"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { navItems } from "@/components/layout/Sidebar";
import { useDialog } from "@/hooks/useDialog";
import { toMobileHref } from "@/lib/mobileRoutes";

/** Touches that start this close to the left edge open the menu instead of swiping the page. */
export const EDGE_SWIPE_PX = 24;

/** The sections of the phone app, each pointing at its /mobile route. */
export function mobileSections() {
  return navItems.map((item) => ({ ...item, mobileHref: toMobileHref(item.href) }));
}

/** Is `pathname` inside the section whose phone route is `href`? ("/mobile" only matches the transactions screens.) */
export function inSection(pathname: string, href: string) {
  if (href === "/mobile") return pathname === "/mobile" || pathname.startsWith("/mobile/import");
  return pathname === href || pathname.startsWith(`${href}/`);
}

const DURATION = 260;

/**
 * Side menu of the phone app: every section, then settings and the signed-in account.
 * Slides in from the left; closes on backdrop tap, Escape, a swipe to the left, or after navigating.
 */
export default function MobileDrawer({ open, onClose, onAccount }: { open: boolean; onClose: () => void; onAccount: () => void }) {
  // Stay mounted through the closing slide, then unmount
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const id = setTimeout(() => setMounted(false), DURATION);
    return () => clearTimeout(id);
  }, [open]);

  if (!mounted) return null;
  return <Panel shown={shown} onClose={onClose} onAccount={onAccount} />;
}

function Panel({ shown, onClose, onAccount }: { shown: boolean; onClose: () => void; onAccount: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const { data: session } = useSession();
  const ref = useDialog(onClose);
  const name = session?.user?.name ?? null;
  const email = session?.user?.email ?? "";
  const sections = mobileSections();
  const main = sections.filter((s) => s.href !== "/settings");
  const settings = sections.find((s) => s.href === "/settings");

  // Page behind stays put while the menu is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Drag the panel back to the left to close it
  const drag = useRef<{ x: number; y: number; dx: number; horizontal: boolean | null } | null>(null);
  const [dx, setDx] = useState(0);
  const onTouchStart = (e: React.TouchEvent) => { drag.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, horizontal: null }; };
  const onTouchMove = (e: React.TouchEvent) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.touches[0].clientX - d.x, my = e.touches[0].clientY - d.y;
    if (d.horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) d.horizontal = Math.abs(mx) > Math.abs(my);
    if (!d.horizontal) return;
    d.dx = Math.min(0, mx);
    setDx(d.dx);
  };
  const onTouchEnd = () => {
    const d = drag.current;
    drag.current = null;
    setDx(0);
    if (d?.horizontal && d.dx < -70) onClose();
  };

  const item = (s: (typeof sections)[number]) => {
    const active = inSection(pathname, s.mobileHref);
    return (
      <Link key={s.href} href={s.mobileHref} onClick={onClose} aria-current={active ? "page" : undefined}
        className={`flex items-center gap-4 px-3 min-h-12 rounded-2xl text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-500 ${
          active
            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : "text-slate-700 dark:text-slate-300 active:bg-slate-200/60 dark:active:bg-slate-800"
        }`}>
        <span aria-hidden className={`[&>svg]:w-[22px] [&>svg]:h-[22px] ${active ? "" : "text-slate-500 dark:text-slate-500"}`}>{s.icon}</span>
        {t(s.label)}
      </Link>
    );
  };

  return (
    <>
      <div aria-hidden onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"}`}
        style={{ transitionDuration: `${DURATION}ms` }} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={t("Menu")}
        tabIndex={-1}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
        className="fixed inset-y-0 left-0 z-50 w-[min(20rem,85vw)] flex flex-col bg-white dark:bg-slate-900 rounded-r-3xl shadow-2xl text-slate-900 dark:text-slate-100 outline-none motion-reduce:transition-none"
        style={{
          transform: shown ? `translateX(${dx}px)` : "translateX(-105%)",
          transition: dx !== 0 ? "none" : `transform ${DURATION}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          paddingTop: "calc(0.75rem + env(safe-area-inset-top))",
          paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))",
        }}
      >
        <div className="flex items-center justify-between gap-3 pl-5 pr-3 pb-3">
          <Link href="/mobile/dashboard" onClick={onClose} className="flex items-center gap-2.5 min-h-12">
            <span aria-hidden className="w-9 h-9 rounded-xl bg-emerald-700 flex items-center justify-center text-white font-bold">M</span>
            <span className="text-lg font-bold tracking-tight">MoneyMind</span>
          </Link>
          <button onClick={onClose} aria-label={t("Close menu")}
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-slate-200/60 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-500">
            <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <nav aria-label={t("Sections")} className="flex-1 overflow-y-auto overscroll-contain px-3 space-y-1">
          {main.map(item)}
        </nav>

        <div className="px-3 pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
          {settings && item(settings)}
          <button onClick={onAccount} aria-haspopup="dialog"
            className="w-full flex items-center gap-3 px-3 min-h-14 py-2 rounded-2xl text-left active:bg-slate-200/60 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-500">
            <span aria-hidden className="w-9 h-9 shrink-0 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center uppercase">
              {(name ?? email).trim().charAt(0) || "?"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold truncate">{name ?? email}</span>
              {name && <span className="block text-sm text-slate-600 dark:text-slate-400 truncate">{email}</span>}
            </span>
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0"><polyline points="9 6 15 12 9 18" /></svg>
          </button>
        </div>
      </div>
    </>
  );
}
