import type { Metadata } from "next";
import OutboxSync from "@/components/mobile/OutboxSync";
import MobileShell from "@/components/mobile/MobileShell";
import ModuleScope from "@/components/layout/ModuleScope";

export const metadata: Metadata = {
  title: "MoneyMind",
};

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  // Full-screen phone layout: no sidebar; the bottom bar stays put while the screens change
  return <><OutboxSync /><ModuleScope className="contents"><MobileShell>{children}</MobileShell></ModuleScope></>;
}
