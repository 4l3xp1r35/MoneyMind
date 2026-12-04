"use client";

export default function ImportStep({ onImport, onSkip }: { onImport: () => void; onSkip: () => void }) {
  return (
    <>
      <p className="text-sm text-slate-500 text-center">
        Almost done! Bring in your history by importing your bank statements, or skip and add transactions later.
      </p>

      <button
        type="button"
        onClick={onImport}
        className="w-full text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 p-5 flex items-center gap-4 transition-colors"
      >
        <span className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-2xl">📥</span>
        <span className="flex-1">
          <span className="block font-semibold text-slate-800 dark:text-slate-100">Import transactions</span>
          <span className="block text-sm text-slate-500">Upload one or more CSV or PDF bank statements and choose the account each one belongs to.</span>
        </span>
        <span className="text-slate-400 text-xl" aria-hidden="true">→</span>
      </button>

      <div className="flex justify-center">
        <button type="button" onClick={onSkip}
          className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
          Skip — go to the dashboard
        </button>
      </div>
    </>
  );
}
