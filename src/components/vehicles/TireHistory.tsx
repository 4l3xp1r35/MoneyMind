"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { confirmDialog } from "@/components/ConfirmDialog";
import { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import { btnCls, dateInputToIso, dateOnly, IconButton, inputCls, km, labelCls, toDateInput, type Vehicle } from "./shared";

/** ⋯ button of the tyres figure: opens the history. */
export function TireMenuButton({ onClick, expanded, className = "" }: { onClick: () => void; expanded: boolean; className?: string }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onClick} aria-label={t("Tyre history")} title={t("Tyre history")} aria-expanded={expanded}
      className={`flex items-center justify-center rounded-lg text-lg leading-none text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200/60 dark:active:bg-slate-800 ${className}`}>⋯</button>
  );
}

/** Every tyre change of a vehicle (latest first), with a small form to add one. */
export default function TireHistory({ vehicle, onChanged, variant = "card" }: { vehicle: Vehicle; onChanged: () => Promise<void> | void; variant?: "card" | "sheet" }) {
  const { t } = useI18n();
  const sheet = variant === "sheet";
  const [kmValue, setKmValue] = useState("");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/vehicles/${encodeURIComponent(vehicle.id)}/tires`;
  const digits = kmValue.replace(/\D/g, "");

  async function send(input: string, init: RequestInit): Promise<boolean> {
    setBusy(true); setError(null);
    try {
      const res = await fetch(input, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return false; }
      await onChanged();
      return true;
    } catch { setError(t("Unknown error")); return false; }
    finally { setBusy(false); }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!digits) return;
    const ok = await send(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ km: Number(digits), date: date || null }) });
    if (ok) setKmValue("");
  }

  async function remove(id: string) {
    if (!(await confirmDialog(t("Delete this tyre change?")))) return;
    await send(`${url}?changeId=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  const label = sheet ? sheetLabelCls : labelCls;
  const input = sheet ? sheetInputCls : `${inputCls} w-full`;

  return (
    <div className="space-y-4">
      <form onSubmit={add} className={sheet ? "space-y-3" : "flex items-end gap-2 flex-wrap"}>
        <div className={sheet ? "grid grid-cols-2 gap-2" : "contents"}>
          <div className={sheet ? "min-w-0" : "w-36"}>
            <label htmlFor="tire-km" className={label}>{t("Changed at (km)")}</label>
            <input id="tire-km" inputMode="numeric" required maxLength={10} value={kmValue} onChange={(e) => setKmValue(e.target.value)} placeholder="45000" className={input} />
          </div>
          <div className="min-w-0">
            <label htmlFor="tire-date" className={label}>{t("Date")}</label>
            <input id="tire-date" type="date" min="2000-01-01" max={toDateInput(new Date())} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
          </div>
        </div>
        <button type="submit" disabled={busy || !digits}
          className={sheet ? "w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50" : btnCls}>
          {busy ? t("Saving…") : t("Add")}
        </button>
      </form>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      {vehicle.tires.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("No tyre changes yet.")}</p>
      ) : (
        <ul className={`divide-y divide-slate-100 dark:divide-slate-800 ${sheet ? "text-base" : "text-sm max-h-80 overflow-y-auto"}`}>
          {vehicle.tires.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-1 text-slate-700 dark:text-slate-300">
              <span className="font-medium tabular-nums">{km(c.km)}</span>
              <span className="flex-1 text-slate-500 dark:text-slate-400">{c.date ? dateOnly(dateInputToIso(c.date)) : ""}</span>
              <IconButton kind="delete" label={t("Delete")} disabled={busy} onClick={() => void remove(c.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
