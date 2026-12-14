"use client";

import { useEffect, useId, useState } from "react";
import { useDialog } from "@/hooks/useDialog";
import { TRANSFER_CATEGORY_NAMES } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import CategoryManager, { type ManagedCategory } from "@/components/settings/CategoryManager";

/**
 * Full-height bottom sheet to rename / change type / delete / add categories on the phone.
 * Wraps the shared CategoryManager in `.mobile-shell` so text and controls get touch sizes.
 * Loads the list itself when `categories` isn't given, and reports every change through `onChange`.
 */
export default function CategoryManagerSheet({ categories, onChange, onClose }: {
  categories?: ManagedCategory[];
  onChange?: (list: ManagedCategory[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [list, setList] = useState<ManagedCategory[] | null>(categories ?? null);
  const dialogRef = useDialog(onClose);
  const titleId = useId();

  useEffect(() => {
    if (!categories) fetch("/api/category").then((r) => (r.ok ? r.json() : [])).then(setList).catch(() => setList([]));
  }, [categories]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className="outline-none mobile-shell fixed bottom-0 inset-x-0 z-[70] max-h-[92dvh] flex flex-col rounded-t-3xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xl">
        <div className="flex items-center gap-3 px-4 pt-4 pb-2 shrink-0">
          <h2 id={titleId} className="flex-1 text-lg font-semibold">{t("Manage categories")}</h2>
          <button onClick={onClose} aria-label={t("Close")} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-4" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}>
          {list === null ? <p className="text-slate-600 dark:text-slate-400 py-6">{t("Loading…")}</p> : (
            <CategoryManager categories={list} hideNames={TRANSFER_CATEGORY_NAMES}
              onChange={(next) => { setList(next); onChange?.(next); }} />
          )}
        </div>
      </div>
    </>
  );
}
