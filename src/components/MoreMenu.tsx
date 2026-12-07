"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface MoreMenuItem { label: string; icon?: string; onSelect: () => void; danger?: boolean }

/**
 * "⋯" button with a small menu of secondary actions (edit, delete…).
 * Escape / outside click close it; arrow keys move between items; focus returns to the button.
 */
export default function MoreMenu({ label, items, size = "md" }: { label: string; items: MoreMenuItem[]; size?: "md" | "lg" }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: MouseEvent | TouchEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const els = Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
        const i = els.indexOf(document.activeElement as HTMLElement);
        els[(i + (e.key === "ArrowDown" ? 1 : els.length - 1)) % els.length]?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey, true); // capture: Escape closes the menu, not the sheet behind it
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const btnSize = size === "lg" ? "w-11 h-11 text-xl" : "w-9 h-9 text-lg";

  return (
    <div ref={wrap} className="relative shrink-0">
      <button ref={btn} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className={`${btnSize} rounded-lg flex items-center justify-center leading-none text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 transition-colors`}>
        <span aria-hidden>⋯</span>
      </button>
      {open && (
        <div id={menuId} role="menu" className="absolute right-0 top-full mt-1 z-30 min-w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg p-1">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem"
              onClick={(e) => { e.stopPropagation(); setOpen(false); it.onSelect(); }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg text-left transition-colors focus:outline-none ${it.danger
                ? "text-red-700 dark:text-red-400 hover:bg-red-50 focus:bg-red-50 dark:hover:bg-red-950/40 dark:focus:bg-red-950/40"
                : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 focus:bg-slate-100 dark:hover:bg-slate-700 dark:focus:bg-slate-700"}`}>
              {it.icon && <span aria-hidden>{it.icon}</span>}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
