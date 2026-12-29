"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import VehicleIcon, { ENERGY_TONE } from "@/components/vehicles/VehicleIcon";
import { btnCls, ENERGY_META, ghostCls, inputCls, labelCls, toDateInput, type Energy, type VehicleInput } from "@/components/vehicles/shared";

const ENERGIES = Object.keys(ENERGY_META) as Energy[];

/**
 * Name + type of a vehicle, for creating or editing one. Editing also has the last tyre change.
 * `variant="sheet"` = the dark, touch-sized look of the mobile bottom sheets.
 * `onSubmit` returns an error message, or null when saved.
 */
export default function VehicleForm({ initial, submitLabel, onSubmit, onCancel, onDelete, variant = "card" }: {
  initial?: { name: string; energy: Energy; tiresKm: number | null; tiresDate: string | null };
  submitLabel: string;
  onSubmit: (data: VehicleInput) => Promise<string | null>;
  onCancel?: () => void;
  onDelete?: () => void;
  variant?: "card" | "sheet";
}) {
  const { t } = useI18n();
  const sheet = variant === "sheet";
  const [name, setName] = useState(initial?.name ?? "");
  const [energy, setEnergy] = useState<Energy>(initial?.energy ?? "ELECTRIC");
  const [tiresKm, setTiresKm] = useState(initial?.tiresKm != null ? String(initial.tiresKm) : "");
  const [tiresDate, setTiresDate] = useState(initial?.tiresDate ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const km = tiresKm.replace(/\D/g, "");
    const tires = initial ? { tiresKm: km ? Number(km) : null, tiresDate: km && tiresDate ? tiresDate : null } : {};
    setSaving(true); setError(null);
    try { const err = await onSubmit({ name: name.trim(), energy, ...tires }); if (err) setError(t(err)); }
    finally { setSaving(false); }
  }

  const label = sheet ? "text-sm font-semibold text-slate-500 dark:text-slate-400 mb-1.5 block" : labelCls;

  const field = sheet ? "w-full px-4 py-3 rounded-xl bg-slate-800 text-slate-100 text-lg placeholder-slate-600 outline-none focus:ring-2 focus:ring-emerald-500" : `${inputCls} w-full`;

  return (
    <form onSubmit={submit} className={sheet ? "space-y-5" : "space-y-4"}>
      <div>
        <label htmlFor={`veh-name-${initial?.name ?? "new"}`} className={label}>{t("Name")}</label>
        <input id={`veh-name-${initial?.name ?? "new"}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus={!initial}
          placeholder={t("e.g. Tesla Model 3")}
          className={field} />
      </div>
      <div>
        <span className={label}>{t("Type")}</span>
        <div className={`grid gap-2 ${sheet ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-5"}`}>
          {ENERGIES.map((en) => {
            const on = energy === en;
            return (
              <button key={en} type="button" onClick={() => setEnergy(en)} aria-pressed={on}
                className={`flex items-center gap-2 rounded-xl border text-left transition-colors ${sheet ? "px-3 py-3 text-base" : "px-3 py-2 text-sm"} ${on
                  ? "border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-slate-800 dark:text-slate-100"
                  : sheet ? "border-slate-700 bg-slate-800 text-slate-300 active:bg-slate-700" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                <span className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${ENERGY_TONE[en]}`}><VehicleIcon energy={en} size={18} /></span>
                <span className="font-medium leading-tight">{t(ENERGY_META[en].label)}</span>
              </button>
            );
          })}
        </div>
      </div>
      {initial && (
        <div className={`grid grid-cols-2 gap-2 ${sheet ? "" : "max-w-md"}`}>
          <div className="min-w-0">
            <label htmlFor="veh-tires-km" className={label}>{t("Tyres changed at (km)")}</label>
            <input id="veh-tires-km" inputMode="numeric" value={tiresKm} onChange={(e) => setTiresKm(e.target.value)} maxLength={10} placeholder="45000" className={field} />
          </div>
          <div className="min-w-0">
            <label htmlFor="veh-tires-date" className={label}>{t("Date")} <span className="font-normal">{t("(optional)")}</span></label>
            <input id="veh-tires-date" type="date" value={tiresDate} disabled={!tiresKm.trim()} min="2000-01-01" max={toDateInput(new Date())} onChange={(e) => setTiresDate(e.target.value)} className={`${field} disabled:opacity-50`} />
          </div>
        </div>
      )}
      {error && <p className={sheet ? "text-base text-center text-red-400" : "text-sm text-red-700 dark:text-red-400"}>{error}</p>}
      {sheet ? (
        <div className="space-y-2">
          <button type="submit" disabled={saving || !name.trim()} className="w-full py-4 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
            {saving ? t("Saving…") : submitLabel}
          </button>
          {onDelete && <button type="button" onClick={onDelete} className="w-full py-3 rounded-2xl text-red-400 text-base font-semibold active:bg-red-950/40">{t("Delete vehicle")}</button>}
        </div>
      ) : (
        <div className="flex items-center gap-2 flex-wrap">
          <button type="submit" disabled={saving || !name.trim()} className={btnCls}>{saving ? t("Saving…") : submitLabel}</button>
          {onCancel && <button type="button" onClick={onCancel} className={ghostCls}>{t("Cancel")}</button>}
          {onDelete && (
            <button type="button" onClick={onDelete} className="ml-auto px-3 py-2 text-sm font-medium rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40">
              {t("Delete vehicle")}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
