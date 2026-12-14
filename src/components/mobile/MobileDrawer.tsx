"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { navGroups, navItems } from "@/components/layout/nav";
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

const ENTER_MS = 360;
const EXIT_MS = 220;
const ENTER_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const EXIT_EASE = "cubic-bezier(0.4, 0, 1, 1)";
/** Drag the sheet down this far (px) and let go to close it. */
const CLOSE_DRAG = 90;

/**
 * Module switcher of the phone app: a bottom sheet sized to its content, opened from the bar's switcher.
 * The account and Settings sit in its header; below, the module families (Overview, Finances, Personal…)
 * as compact two-column rows, every module two taps from anywhere. A new module is one more row;
 * a new family is one more heading. Closes on the close button, Escape, Back, a tap outside, a drag down, or after navigating.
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
    const id = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(id);
  }, [open]);

  if (!mounted) return null;
  return <Switcher shown={shown} onClose={onClose} onAccount={onAccount} />;
}

function Switcher({ shown, onClose, onAccount }: { shown: boolean; onClose: () => void; onAccount: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const { data: session } = useSession();
  const ref = useDialog(onClose);
  const name = session?.user?.name ?? null;
  const email = session?.user?.email ?? "";
  const sections = mobileSections();
  const settings = sections.find((s) => s.group === "system");
  const settingsActive = !!settings && inSection(pathname, settings.mobileHref);
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Page behind stays put while the sheet is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Drag the sheet down by its grabber to close it
  const drag = useRef<{ y: number; id: number } | null>(null);
  const [dy, setDy] = useState(0);
  const dragging = drag.current !== null;
  const grab = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("button, a")) return;
      drag.current = { y: e.clientY, id: e.pointerId };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (drag.current?.id === e.pointerId) setDy(Math.max(0, e.clientY - drag.current.y));
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (drag.current?.id !== e.pointerId) return;
      const travelled = Math.max(0, e.clientY - drag.current.y);
      drag.current = null;
      setDy(0);
      if (travelled > CLOSE_DRAG) onClose();
    },
    onPointerCancel: () => { drag.current = null; setDy(0); },
  };

  const ease = shown ? ENTER_EASE : EXIT_EASE;
  const ms = shown ? ENTER_MS : EXIT_MS;
  const focusRing = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

  return (
    <>
      <div aria-hidden onClick={onClose}
        className="fixed inset-0 z-40 bg-black/40 dark:bg-black/60"
        style={{ opacity: shown ? Math.max(0, 1 - dy / 300) : 0, transition: dragging ? "none" : `opacity ${ms}ms ${ease}` }} />

      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={t("Menu")}
        tabIndex={-1}
        className="fixed inset-x-0 bottom-0 z-50 flex flex-col max-h-[85dvh] bg-slate-50 dark:bg-slate-900 rounded-t-[20px] text-slate-900 dark:text-slate-100 outline-none shadow-[0_-12px_40px_-12px_rgb(0_0_0/0.45)] dark:ring-1 dark:ring-white/5"
        style={{
          transform: shown ? `translateY(${dy}px)` : reduced ? "none" : "translateY(100%)",
          opacity: reduced && !shown ? 0 : 1,
          transition: dragging ? "none" : reduced ? `opacity ${ms}ms linear` : `transform ${ms}ms ${ease}`,
          paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))",
        }}
      >
        {/* Grabber + header: who is signed in, Settings, close. Drag down to close. */}
        <div {...grab} className="shrink-0 select-none" style={{ touchAction: "none" }}>
          <div aria-hidden className="pt-2 pb-1"><div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" /></div>
          <div className="flex items-center gap-1 px-2">
            <button onClick={onAccount} aria-haspopup="dialog"
              className={`flex-1 min-w-0 flex items-center gap-3 h-14 px-2 rounded-xl text-left active:bg-slate-200/70 dark:active:bg-slate-800 ${focusRing}`}>
              <span aria-hidden className="w-9 h-9 shrink-0 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 text-base font-semibold flex items-center justify-center uppercase">
                {(name ?? email).trim().charAt(0) || "?"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold truncate">{name ?? email}</span>
                {name && <span className="block text-sm text-slate-500 dark:text-slate-400 truncate">{email}</span>}
              </span>
            </button>
            {settings && (
              <Link href={settings.mobileHref} onClick={onClose} aria-label={t(settings.label)} aria-current={settingsActive ? "page" : undefined}
                className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5 ${settingsActive ? "bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800"} ${focusRing}`}>
                {settings.icon}
              </Link>
            )}
            <button onClick={onClose} aria-label={t("Close menu")}
              className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800 ${focusRing}`}>
              <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </div>

        {/* Module families: compact two-column rows, the active module raised */}
        <nav aria-label={t("Sections")} className="min-h-0 overflow-y-auto overscroll-contain px-3 pt-1 pb-1 border-t border-slate-200/80 dark:border-slate-800">
          {navGroups.filter((g) => g.id !== "system").map((g) => {
            const items = sections.filter((s) => s.group === g.id);
            if (!items.length) return null;
            return (
              <section key={g.id} className="pt-3">
                {g.label && <h2 className="px-3 pb-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">{t(g.label)}</h2>}
                <ul className="grid grid-cols-2 gap-x-1">
                  {items.map((s) => {
                    const active = inSection(pathname, s.mobileHref);
                    return (
                      <li key={s.href}>
                        <Link href={s.mobileHref} onClick={onClose} aria-current={active ? "page" : undefined}
                          className={`flex items-center gap-3 h-12 px-3 rounded-xl ${focusRing} ${
                            active ? "bg-white dark:bg-slate-800 shadow-[0_1px_2px_0_rgb(0_0_0/0.06)]" : "active:bg-slate-200/70 dark:active:bg-slate-800/70"
                          }`}>
                          <span aria-hidden className={`shrink-0 [&>svg]:w-5 [&>svg]:h-5 ${s.tone}`}>{s.icon}</span>
                          <span className={`min-w-0 truncate text-[15px] ${active ? "font-semibold text-slate-900 dark:text-slate-100" : "font-medium text-slate-700 dark:text-slate-200"}`}>{t(s.label)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </nav>
      </div>
    </>
  );
}
