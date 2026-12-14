"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/I18nProvider";
import AccountSheet from "@/components/mobile/AccountSheet";
import MobileDrawer, { EDGE_SWIPE_PX } from "@/components/mobile/MobileDrawer";
import { useWorkspace } from "@/components/workspace";
import { isInModule, moduleHue } from "@/lib/modules";
import ModuleIcon from "@/components/layout/ModuleIcon";

/**
 * Bottom bar of the phone app, the same on every screen: the module switcher bottom-left
 * (current module's icon; opens the module sheet), then the screen's actions built from
 * barPrimary / barSecondary / barDanger. Screens without actions show the module's name in the switcher.
 * Swiping right from the left edge of the screen also opens the menu.
 */
export default function MobileNav({ children }: { children?: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname() ?? "";
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const section = useWorkspace().modules.find((m) => isInModule(pathname, m));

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

  // The switcher always sits bottom-left and shows the module you are in; screens without
  // actions also name it, so the bar never holds an empty slab.
  const label = section ? t(section.label) : t("Menu");
  const glyph = section ? <span aria-hidden className="[&>svg]:w-[22px] [&>svg]:h-[22px]" style={{ color: moduleHue(section.id) }}><ModuleIcon id={section.id} /></span> : (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
  );
  const chevron = (
    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500 dark:text-slate-400"><polyline points="6 15 12 9 18 15" /></svg>
  );

  return (
    <>
      <nav
        aria-label={t("Menu")}
        className="fixed bottom-0 left-0 right-0 z-30 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex gap-2 px-4 pt-3">
          <button onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen}
            aria-label={`${label} · ${t("Open menu")}`}
            className={`${BAR_BASE} shrink-0 gap-1.5 px-3.5 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 active:bg-slate-200 dark:active:bg-slate-800`}>
            {glyph}
            {!children && <span className="text-[17px] font-semibold max-w-[50vw] truncate">{label}</span>}
            {chevron}
          </button>
          {children}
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

/** Every control in the bar: 48px tall, one corner radius. */
const BAR_BASE = "mm-press h-12 rounded-xl inline-flex items-center justify-center font-semibold text-[17px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-40";
/** The screen's one primary action (New …, + Income): filled brand. */
export const barPrimary = `${BAR_BASE} flex-1 gap-2 px-4 bg-emerald-700 text-white active:bg-emerald-800`;
/** Other actions in the bar: the raised surface; add a text colour for meaning (money out, fuel…). */
export const barSecondary = `${BAR_BASE} flex-1 gap-2 px-4 bg-white dark:bg-slate-900 active:bg-slate-200 dark:active:bg-slate-800`;
/** Destructive confirmation while selecting (Delete 3). */
export const barDanger = `${BAR_BASE} flex-1 gap-2 px-4 bg-red-600 text-white active:bg-red-700`;

/** Space to leave at the bottom of a mobile screen so content isn't hidden by <MobileNav>. */
export const MOBILE_NAV_PADDING = "calc(6rem + env(safe-area-inset-bottom))";
