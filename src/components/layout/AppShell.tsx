import type { ReactNode } from "react";
import Sidebar from "@/components/layout/Sidebar";
import ModuleScope from "@/components/layout/ModuleScope";

/**
 * The desktop frame every module page sits in: the sidebar (or, on narrow windows, the slim top bar)
 * and the scrolling content area, scoped to the current module. A module's route layout is just
 * `<AppShell>{children}</AppShell>`, plus any server-side guard it needs (see dashboard/layout.tsx).
 * The phone app has its own frames (src/app/mobile, <MobileScreen>), so the two can evolve independently.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <ModuleScope className="flex flex-col md:flex-row min-h-dvh bg-slate-50 dark:bg-slate-950">
      <Sidebar />
      <main className="flex-1 overflow-auto">{children}</main>
    </ModuleScope>
  );
}
