"use client";

import { useLayoutEffect, useRef } from "react";
import { useDialog } from "@/hooks/useDialog";

/**
 * Drop as the first child of any overlay that isn't built on <Sheet>: it makes the overlay a modal dialog.
 * Escape and the phone's Back button close it, focus moves inside and Tab stays inside, and focus returns
 * to the opener on close. The dialog is the overlay's `[role="dialog"]` panel, or the overlay itself, which
 * then gets `role="dialog"` and is named by its first heading.
 */
export default function BackToClose({ onClose }: { onClose: () => void }) {
  const dialog = useDialog<HTMLElement>(onClose);
  const marker = useRef<HTMLSpanElement>(null);
  // Runs before useDialog's effect, so the dialog element is known when focus moves in
  useLayoutEffect(() => {
    const host = marker.current?.parentElement;
    if (!host) return;
    const panel = host.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) {
      host.setAttribute("role", "dialog");
      host.setAttribute("aria-modal", "true");
      const heading = host.querySelector<HTMLElement>("h1, h2, h3");
      if (heading && !host.hasAttribute("aria-label") && !host.hasAttribute("aria-labelledby")) {
        if (!heading.id) heading.id = `dlg-${Math.random().toString(36).slice(2, 9)}`;
        host.setAttribute("aria-labelledby", heading.id);
      }
    }
    (dialog as { current: HTMLElement | null }).current = panel ?? host;
  }, [dialog]);
  return <span ref={marker} hidden />;
}
