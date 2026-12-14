"use client";
import { use } from "react";
import dynamic from "next/dynamic";
import Mock from "../mock";
import MobileScreen from "@/components/mobile/MobileScreen";
import Sidebar from "@/components/layout/Sidebar";
const s = (f: () => Promise<{ default: React.ComponentType }>) => dynamic(f, { ssr: false });
const SHELLED: Record<string, React.ComponentType> = {
  dashboard: s(() => import("@/app/dashboard/page")), wallets: s(() => import("@/app/wallets/page")),
  budget: s(() => import("@/app/budget/page")), goals: s(() => import("@/app/goals/page")),
  investments: s(() => import("@/app/investments/page")), settings: s(() => import("@/app/settings/page")),
};
const OWN: Record<string, React.ComponentType> = {
  home: s(() => import("@/app/mobile/page")), debts: s(() => import("@/app/mobile/debts/page")),
  shopping: s(() => import("@/app/mobile/shopping/page")), vehicles: s(() => import("@/app/mobile/vehicles/page")),
  import: s(() => import("@/app/transactions/import/page")),
};
const DESKTOP: Record<string, React.ComponentType> = {
  "desk-dashboard": s(() => import("@/app/dashboard/page")), "desk-transactions": s(() => import("@/app/transactions/page")),
  "desk-wallets": s(() => import("@/app/wallets/page")), "desk-budget": s(() => import("@/app/budget/page")),
  "desk-goals": s(() => import("@/app/goals/page")), "desk-investments": s(() => import("@/app/investments/page")),
  "desk-debts": s(() => import("@/app/debts/page")), "desk-shopping": s(() => import("@/app/shopping/page")),
  "desk-vehicles": s(() => import("@/app/vehicles/page")), "desk-settings": s(() => import("@/app/settings/page")),
  "desk-import": s(() => import("@/app/transactions/import/page")),
};
export default function P({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = use(params);
  if (SHELLED[screen]) { const C = SHELLED[screen]; return <Mock><MobileScreen><C /></MobileScreen></Mock>; }
  if (OWN[screen]) { const C = OWN[screen]; return <Mock>{screen === "import" ? <MobileScreen><C /></MobileScreen> : <C />}</Mock>; }
  const C = DESKTOP[screen];
  return <Mock><div className="flex min-h-screen bg-slate-50 dark:bg-slate-950"><Sidebar /><main className="flex-1 overflow-auto"><C /></main></div></Mock>;
}
