"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Text you can rename in place: tap/click it, type, Enter (or leaving the field) saves, Escape cancels.
 * Used for item and list names so a rename doesn't need the full edit form.
 */
export default function InlineName({ value, onSave, label, maxLength = 120, disabled = false, className = "", inputClassName = "", children }: {
  value: string;
  onSave: (name: string) => Promise<string | null>;
  /** Accessible label of the button, e.g. "Rename Milk". */
  label: string;
  maxLength?: number;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  /** Extra content shown after the name when not editing (e.g. ×2). */
  children?: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false); // Enter + the blur that follows must save once

  useEffect(() => { if (editing) { input.current?.focus(); input.current?.select(); } }, [editing]);

  function start() { if (disabled) return; setDraft(value); setError(null); done.current = false; setEditing(true); }

  async function commit() {
    if (done.current) return;
    done.current = true;
    const name = draft.trim();
    if (!name || name === value) { setEditing(false); return; }
    setSaving(true);
    const err = await onSave(name);
    setSaving(false);
    if (err) { setError(err); done.current = false; input.current?.focus(); return; }
    setEditing(false);
  }

  if (editing) return (
    <span className="block min-w-0">
      <input ref={input} value={draft} maxLength={maxLength} disabled={saving} aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); void commit(); }
          // Escape cancels only the rename — not the sheet/dialog around it
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done.current = true; setEditing(false); }
        }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full min-w-0 rounded-lg border border-emerald-400 bg-white dark:bg-slate-800 px-2 py-1 outline-none focus:ring-2 focus:ring-emerald-500 ${inputClassName}`} />
      {error && <span className="block text-xs text-red-700 dark:text-red-400 mt-0.5">{error}</span>}
    </span>
  );

  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); start(); }} disabled={disabled} aria-label={label} title={disabled ? undefined : label}
      className={`block max-w-full text-left rounded-md -mx-1 px-1 truncate ${disabled ? "cursor-default" : "cursor-text hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200/60 dark:active:bg-slate-700"} ${className}`}>
      {value}{children}
    </button>
  );
}
