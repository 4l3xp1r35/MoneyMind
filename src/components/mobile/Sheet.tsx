"use client";

import { useId } from "react";
import { useDialog } from "@/hooks/useDialog";
import { useDragToClose } from "@/hooks/useDragToClose";
import { useSheetClose } from "@/hooks/useSheetClose";
import { useScrollLock } from "@/hooks/useScrollLock";

/**
 * Bottom sheet used by the mobile screens: dimmed backdrop (tap to close) + panel from the bottom.
 * A modal dialog for assistive tech: named by its title (or `label`), focus kept inside, Escape closes.
 */
export default function Sheet({ onClose, title, label, children }: { onClose: () => void; title?: string; label?: string; children: React.ReactNode }) {
  const titleId = useId();
  const { closing, close, onAnimationEnd } = useSheetClose(onClose, () => ref.current);
  const dismiss = () => close();
  const ref = useDialog(dismiss);
  const drag = useDragToClose(ref, dismiss);
  useScrollLock();
  return (
    <>
      <div className="mm-backdrop fixed inset-0 z-40 bg-black/45" data-closing={closing || undefined} onClick={dismiss} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : label}
        tabIndex={-1}
        data-closing={closing || undefined}
        onAnimationEnd={onAnimationEnd}
        className="mm-sheet fixed bottom-0 left-0 right-0 z-50 max-h-[90dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 rounded-t-[20px] px-4 pt-4 shadow-2xl text-slate-900 dark:text-slate-100 outline-none"
        style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
      >
        <div aria-hidden {...drag} className="-mt-4 pt-4 pb-4 -mx-4 cursor-grab"><div className="w-9 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" /></div>
        {title && <h2 id={titleId} className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-4">{title}</h2>}
        {children}
      </div>
    </>
  );
}

export const sheetLabelCls = "text-sm font-medium text-slate-600 dark:text-slate-400 mb-1.5 block";
export const sheetInputCls = "w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-base placeholder-slate-600 dark:placeholder-slate-400 outline-none focus:ring-2 focus:ring-brand dark:focus:ring-brand-lit";
