"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";

// ─── Inline row editor ───────────────────────────────────────────────────────
export function EditableRow({
  label,
  badge,
  badgeColor,
  extra,
  onSave,
  onDelete,
  deleteError,
  deleteOpensDialog = false,
}: {
  label: string;
  badge?: string;
  badgeColor?: string;
  /** Rendered after the name (e.g. the category scope switch) */
  extra?: React.ReactNode;
  onSave: (name: string) => Promise<string | null>;
  onDelete: () => Promise<void>;
  deleteError?: string;
  /** The delete button opens its own dialog: skip the inline "Delete? Yes / No" */
  deleteOpensDialog?: boolean;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(label);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function save() {
    if (!value.trim() || value.trim() === label) { setEditing(false); return; }
    setSaving(true);
    const err = await onSave(value.trim());
    if (err) { setError(err); setSaving(false); }
    else { setEditing(false); setSaving(false); setError(""); }
  }

  async function del() {
    setDeleting(true);
    await onDelete();
    setDeleting(false);
    setConfirmDelete(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 px-3 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50 group">
      {badge && <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${badgeColor}`}>{badge}</span>}

      {editing ? (
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setEditing(false); setValue(label); } }}
          className="flex-1 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        />
      ) : (
        <span className="flex-1 min-w-32 text-sm text-slate-700 dark:text-slate-300">{label}</span>
      )}

      {error && <span className="text-xs text-red-700 dark:text-red-400">{error}</span>}
      {extra}

      <div className="flex gap-1">
        {editing ? (
          <>
            <button onClick={save} disabled={saving} className="px-2.5 py-1 text-xs rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors">
              {saving ? "…" : t("Save")}
            </button>
            <button onClick={() => { setEditing(false); setValue(label); setError(""); }} className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
              {t("Cancel")}
            </button>
          </>
        ) : (
          <>
            <button onClick={() => setEditing(true)} className="p-2 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors" title={t("Rename")} aria-label={t("Rename")}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
            {confirmDelete ? (
              <div className="flex items-center gap-1">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("Delete?")}</span>
                <button onClick={del} disabled={deleting} className="px-2 py-1 text-xs rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors">
                  {deleting ? "…" : t("Yes")}
                </button>
                <button onClick={() => setConfirmDelete(false)} className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 transition-colors">
                  {t("No")}
                </button>
              </div>
            ) : (
              <button onClick={() => (deleteOpensDialog ? void onDelete() : setConfirmDelete(true))} className="p-2 rounded-md text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors" title={t("Delete")} aria-label={t("Delete")}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
                </svg>
              </button>
            )}
          </>
        )}
      </div>
      {deleteError && <span className="text-xs text-red-400 ml-1">{deleteError}</span>}
    </div>
  );
}

// ─── Add row form ─────────────────────────────────────────────────────────────
export function AddRow({ onAdd, placeholder }: { onAdd: (name: string) => Promise<string | null>; placeholder: string }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setSaving(true);
    const err = await onAdd(value.trim());
    if (err) { setError(err); setSaving(false); }
    else { setValue(""); setError(""); setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="flex gap-2 mt-2">
      <input
        value={value}
        onChange={(e) => { setValue(e.target.value); setError(""); }}
        placeholder={placeholder}
        className="flex-1 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
      />
      <button type="submit" disabled={saving || !value.trim()} className="px-3 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 transition-colors">
        {saving ? "…" : t("Add")}
      </button>
      {error && <span className="text-xs text-red-700 dark:text-red-400 self-center">{error}</span>}
    </form>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
