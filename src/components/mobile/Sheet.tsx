"use client";

/** Bottom sheet used by the mobile screens: dimmed backdrop (tap to close) + panel sliding from the bottom. */
export default function Sheet({ onClose, title, children }: { onClose: () => void; title?: string; children: React.ReactNode }) {
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className="fixed bottom-0 left-0 right-0 z-50 max-h-[90vh] overflow-y-auto bg-slate-900 rounded-t-3xl px-5 pt-4 shadow-2xl text-white"
        style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
      >
        <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto mb-4" />
        {title && <p className="text-base font-bold text-slate-100 mb-4">{title}</p>}
        {children}
      </div>
    </>
  );
}

export const sheetLabelCls = "text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block";
export const sheetInputCls = "w-full px-3 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-sm placeholder-slate-600 outline-none focus:ring-2 focus:ring-emerald-500";
