"use client";

import MobileNav, { MOBILE_NAV_PADDING, barPrimary } from "@/components/mobile/MobileNav";
import { useBarActionHost } from "@/components/mobile/BarAction";

/**
 * Phone frame for the sections that share their screen with the desktop app
 * (dashboard, accounts, budget, goals, investments, settings, reports):
 * safe areas, the phone type scale and table→card rules (`.mobile-shell`, see globals.css) and room for the bottom bar.
 * A screen's <BarAction> lands on top of the bar's tabs.
 */
export default function MobileScreen({ children }: { children: React.ReactNode }) {
  const { action, provider } = useBarActionHost();
  return (
    <div className="mobile-shell min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: MOBILE_NAV_PADDING }}>
      {provider(children)}
      <MobileNav>
        {action && (
          <button onClick={action.run}
            className={barPrimary}>
            + {action.label}
          </button>
        )}
      </MobileNav>
    </div>
  );
}
