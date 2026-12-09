"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/I18nProvider";
import AccountSheet from "@/components/mobile/AccountSheet";
import MobileDrawer, { EDGE_SWIPE_PX, inSection, mobileSections } from "@/components/mobile/MobileDrawer";

/**
 * Bottom bar of the mobile app: the menu button (opens the side menu with every section),
 * then the screen's quick actions (e.g. − Expense / + Income, or ⛽ Refuel / 🛣️ Km).
 * Screens without actions show the section name next to the menu button instead.
 * Swiping right from the left edge of the screen also opens the menu.
 */
export default function MobileNav({ children }: { children?: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const section = mobileSections().find((s) => inSection(pathname, s.mobileHref));

  // Edge swipe → open the menu
  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    const down = (e: TouchEvent) => { const p = e.touches[0]; start = e.touches.length === 1 && p.clientX <= EDGE_SWIPE_PX ? { x: p.clientX, y: p.clientY } : null; };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const p = e.touches[0];
      const dx = p.clientX - start.x, dy = Math.abs(p.clientY - start.y);
      if (dy > 40) start = null;
      else if (dx > 50) { start = null; setMenuOpen(true); }
    };
    const end = () => { start = null; };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", end, { passive: true });
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
    };
  }, []);

  const burger = (
    <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
  );

  return (
    <>
      <nav
        aria-label={t("Menu")}
        className="fixed bottom-0 left-0 right-0 z-30 bg-white/92 dark:bg-slate-950/92 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-8px_24px_-16px_rgb(11_31_42/0.25)]"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex gap-3 px-4 pt-3">
          {children ? (
            <>
              <button onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen} aria-label={t("Open menu")}
                className="w-14 min-h-12 self-stretch shrink-0 rounded-2xl flex items-center justify-center bg-slate-100 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 text-slate-700 dark:text-slate-200 active:bg-slate-300/70 dark:active:bg-slate-700 focus-visible:outline-2 focus-visible:outline-oriente">
                {burger}
              </button>
              {children}
            </>
          ) : (
            <button onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen}
              className="flex-1 min-h-12 py-3 px-4 rounded-2xl flex items-center gap-3 bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-lg font-bold active:bg-slate-300/70 dark:active:bg-slate-700 focus-visible:outline-2 focus-visible:outline-oriente">
              {burger}
              <span className="flex-1 text-left truncate">{section ? t(section.label) : t("Menu")}</span>
            </button>
          )}
        </div>
      </nav>
      {/* Portals: the bar's backdrop-blur would otherwise trap fixed overlays inside it */}
      {typeof document !== "undefined" && createPortal(
        <MobileDrawer open={menuOpen} onClose={() => setMenuOpen(false)} onAccount={() => { setMenuOpen(false); setAccountOpen(true); }} />,
        document.body,
      )}
      {accountOpen && createPortal(<AccountSheet onClose={() => setAccountOpen(false)} />, document.body)}
    </>
  );
}

/** Space to leave at the bottom of a mobile screen so content isn't hidden by <MobileNav>. */
export const MOBILE_NAV_PADDING = "calc(6rem + env(safe-area-inset-bottom))";
