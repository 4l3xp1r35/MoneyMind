"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { eur, type Vehicle } from "./shared";

const nowLocal = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/**
 * Adds one charging session by hand (energy consumed, when, how long). Its cost is
 * kWh × the vehicle's price per kWh, like imported sessions. Saved with source "Manual".
 * `variant="sheet"` renders the dark, touch-sized look of the mobile sheets.
 */
export default function ManualChargeForm({ vehicle, onSaved, onCancel, variant = "card" }: {
  vehicle: Vehicle; onSaved: (msg: string) => void; onCancel?: () => void; variant?: "card" | "sheet";
}) {
  const { t } = useI18n();
  const [when, setWhen] = useState(nowLocal());
  const [kwhValue, setKwhValue] = useState("");
  const [hours, setHours] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const energy = Number(kwhValue.replace(",", "."));
  const durationMin = Math.max(0, Math.round(Number(hours.replace(",", ".") || 0) * 60));
  const sheet = variant === "sheet";
  const input = sheet
    ? "w-full px-4 py-3 rounded-xl bg-slate-800 text-slate-200 text-base placeholder-slate-600 outline-none focus:ring-2 focus:ring-emerald-500"
    : "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
  const label = sheet ? "text-sm font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block" : "block text-xs font-medium text-slate-500 mb-1";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!(energy > 0)) { setError(t("Enter the energy charged (kWh).")); return; }
    setSaving(true); setError(null);
    try {
      const start = new Date(when);
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/charging`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "Manual",
          sessions: [{ startAt: start.toISOString(), endAt: durationMin ? new Date(start.getTime() + durationMin * 60_000).toISOString() : null, durationMin, energyKwh: energy }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      if (data.inserted === 0) { setError(t("There's already a charging session at this exact time.")); return; }
      setKwhValue(""); setHours("");
      onSaved(t("Charging of {kwh} kWh saved.", { kwh: String(energy).replace(".", ",") }));
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={save} className={sheet ? "space-y-4" : "space-y-3"}>
      <div className={sheet ? "space-y-4" : "grid grid-cols-1 sm:grid-cols-3 gap-3"}>
        <div>
          <label htmlFor={`mc-kwh-${variant}`} className={label}>{t("Energy (kWh)")}</label>
          <input id={`mc-kwh-${variant}`} required autoFocus inputMode="decimal" value={kwhValue} onChange={(e) => setKwhValue(e.target.value)} placeholder="32,5"
            className={`${input} ${sheet ? "text-2xl font-bold tabular-nums" : ""}`} />
        </div>
        <div>
          <label htmlFor={`mc-when-${variant}`} className={label}>{t("Start")}</label>
          <input id={`mc-when-${variant}`} type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor={`mc-hours-${variant}`} className={label}>{t("Duration (hours, optional)")}</label>
          <input id={`mc-hours-${variant}`} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="4,5" className={input} />
        </div>
      </div>
      <p className={sheet ? "text-sm text-slate-500 text-center" : "text-xs text-slate-400"}>
        {vehicle.kwhPrice > 0
          ? t("Cost: {kwh} kWh × {price}/kWh = {amount}", { kwh: energy > 0 ? String(energy).replace(".", ",") : "0", price: eur(vehicle.kwhPrice), amount: eur((energy > 0 ? energy : 0) * vehicle.kwhPrice) })
          : t("Set the price per kWh to see what it costs.")}
      </p>
      {error && <p className={sheet ? "text-base text-center text-red-400" : "text-sm text-red-500"}>{error}</p>}
      <div className={sheet ? "" : "flex gap-2"}>
        <button type="submit" disabled={saving || !kwhValue.trim()}
          className={sheet
            ? "w-full py-4 rounded-2xl bg-emerald-500 text-white font-bold text-lg active:bg-emerald-600 disabled:opacity-50"
            : "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white disabled:opacity-50"}>
          {saving ? t("Saving…") : t("Save charging")}
        </button>
        {onCancel && !sheet && (
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>
        )}
      </div>
    </form>
  );
}
