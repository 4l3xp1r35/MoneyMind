"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import {
  btnCls, BulkBar, bulkDelete, cardCls, checkboxCls, dateInputToIso, dateOnly, IconButton, inputCls, labelCls, num, toDateInput,
  useSelection, type Reading, type Vehicle,
} from "./shared";

import { confirmDialog } from "@/components/ConfirmDialog";
interface Props {
  vehicle: Vehicle;
  readings: Reading[];
  lastKm: number | null;
  onChanged: () => Promise<void> | void;
}

/** Manual odometer readings. Km typed at refuels count too (shown in the Refuels list). */
export default function OdometerPanel({ vehicle, readings, lastKm, onChanged }: Props) {
  const { t } = useI18n();
  const [date, setDate] = useState(toDateInput(new Date()));
  const [kmValue, setKmValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sel = useSelection(useMemo(() => readings.map((r) => r.id), [readings]));
  const [bulkBusy, setBulkBusy] = useState(false);

  const value = Number(kmValue.replace(/\D/g, ""));
  const low = lastKm !== null && kmValue.trim() !== "" && value < lastKm;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/odometer`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: dateInputToIso(date), km: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      setKmValue("");
      await onChanged();
    } finally { setSaving(false); }
  }

  async function remove(id: string) {
    if (!(await confirmDialog(t("Delete this odometer reading?")))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/odometer?readingId=${encodeURIComponent(id)}`, { method: "DELETE" });
    await onChanged();
  }

  async function removeMany(target: string[] | "all") {
    const n = target === "all" ? readings.length : target.length;
    if (!(await confirmDialog(t("Delete {n} odometer readings?", { n })))) return;
    setBulkBusy(true); setError(null);
    try {
      const err = await bulkDelete(`/api/vehicles/${encodeURIComponent(vehicle.id)}/odometer`, target);
      if (err) setError(t(err));
      sel.clear();
      await onChanged();
    } finally { setBulkBusy(false); }
  }

  return (
    <div className={`${cardCls} p-5 space-y-4`}>
      <div>
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("Odometer")}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("Add the km every now and then (e.g. at the start of each month) to see km per month and cost per km.")}</p>
      </div>
      <form onSubmit={add} className="flex items-end gap-2 flex-wrap">
        <div>
          <label htmlFor="odo-date" className={labelCls}>{t("Date")}</label>
          <input id="odo-date" type="date" required value={date} max={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="odo-km" className={labelCls}>{t("Odometer (km)")}</label>
          <input id="odo-km" inputMode="numeric" required value={kmValue} onChange={(e) => setKmValue(e.target.value)} placeholder={lastKm !== null ? String(lastKm) : "125000"} className={`${inputCls} w-36`} />
        </div>
        <button type="submit" disabled={saving || !kmValue.trim()} className={btnCls}>{saving ? t("Saving…") : t("Add")}</button>
      </form>
      {low && <p className="text-xs text-amber-600">{t("Lower than the last reading ({km}).", { km: num(lastKm!, 0) })}</p>}
      {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}

      {readings.length > 0 && (
        <div className="-mx-5 border-t border-slate-100 dark:border-slate-800">
          <BulkBar t={t} total={readings.length} selectedCount={sel.selected.size} busy={bulkBusy}
            onDeleteSelected={() => void removeMany([...sel.selected])} onDeleteAll={() => void removeMany("all")} onClear={sel.clear} />
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm max-h-80 overflow-y-auto px-5">
            {readings.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-1 text-slate-700 dark:text-slate-300">
                <input type="checkbox" className={checkboxCls} aria-label={t("Select")} checked={sel.selected.has(r.id)} onChange={() => sel.toggle(r.id)} />
                <span className="flex-1">{dateOnly(r.date)}</span>
                <span className="tabular-nums font-medium">{num(r.km, 0)} km</span>
                <IconButton kind="delete" label={t("Delete")} onClick={() => void remove(r.id)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
