"use client";

import { useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import { SHEET_LEAVE_MS } from "@/hooks/useSheetClose";

/** Width of the revealed action (px). */
const ACTION_W = 84;

/**
 * A list row that slides left to reveal one destructive action behind it (iOS/Android mail style).
 * Touch drags only; a vertical move scrolls the page as usual. A tap on an open row closes it.
 * The action is a real button after the row: keyboard focus on it slides the row open, so it is
 * never reachable but invisible.
 */
export default function SwipeRow({ open, onOpenChange, actionLabel, actionAria, onAction, removes = true, children }: {
  open: boolean;
  /** The action removes the row: it collapses before `onAction` runs, so the list closes the gap */
  removes?: boolean;
  onOpenChange: (open: boolean) => void;
  actionLabel: string;
  actionAria: string;
  /** `viaKeyboard` is true when the action was triggered with Enter/Space rather than a tap */
  onAction: (viaKeyboard: boolean) => void;
  children: React.ReactNode;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const g = useRef<{ x: number; y: number; base: number; horiz: boolean | null } | null>(null);
  const moved = useRef(false);
  const armed = useRef(false); // past the point where letting go leaves the action open
  const [leaving, setLeaving] = useState(false);
  const offset = drag ?? (open ? -ACTION_W : 0);

  const act = (viaKeyboard: boolean) => {
    if (leaving) return;
    haptic("warning");
    if (!removes) { onAction(viaKeyboard); return; }
    setLeaving(true);
    pendingAction.current = () => onAction(viaKeyboard);
    window.setTimeout(() => runPending(), SHEET_LEAVE_MS + 120); // safety: no transitionend (hidden tab)
  };
  const pendingAction = useRef<(() => void) | null>(null);
  const runPending = () => { const run = pendingAction.current; pendingAction.current = null; run?.(); };

  const end = () => {
    g.current = null;
    if (drag !== null) { onOpenChange(drag < -ACTION_W / 2); setDrag(null); }
  };

  return (
    <div className="mm-collapse" data-leaving={leaving || undefined}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && leaving) runPending(); }}>
    <div className="relative overflow-hidden">
      {/* The row: slides over the action; opaque so the action stays hidden when closed */}
      <div
        className="relative z-[1] bg-slate-50 dark:bg-slate-950 touch-pan-y"
        style={{
          transform: `translateX(${offset}px)`,
          transition: drag !== null ? "none" : "transform 220ms var(--ease-out)",
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return;
          g.current = { x: e.clientX, y: e.clientY, base: open ? -ACTION_W : 0, horiz: null };
          armed.current = open;
          moved.current = false;
        }}
        onPointerMove={(e) => {
          const s = g.current;
          if (!s) return;
          const mx = e.clientX - s.x, my = e.clientY - s.y;
          if (s.horiz === null) {
            if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
            s.horiz = Math.abs(mx) > Math.abs(my) * 1.2;
            if (!s.horiz) { g.current = null; return; }
          }
          moved.current = true;
          // Past the action it resists, so the row never flies off
          const raw = s.base + mx;
          const next = raw < -ACTION_W ? -ACTION_W + (raw + ACTION_W) * 0.25 : Math.min(0, raw);
          const arm = next < -ACTION_W / 2;
          if (arm !== armed.current) { armed.current = arm; if (arm) haptic("tap"); }
          setDrag(next);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onClickCapture={(e) => {
          // The click that ends a drag, or a tap on an open row, only closes it
          if (moved.current || open) {
            e.stopPropagation();
            e.preventDefault();
            if (!moved.current) onOpenChange(false);
            moved.current = false;
          }
        }}
        onFocusCapture={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) onOpenChange(false); }}
      >
        {children}
      </div>
      {/* The action, behind the row (after it in the DOM: Tab reaches the row first) */}
      <button type="button" aria-label={actionAria} tabIndex={0}
        onClick={(e) => act(e.detail === 0)}
        onFocus={() => onOpenChange(true)}
        className="absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-0.5 bg-red-600 text-white text-[13px] font-semibold focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
        style={{ width: ACTION_W }}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
        {actionLabel}
      </button>
    </div>
    </div>
  );
}
