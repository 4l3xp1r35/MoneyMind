"use client";

import type { CSSProperties, ReactNode } from "react";
import { usePathname } from "next/navigation";
import { moduleForPath, moduleHue } from "@/lib/modules";

/**
 * Marks the subtree with the module the current route belongs to:
 * `data-module="<id>"` for module-specific CSS, and `--module-hue` so `text-module`, `bg-module`,
 * `border-module` (globals.css) take the module's identity colour without the component knowing which module it is in.
 * Outside any module the hue falls back to the neutral overview tone.
 */
export default function ModuleScope({ className, children }: { className?: string; children: ReactNode }) {
  const m = moduleForPath(usePathname() ?? "");
  const style = m ? ({ "--module-hue": moduleHue(m.id) } as CSSProperties) : undefined;
  return <div data-module={m?.id} className={className} style={style}>{children}</div>;
}
