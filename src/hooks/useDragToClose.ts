"use client";

import { useRef } from "react";

/**
 * Drag a bottom sheet down by its grabber to close it, as the grabber suggests.
 * Spread the returned props on the grabber area; `sheet` is the sheet element to move.
 * `onClose` may refuse (e.g. it asks to discard first): the sheet then springs back.
 */
export function useDragToClose(sheet: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const start = useRef<number | null>(null);
  const reset = () => {
    const el = sheet.current;
    if (!el) return;
    el.style.transition = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "" : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "";
  };
  return {
    style: { touchAction: "none" } as React.CSSProperties,
    onPointerDown: (e: React.PointerEvent) => {
      start.current = e.clientY;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      if (sheet.current) sheet.current.style.transition = "none";
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current === null || !sheet.current) return;
      const dy = Math.max(0, e.clientY - start.current);
      sheet.current.style.transform = `translateY(${dy}px)`;
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (start.current === null) return;
      const dy = e.clientY - start.current;
      start.current = null;
      if (dy > 96) {
        // Leave from where the finger let go: only spring back if the close was refused
        onClose();
        requestAnimationFrame(() => { if (sheet.current && !sheet.current.hasAttribute("data-closing")) reset(); });
      } else reset();
    },
    onPointerCancel: () => { start.current = null; reset(); },
  };
}
