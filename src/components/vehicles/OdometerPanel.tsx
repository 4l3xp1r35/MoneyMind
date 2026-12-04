"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { btnCls, cardCls, dateInputToIso, dateOnly, inputCls, labelCls, num, toDateInput, type Reading, type Vehicle } from "./shared";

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
    await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/odometer?readingId=${encodeURIComponent(id)}`, { method: "DELETE" });
    await onChanged();
  }

  return (
    <div className={`${cardCls} p-5 space-y-4`}>
      <div>
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">🛣️ {t("Odometer")}</h2>
        <p className="text-xs text-slate-400 mt-0.5">{t("Add the km now and then (e.g. at the start of each month) to see km per month and cost per km.")}</p>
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
      {error && <p className="text-xs text-red-500">{error}</p>}

      {readings.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm max-h-56 overflow-y-auto">
          {readings.map((r) => (
            <li key={r.id} className="group flex items-center justify-between py-2 text-slate-700 dark:text-slate-300">
              <span>{dateOnly(r.date)}</span>
              <span className="flex items-center gap-3">
                <span className="tabular-nums font-medium">{num(r.km, 0)} km</span>
                <button onClick={() => remove(r.id)} title={t("Delete")} aria-label={t("Delete")} className="text-slate-400 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity">✕</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
