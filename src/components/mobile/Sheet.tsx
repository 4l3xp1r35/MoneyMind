"use client";

import { useId } from "react";
import { useDialog } from "@/hooks/useDialog";
import { useDragToClose } from "@/hooks/useDragToClose";

/**
 * Bottom sheet used by the mobile screens: dimmed backdrop (tap to close) + panel from the bottom.
 * A modal dialog for assistive tech: named by its title (or `label`), focus kept inside, Escape closes.
 */
export default function Sheet({ onClose, title, label, children }: { onClose: () => void; title?: string; label?: string; children: React.ReactNode }) {
  const titleId = useId();
  const ref = useDialog(onClose);
  const drag = useDragToClose(ref, onClose);
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : label}
        tabIndex={-1}
        className="fixed bottom-0 left-0 right-0 z-50 max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl px-4 pt-4 shadow-2xl text-slate-900 dark:text-slate-100 outline-none"
        style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
      >
        <div aria-hidden {...drag} className="-mt-4 pt-4 pb-4 -mx-4 cursor-grab"><div className="w-12 h-1.5 bg-slate-300/70 dark:bg-slate-700 rounded-full mx-auto" /></div>
        {title && <h2 id={titleId} className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-4">{title}</h2>}
        {children}
      </div>
    </>
  );
}

export const sheetLabelCls = "text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 block";
export const sheetInputCls = "w-full px-4 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base placeholder-slate-600 dark:placeholder-slate-400 outline-none focus:ring-2 focus:ring-emerald-500";
