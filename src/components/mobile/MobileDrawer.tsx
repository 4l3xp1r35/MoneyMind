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

const ENTER_MS = 440;
const EXIT_MS = 260;
const ENTER_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const EXIT_EASE = "cubic-bezier(0.4, 0, 1, 1)";
/** Delay between tiles as they settle in; capped so the last one is never late. */
const STAGGER_MS = 22;
/** Drag the hub down this far (px) and let go to close it. */
const CLOSE_DRAG = 110;

/**
 * Menu of the phone app: a full-screen hub that rises from the bottom while the screen behind
 * recedes (dims and blurs). The account on top, every section as a tile within reach of the thumb.
 * Closes on the close button, Escape, a tap on the receded screen, a drag down, or after navigating.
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
  return <Hub shown={shown} onClose={onClose} onAccount={onAccount} />;
}

function Hub({ shown, onClose, onAccount }: { shown: boolean; onClose: () => void; onAccount: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const { data: session } = useSession();
  const ref = useDialog(onClose);
  const name = session?.user?.name ?? null;
  const email = session?.user?.email ?? "";
  const sections = mobileSections();
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Page behind stays put while the menu is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Drag the hub down by its top to close it
  const drag = useRef<{ y: number; id: number } | null>(null);
  const [dy, setDy] = useState(0);
  const dragging = drag.current !== null;
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    drag.current = { y: e.clientY, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    setDy(Math.max(0, e.clientY - drag.current.y));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    const travelled = Math.max(0, e.clientY - drag.current.y);
    drag.current = null;
    setDy(0);
    if (travelled > CLOSE_DRAG) onClose();
  };
  const onPointerCancel = () => { drag.current = null; setDy(0); };

  const ease = shown ? ENTER_EASE : EXIT_EASE;
  const ms = shown ? ENTER_MS : EXIT_MS;
  // While dragged, the screen behind comes back into focus in step with the hub
  const depth = shown ? Math.max(0, 1 - dy / 400) : 0;

  const tileMotion = (i: number): React.CSSProperties => reduced ? {} : {
    opacity: shown ? 1 : 0,
    transform: shown ? "none" : "translateY(14px) scale(0.96)",
    transition: shown
      ? `opacity 300ms ${ENTER_EASE} ${90 + Math.min(i, 8) * STAGGER_MS}ms, transform 420ms ${ENTER_EASE} ${90 + Math.min(i, 8) * STAGGER_MS}ms`
      : `opacity 120ms linear`,
  };

  return (
    <>
      {/* The screen behind recedes: dimmed and out of focus */}
      <div aria-hidden onClick={onClose}
        className="fixed inset-0 z-40 bg-oriente-ink/55 dark:bg-black/65"
        style={{
          opacity: depth,
          backdropFilter: `blur(${depth * 10}px) saturate(${1 - depth * 0.3})`,
          WebkitBackdropFilter: `blur(${depth * 10}px) saturate(${1 - depth * 0.3})`,
          transition: dragging ? "none" : `opacity ${ms}ms ${ease}, backdrop-filter ${ms}ms ${ease}, -webkit-backdrop-filter ${ms}ms ${ease}`,
        }} />

      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={t("Menu")}
        tabIndex={-1}
        className="fixed inset-x-0 bottom-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950 rounded-t-[28px] text-slate-900 dark:text-slate-100 outline-none shadow-[0_-12px_40px_-12px_rgb(11_31_42/0.35)]"
        style={{
          top: "calc(0.75rem + env(safe-area-inset-top))",
          transform: shown ? `translateY(${dy}px)` : reduced ? "none" : "translateY(100%)",
          opacity: reduced && !shown ? 0 : 1,
          transition: dragging ? "none" : reduced ? `opacity ${ms}ms linear` : `transform ${ms}ms ${ease}`,
          paddingBottom: "calc(1rem + env(safe-area-inset-bottom))",
        }}
      >
        {/* Grab area: grabber + brand row, drag down to close */}
        <div onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
          className="shrink-0 cursor-grab active:cursor-grabbing select-none" style={{ touchAction: "none" }}>
          <div aria-hidden className="pt-2.5 pb-1"><div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" /></div>
          <div className="flex items-center justify-between gap-3 pl-5 pr-3">
            <span className="flex items-center gap-2.5 min-h-12">
              <span aria-hidden className="w-8 h-8 rounded-[10px] bg-oriente flex items-center justify-center text-white font-bold">M</span>
              <span className="text-lg font-bold tracking-tight">MoneyMind</span>
            </span>
            <button onClick={onClose} aria-label={t("Close menu")}
              className="w-12 h-12 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 bg-slate-200/70 dark:bg-slate-800 active:bg-slate-300 dark:active:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oriente">
              <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 flex flex-col">
          {/* Signed-in account */}
          <button onClick={onAccount} aria-haspopup="dialog" style={tileMotion(0)}
            className="w-full flex items-center gap-3.5 px-4 py-3 min-h-16 rounded-[18px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left active:bg-slate-100 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oriente">
            <span aria-hidden className="w-11 h-11 shrink-0 rounded-full bg-oriente/12 text-oriente dark:bg-oriente-lit/15 dark:text-oriente-lit text-lg font-bold flex items-center justify-center uppercase">
              {(name ?? email).trim().charAt(0) || "?"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold truncate">{name ?? email}</span>
              {name && <span className="block text-sm text-slate-600 dark:text-slate-400 truncate">{email}</span>}
            </span>
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0"><polyline points="9 6 15 12 9 18" /></svg>
          </button>

          {/* Sections sit low, in reach of the thumb */}
          <nav aria-label={t("Sections")} className="mt-auto pt-6">
            <ul className="grid grid-cols-2 gap-2.5">
              {sections.map((s, i) => {
                const active = inSection(pathname, s.mobileHref);
                return (
                  <li key={s.href} style={tileMotion(i + 1)}>
                    <Link href={s.mobileHref} onClick={onClose} aria-current={active ? "page" : undefined}
                      className={`h-full min-h-[5.75rem] flex flex-col justify-between gap-3 px-4 py-3.5 rounded-[18px] border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oriente ${
                        active
                          ? "bg-oriente/10 border-oriente/35 text-oriente dark:bg-oriente-lit/10 dark:border-oriente-lit/35 dark:text-oriente-lit"
                          : "bg-white border-slate-200 text-slate-800 active:bg-slate-100 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200 dark:active:bg-slate-800"
                      }`}>
                      <span aria-hidden className={`[&>svg]:w-6 [&>svg]:h-6 ${active ? "" : "text-slate-500 dark:text-slate-400"}`}>{s.icon}</span>
                      <span className="text-base leading-tight font-semibold">{t(s.label)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
    </>
  );
}
