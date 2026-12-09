import MobileNav, { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";

/**
 * Phone frame for the sections that share their screen with the desktop app
 * (dashboard, accounts, budget, goals, investments, settings, reports):
 * safe areas, the phone type scale and table→card rules (`.mobile-shell`, see globals.css) and the bottom bar with the menu.
 */
export default function MobileScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="mobile-shell min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: MOBILE_NAV_PADDING }}>
      {children}
      <MobileNav />
    </div>
  );
}
