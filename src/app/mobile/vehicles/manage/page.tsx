"use client";

import Link from "next/link";
import VehiclesPage from "@/app/vehicles/page";
import { useI18n } from "@/components/I18nProvider";

// Mobile entry point for the full vehicles screen (add/edit vehicles, kWh price, charger import) — no desktop sidebar.
export default function MobileManageVehiclesPage() {
  const { t } = useI18n();
  return (
    <div
      className="mobile-shell min-h-screen bg-slate-50 dark:bg-slate-950"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="px-4 pt-4">
        <Link href="/mobile/vehicles" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 active:text-slate-700">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          {t("Back")}
        </Link>
      </div>
      <VehiclesPage />
    </div>
  );
}
