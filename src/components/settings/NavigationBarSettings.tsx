"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { useNavBar } from "@/components/NavBarProvider";
import BottomBar from "@/components/mobile/BottomBar";
import ModuleIcon from "@/components/layout/ModuleIcon";
import { haptic } from "@/lib/haptics";
import { moduleHue } from "@/lib/modules";
import { moveSlot, replaceSlot } from "@/lib/navBar";

const ROW = 56;

/** The three modules of the phone's bottom bar: pick each one, drag to reorder, with a live preview. */
export default function NavigationBarSettings() {
  const { t } = useI18n();
  const { items, options, setItems, reset, isDefault } = useNavBar();
  const ids = items.map((m) => m.id);
  const [drag, setDrag] = useState<{ from: number; startY: number; dy: number } | null>(null);
  const over = drag ? Math.max(0, Math.min(ids.length - 1, drag.from + Math.round(drag.dy / ROW))) : 0;
  // While dragging, the preview already shows the new order
  const shown = drag ? moveSlot(ids, drag.from, over).map((id) => items.find((m) => m.id === id)!) : items;

  function move(e: React.PointerEvent) {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    const next = Math.max(0, Math.min(ids.length - 1, drag.from + Math.round(dy / ROW)));
    if (next !== over) haptic("tap");
    setDrag({ ...drag, dy });
  }
  function drop() {
    if (drag && over !== drag.from) setItems(moveSlot(ids, drag.from, over));
    setDrag(null);
  }
  function onKey(e: React.KeyboardEvent, i: number) {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (to < 0 || to >= ids.length) return;
    e.preventDefault();
    setItems(moveSlot(ids, i, to));
  }
  /** Rows between the start and the target make room for the dragged one. */
  const offset = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return Math.max(-drag.from * ROW, Math.min((ids.length - 1 - drag.from) * ROW, drag.dy));
    if (i > drag.from && i <= over) return -ROW;
    if (i < drag.from && i >= over) return ROW;
    return 0;
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">{t("Navigation Bar")}</h2>
        <p className="text-[13px] text-slate-600 dark:text-slate-400">{t("Choose the three areas in the phone's bottom bar and drag them into order. More always stays; the + adds what belongs to the screen you are on.")}</p>
      </div>

      <div role="img" aria-label={`${t("Preview")}: ${shown.map((m) => t(m.label)).join(", ")}`}
        className="max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 py-1 overflow-hidden">
        <BottomBar items={shown} activeId={shown[0].id} />
      </div>

      <ul className="max-w-md rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {items.map((m, i) => (
          <li key={m.id} style={{ height: ROW, transform: `translateY(${offset(i)}px)` }}
            className={`relative flex items-center gap-3 pl-4 pr-1 ${drag?.from === i ? "z-10 bg-slate-100 dark:bg-slate-800 rounded-xl" : drag ? "transition-transform duration-150 motion-reduce:transition-none" : ""}`}>
            <span aria-hidden className="shrink-0 [&>svg]:w-5 [&>svg]:h-5" style={{ color: moduleHue(m.id) }}><ModuleIcon id={m.id} /></span>
            <div className="relative flex-1 min-w-0 h-full flex items-center gap-1.5 rounded-lg focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-brand">
              <span aria-hidden className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{t(m.label)}</span>
              <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-500 dark:text-slate-400"><polyline points="6 9 12 15 18 9" /></svg>
              {/* The system picker, over the whole row */}
              <select value={m.id} onChange={(e) => setItems(replaceSlot(ids, i, e.target.value))} aria-label={t("Position {n}", { n: i + 1 })}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer">
                {options.map((o) => <option key={o.id} value={o.id}>{t(o.label)}</option>)}
              </select>
            </div>
            <button type="button" aria-label={t("Move {name}. Use the up and down arrows.", { name: t(m.label) })}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ from: i, startY: e.clientY, dy: 0 }); }}
              onPointerMove={move} onPointerUp={drop} onPointerCancel={() => setDrag(null)} onKeyDown={(e) => onKey(e, i)}
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 touch-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand">
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M5 9h14M5 15h14" /></svg>
            </button>
          </li>
        ))}
      </ul>

      <button type="button" onClick={reset} disabled={isDefault}
        className="min-h-11 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40">
        {t("Restore defaults")}
      </button>
    </div>
  );
}
