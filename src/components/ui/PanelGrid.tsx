"use client";

import type { ReactNode } from "react";
import { useWorkspace } from "@/components/workspace";

/** How much of the row a panel takes on wide screens (it is always full width on narrow ones). */
export type PanelSpan = "narrow" | "half" | "wide" | "full";

export interface PanelSlot {
  id: string;
  /** The module whose data the panel shows; omitted for cross-module panels. Hidden when the workspace lacks it. */
  module?: string;
  span: PanelSpan;
  node: ReactNode;
}

const spanClass: Record<PanelSpan, string> = {
  narrow: "lg:col-span-2",
  half: "lg:col-span-3",
  wide: "lg:col-span-4",
  full: "lg:col-span-6",
};

/**
 * The body of an overview page as a list of panels on a six-column grid.
 * The page decides *which* panels exist (any kind: charts, lists, figures, progress) and their width;
 * the grid places them and drops those whose module is not in the active workspace.
 * A business overview is another list of slots, not another layout.
 */
export default function PanelGrid({ slots, className = "" }: { slots: PanelSlot[]; className?: string }) {
  const { modules } = useWorkspace();
  const visible = slots.filter((s) => !s.module || modules.some((m) => m.id === s.module));
  return (
    <div className={`grid grid-cols-1 lg:grid-cols-6 gap-x-10 gap-y-8 ${className}`}>
      {visible.map((s) => <div key={s.id} className={`min-w-0 ${spanClass[s.span]}`}>{s.node}</div>)}
    </div>
  );
}
