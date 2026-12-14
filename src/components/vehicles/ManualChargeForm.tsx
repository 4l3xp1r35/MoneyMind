"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import { eur, type Session, type Vehicle } from "./shared";

/** A moment as the value of a datetime-local input. */
const toLocalInput = (d: Date) => {
  const x = new Date(d); x.setSeconds(0, 0);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const nowLocal = () => toLocalInput(new Date());
const dec = (n: number) => String(n).replace(".", ",");

/**
 * Adds one charging session by hand (energy consumed, when, how long). Its cost is what was
 * paid, when typed in (public stations, work…), else kWh × the home tariff of that day.
 * `variant="sheet"` renders the touch-sized look of the mobile sheets, laid out like the refuel
 * sheet (two-column grid: amount fields first, then when) so both read the same way.
 */
export default function ManualChargeForm({ vehicle, session, onSaved, onCancel, variant = "card" }: {
  vehicle: Vehicle; onSaved: (msg: string) => void; onCancel?: () => void; variant?: "card" | "sheet";
  /** Editing an existing session (imported or manual) instead of adding one */
  session?: Session;
}) {
  const { t } = useI18n();
  const [when, setWhen] = useState(session ? toLocalInput(new Date(session.startAt)) : nowLocal());
  const [kwhValue, setKwhValue] = useState(session ? dec(session.energyKwh) : "");
  // End date & time (optional): the duration is worked out from start → end
  const [until, setUntil] = useState(() => session
    ? (session.endAt ? toLocalInput(new Date(session.endAt)) : session.durationMin ? toLocalInput(new Date(new Date(session.startAt).getTime() + session.durationMin * 60_000)) : "")
    : "");
  const [paid, setPaid] = useState(session?.paid != null ? dec(session.paid) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const energy = Number(kwhValue.replace(",", "."));
  const paidValue = paid.trim() ? Number(paid.replace(",", ".")) : null;
  const startMs = new Date(when).getTime();
  const endMs = until ? new Date(until).getTime() : NaN;
  const endBeforeStart = Number.isFinite(endMs) && endMs <= startMs;
  const durationMin = Number.isFinite(endMs) && endMs > startMs ? Math.round((endMs - startMs) / 60_000) : 0;
  const sheet = variant === "sheet";
  const fid = `${variant}-${session?.id ?? "new"}`; // unique input ids when several forms are on screen
  const input = sheet
    ? sheetInputCls
    : "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
  const label = sheet ? sheetLabelCls : "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";
  const costHint = paidValue !== null
    ? t("Cost: {amount} (what you paid){perKwh}", { amount: eur(paidValue), perKwh: energy > 0 ? ` · ${eur(paidValue / energy)}/kWh` : "" })
    : vehicle.kwhPrice > 0
      ? t("Charged at home? Leave it empty — the home tariff of that day is used (now {price}/kWh).", { price: eur(vehicle.kwhPrice) })
      : t("Charged at home? Leave it empty and add a tariff in the vehicle's settings.");
  const durationHint = endBeforeStart ? <span className="text-red-700 dark:text-red-400">{t("The end must be after the start.")}</span>
    : durationMin ? t("Duration: {d}", { d: `${Math.floor(durationMin / 60)}h ${String(durationMin % 60).padStart(2, "0")}m` })
    : t("Used to split off-peak / peak hours.");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!(energy > 0)) { setError(t("Enter the energy charged (kWh).")); return; }
    if (paidValue !== null && !(paidValue >= 0)) { setError(t("Invalid amount")); return; }
    if (endBeforeStart) { setError(t("The end must be after the start.")); return; }
    if (durationMin > 10_080) { setError(t("A charge can't last more than 7 days.")); return; }
    setSaving(true); setError(null);
    try {
      const start = new Date(when);
      if (session) {
        const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/charging?sessionId=${encodeURIComponent(session.id)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ startAt: start.toISOString(), durationMin, energyKwh: energy, paid: paidValue }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
        onSaved(t("Charging updated."));
        return;
      }
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/charging`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "Manual",
          sessions: [{ startAt: start.toISOString(), endAt: durationMin ? new Date(start.getTime() + durationMin * 60_000).toISOString() : null, durationMin, energyKwh: energy, ...(paidValue !== null ? { cost: paidValue } : {}) }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      if (data.inserted === 0) { setError(t("There's already a charging session at this exact time.")); return; }
      setKwhValue(""); setUntil(""); setPaid("");
      onSaved(t("Charging of {kwh} kWh saved.", { kwh: String(energy).replace(".", ",") }));
    } finally { setSaving(false); }
  }

  if (sheet) return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`mc-kwh-${fid}`} className={label}>{t("Energy (kWh)")}</label>
          <input id={`mc-kwh-${fid}`} required autoFocus={!session} inputMode="decimal" value={kwhValue} onChange={(e) => setKwhValue(e.target.value)} placeholder="32,5"
            className={`${input} text-lg font-semibold tabular-nums`} />
        </div>
        <div>
          <label htmlFor={`mc-paid-${fid}`} className={label}>{t("Paid (€)")}</label>
          <input id={`mc-paid-${fid}`} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={t("Optional")}
            className={`${input} text-lg font-semibold tabular-nums`} />
          {paidValue !== null && energy > 0 && <p className="text-sm mt-1 text-slate-500 dark:text-slate-400">{eur(paidValue / energy)}/kWh</p>}
        </div>
        <div className="col-span-2">
          <label htmlFor={`mc-when-${fid}`} className={label}>{t("Start")}</label>
          <input id={`mc-when-${fid}`} type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
        </div>
        <div className="col-span-2">
          <label htmlFor={`mc-end-${fid}`} className={label}>{t("End (optional)")}</label>
          <input id={`mc-end-${fid}`} type="datetime-local" value={until} min={when} onChange={(e) => setUntil(e.target.value)}
            onFocus={() => { if (!until && when) setUntil(when); }}
            className={`${input} ${endBeforeStart ? "ring-2 ring-red-500" : ""}`} />
          <p className="text-sm mt-1 text-slate-500 dark:text-slate-400">{durationHint}</p>
        </div>
      </div>

      {paidValue === null && <p className="rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 p-3 text-base text-slate-700 dark:text-slate-300">{costHint}</p>}

      {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
      <button type="submit" disabled={saving || !kwhValue.trim()}
        className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
        {saving ? t("Saving…") : session ? t("Save changes") : t("Save charging")}
      </button>
    </form>
  );

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`mc-kwh-${fid}`} className={label}>{t("Energy (kWh)")}</label>
          <input id={`mc-kwh-${fid}`} required autoFocus={!session} inputMode="decimal" value={kwhValue} onChange={(e) => setKwhValue(e.target.value)} placeholder="32,5" className={input} />
        </div>
        <div>
          <label htmlFor={`mc-when-${fid}`} className={label}>{t("Start")}</label>
          <input id={`mc-when-${fid}`} type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor={`mc-end-${fid}`} className={label}>{t("End (optional)")}</label>
          <input id={`mc-end-${fid}`} type="datetime-local" value={until} min={when} onChange={(e) => setUntil(e.target.value)}
            onFocus={() => { if (!until && when) setUntil(when); }}
            className={`${input} ${endBeforeStart ? "ring-2 ring-red-500" : ""}`} />
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{durationHint}</p>
        </div>
      </div>
      <div>
        <label htmlFor={`mc-paid-${fid}`} className={label}>{t("Amount paid (€, optional)")}</label>
        <input id={`mc-paid-${fid}`} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="7,40" className={`${input} tabular-nums`} />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{costHint}</p>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || !kwhValue.trim()}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">
          {saving ? t("Saving…") : session ? t("Save changes") : t("Save charging")}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>
        )}
      </div>
    </form>
  );
}
