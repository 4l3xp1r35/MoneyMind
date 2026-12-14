"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { useDialog } from "@/hooks/useDialog";

export interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  /** Red confirm button. Defaults to true for delete/remove/disconnect messages. */
  danger?: boolean;
}

type Kind = "confirm" | "notice" | "prompt";
interface Pending extends ConfirmOptions {
  message: string;
  kind: Kind;
  placeholder?: string;
  /** confirm → true/false · notice → true · prompt → the text, or false when cancelled */
  resolve: (result: boolean | string) => void;
}

let open: ((p: Pending) => void) | null = null;

/**
 * App-styled replacement for window.confirm(). Resolves true when confirmed.
 *   if (!(await confirmDialog(t("Delete this goal?")))) return;
 */
export function confirmDialog(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  if (!open) return Promise.resolve(typeof window !== "undefined" && window.confirm(message)); // provider not mounted
  return new Promise((resolve) => open!({ ...opts, message, kind: "confirm", resolve: (r) => resolve(r === true) }));
}

/** App-styled replacement for window.alert(): one OK button. */
export function noticeDialog(message: string, opts: { title?: string } = {}): Promise<void> {
  if (!open) { if (typeof window !== "undefined") window.alert(message); return Promise.resolve(); }
  return new Promise((resolve) => open!({ ...opts, message, kind: "notice", danger: false, resolve: () => resolve() }));
}

/** App-styled replacement for window.prompt(): resolves the trimmed text, or null when cancelled/empty. */
export function promptDialog(message: string, opts: { title?: string; placeholder?: string; confirmLabel?: string } = {}): Promise<string | null> {
  if (!open) return Promise.resolve(typeof window !== "undefined" ? window.prompt(message)?.trim() || null : null);
  return new Promise((resolve) => open!({ ...opts, message, kind: "prompt", danger: false, resolve: (r) => resolve(typeof r === "string" && r.trim() ? r.trim() : null) }));
}

const DESTRUCTIVE = /^\s*(delete|remove|disconnect|apagar|remover|retirar|desligar|eliminar)/i;

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    open = (p) => setPending((cur) => { cur?.resolve(false); return p; }); // a new question cancels an unanswered one
    return () => { open = null; };
  }, []);

  const close = useCallback((result: boolean | string) => {
    setPending((cur) => { cur?.resolve(result); return null; });
  }, []);

  return (
    <>
      {children}
      {pending && <ConfirmBox pending={pending} close={close} />}
    </>
  );
}

/** Mounted only while a question is open, so it joins the app's dialog stack (useDialog) on top of any sheet. */
function ConfirmBox({ pending, close }: { pending: Pending; close: (result: boolean | string) => void }) {
  const { t } = useI18n();
  const ref = useDialog(() => close(false)); // Escape cancels, Tab stays inside, focus returns to the opener
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const danger = pending.kind === "confirm" && (pending.danger ?? DESTRUCTIVE.test(pending.message));

  // Prompt: focus the field. Destructive: focus Cancel so a stray Enter doesn't delete; otherwise focus Confirm
  useEffect(() => {
    if (pending.kind === "prompt") inputRef.current?.focus({ preventScroll: true });
    else (danger ? cancelRef : confirmRef).current?.focus({ preventScroll: true });
  }, [danger, pending.kind]);
  const submit = () => close(pending.kind === "prompt" ? text : true);

  const label = pending.confirmLabel ?? (danger
    ? /^\s*(remove|remover|retirar)/i.test(pending.message) ? t("Remove")
      : /^\s*(disconnect|desligar)/i.test(pending.message) ? t("Disconnect") : t("Delete")
    : pending.kind === "notice" ? t("OK") : t("Confirm"));

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}>
      <div className="mm-backdrop absolute inset-0 bg-slate-900/50 pointer-events-none" aria-hidden />
      <div
        ref={ref} tabIndex={-1}
        role="alertdialog" aria-modal="true" aria-labelledby={pending.title || pending.kind === "confirm" ? "confirm-title" : "confirm-msg"} aria-describedby="confirm-msg"
        className="mm-adaptive relative w-full sm:max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 outline-none"
      >
        <div className="flex items-start gap-3">
          <span className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center ${danger ? "bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400" : pending.kind === "confirm" ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`} aria-hidden>
            {danger ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
            )}
          </span>
          <div className="min-w-0 pt-1">
            {(pending.title || pending.kind === "confirm") && (
              <h2 id="confirm-title" className="text-sm font-semibold text-slate-800 dark:text-slate-100">{pending.title ?? (danger ? t("Are you sure?") : t("Confirm"))}</h2>
            )}
            <p id="confirm-msg" className={`text-sm break-words ${pending.title || pending.kind === "confirm" ? "mt-1 text-slate-600 dark:text-slate-300" : "text-slate-800 dark:text-slate-100"}`}>{pending.message}</p>
            {pending.kind === "prompt" && (
              <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={pending.placeholder}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} aria-labelledby="confirm-msg"
                className="mt-3 w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 outline-none focus:ring-2 focus:ring-brand dark:focus:ring-brand-lit" />
            )}
          </div>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-5">
          {pending.kind !== "notice" && <button ref={cancelRef} type="button" onClick={() => close(false)}
            className="px-4 py-2.5 sm:py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t("Cancel")}
          </button>}
          <button ref={confirmRef} type="button" onClick={submit}
            className={`px-4 py-2.5 sm:py-2 text-sm font-medium rounded-lg text-white transition-colors ${danger ? "bg-red-600 hover:bg-red-700" : "bg-emerald-700 hover:bg-emerald-800"}`}>
            {label}
          </button>
        </div>
      </div>
    </div>
  );
}
