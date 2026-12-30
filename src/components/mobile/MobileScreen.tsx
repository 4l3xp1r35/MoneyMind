import { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";

/**
 * Phone frame for the sections that share their screen with the desktop app
 * (dashboard, accounts, budget, goals, investments, settings, reports):
 * safe areas, the phone type scale and table→card rules (`.mobile-shell`, see globals.css) and room for the bottom bar.
 * A screen's create actions go to the bar's "+" (see <AddActions>).
 */
export default function MobileScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="mobile-shell min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: MOBILE_NAV_PADDING }}>
      {children}
    </div>
  );
}
