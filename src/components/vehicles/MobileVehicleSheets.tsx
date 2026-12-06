"use client";

import { useRef, useState } from "react";
import { BarChart, Bar, Cell, XAxis, ResponsiveContainer } from "recharts";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import Sheet, { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import { formatMonth } from "@/components/mobile/MonthSwitcher";
import { readXlsxGrid, XlsxError } from "@/lib/xlsx/readXlsx";
import { ChargingImportError, parseChargingExport, type ChargingExport } from "@/lib/vehicles/chargingImport";
import VehicleIcon, { ENERGY_TONE } from "@/components/vehicles/VehicleIcon";
import { ENERGY_META, eur, kwh, num, type Vehicle } from "@/components/vehicles/shared";

export interface MonthDetail { key: string; charging: number; fuel: number; km: number; kwh: number; liters: number }

/**
 * Detail of the cost chart: last 12 months as a big chart, and a row per month
 * (charging / fuel / km / €/km). Tapping a bar or a row opens that month.
 */
export function ChartDetailSheet({ vehicle, months, current, onPick, onClose }: {
  vehicle: Vehicle; months: MonthDetail[]; current: string; onPick: (month: string) => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const meta = ENERGY_META[vehicle.energy];
  const total = (m: MonthDetail) => m.charging + m.fuel;
  const withData = months.filter((m) => total(m) > 0 || m.km > 0);
  const sum = months.reduce((n, m) => n + total(m), 0);
  const kmSum = months.reduce((n, m) => n + m.km, 0);
  const avg = withData.length ? sum / withData.length : 0;
  const best = withData.reduce<MonthDetail | null>((b, m) => (!b || total(m) > total(b) ? m : b), null);

  return (
    <Sheet onClose={onClose} title={t("Costs in the last 12 months")}>
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: t("Total"), value: eur(sum) },
            { label: t("Monthly average"), value: eur(avg) },
            { label: t("Cost per km"), value: kmSum && sum ? eur(sum / kmSum) : "—" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-slate-800/60 px-3 py-3">
              <p className="text-xs text-slate-500">{s.label}</p>
              <p className="text-base font-bold tabular-nums text-slate-100">{s.value}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-slate-800/40 px-2 pt-3 pb-1 select-none [-webkit-tap-highlight-color:transparent]">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={months.map((m) => ({ ...m, label: formatMonth(m.key, "short") }))} margin={{ top: 4, right: 4, bottom: 0, left: 4 }} accessibilityLayer={false}
              onClick={(e) => { const i = Number(e?.activeTooltipIndex); if (months[i]) onPick(months[i].key); }}>
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} interval={0} />
              {meta.charging && (
                <Bar dataKey="charging" stackId="c" fill="#0ea5e9" radius={meta.fuel ? [0, 0, 0, 0] : [4, 4, 0, 0]}>
                  {months.map((m) => <Cell key={m.key} fillOpacity={m.key === current ? 1 : 0.45} />)}
                </Bar>
              )}
              {meta.fuel && (
                <Bar dataKey="fuel" stackId="c" fill="#f59e0b" radius={[4, 4, 0, 0]}>
                  {months.map((m) => <Cell key={m.key} fillOpacity={m.key === current ? 1 : 0.45} />)}
                </Bar>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
        {best && <p className="text-sm text-slate-500 text-center -mt-2">{t("Most expensive month: {month} ({amount})", { month: formatMonth(best.key), amount: eur(total(best)) })}</p>}

        <ul className="divide-y divide-slate-800 rounded-2xl bg-slate-800/40 overflow-hidden">
          {[...months].reverse().map((m) => (
            <li key={m.key}>
              <button onClick={() => onPick(m.key)} className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-slate-700/60 ${m.key === current ? "bg-slate-700/40" : ""}`}>
                <div className="flex-1 min-w-0">
                  <p className="text-base font-semibold text-slate-100 capitalize">{formatMonth(m.key)}</p>
                  <p className="text-sm text-slate-500">
                    {[
                      meta.charging && m.charging ? `⚡ ${eur(m.charging)}` : null,
                      meta.fuel && m.fuel ? `⛽ ${eur(m.fuel)}` : null,
                      m.km ? `${num(m.km, 0)} km` : null,
                      m.km && total(m) ? `${eur(total(m) / m.km)}/km` : null,
                    ].filter(Boolean).join(" · ") || t("No records")}
                  </p>
                </div>
                <p className={`text-base font-bold tabular-nums ${total(m) ? "text-slate-100" : "text-slate-600"}`}>{eur(total(m))}</p>
                <span className="text-xl text-slate-600">›</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

/**
 * Everything about one vehicle that isn't a day-to-day record: name and type,
 * price per kWh, importing the charger's export, deleting the vehicle.
 */
export function VehicleSettingsSheet({ vehicle, onOpen, onEdit, onDelete, onChanged, onClose }: {
  vehicle: Vehicle; onEdit: () => void; onDelete: () => void; onChanged: (msg?: string) => void; onClose: () => void;
  /** From the garage list: "Open vehicle" on top */
  onOpen?: () => void;
}) {
  const { t } = useI18n();
  const meta = ENERGY_META[vehicle.energy];
  const fileRef = useRef<HTMLInputElement>(null);
  const [price, setPrice] = useState(String(vehicle.kwhPrice).replace(".", ","));
  const [savingPrice, setSavingPrice] = useState(false);
  const [preview, setPreview] = useState<(ChargingExport & { fileName: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const priceChanged = Number(price.replace(",", ".")) !== vehicle.kwhPrice;

  async function savePrice() {
    setSavingPrice(true); setMsg(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kwhPrice: price.replace(",", ".") }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setMsg({ ok: true, text: t("Saved") });
      onChanged();
    } finally { setSavingPrice(false); }
  }

  async function pick(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setMsg(null); setPreview(null);
    if (!/\.xlsx$/i.test(file.name)) { setMsg({ ok: false, text: t("Choose an .xlsx file exported from your charger.") }); return; }
    setBusy(true);
    try {
      const parsed = parseChargingExport(await readXlsxGrid(file));
      if (parsed.sessions.length === 0) { setMsg({ ok: false, text: t("No charging sessions with energy were found in this file.") }); return; }
      setPreview({ ...parsed, fileName: file.name.slice(0, 120) });
    } catch (e) {
      setMsg({
        ok: false,
        text: e instanceof ChargingImportError
          ? t("This file doesn't look like a charger export (no Start time / Charge energy columns).")
          : e instanceof XlsxError ? t("Could not read the file: it isn't a valid or supported .xlsx.") : t("Unknown error"),
      });
    } finally { setBusy(false); }
  }

  async function confirmImport() {
    if (!preview) return;
    setBusy(true); setMsg(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/charging`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessions: preview.sessions, deviceId: preview.deviceId, source: preview.source }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setPreview(null);
      onChanged(t("{n} sessions imported · {d} already existed", { n: data.inserted, d: data.duplicates }));
    } finally { setBusy(false); }
  }

  const row = "w-full flex items-center gap-3 px-4 py-4 rounded-2xl bg-slate-800/60 text-left active:bg-slate-700/60";
  const energyTotal = preview ? preview.sessions.reduce((n, s) => n + s.energyKwh, 0) : 0;
  const date = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" });

  return (
    <Sheet onClose={onClose} title={onOpen ? vehicle.name : t("Vehicle settings")}>
      <div className="space-y-4">
        {onOpen && (
          <button onClick={onOpen} className="w-full py-4 rounded-2xl bg-emerald-500 text-white font-bold text-lg active:bg-emerald-600">
            {t("Open vehicle")} →
          </button>
        )}
        {/* Name & type */}
        <button onClick={onEdit} className={row}>
          <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${ENERGY_TONE[vehicle.energy]}`}><VehicleIcon energy={vehicle.energy} size={24} /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-base font-semibold text-slate-100 truncate">{vehicle.name}</span>
            <span className="block text-sm text-slate-400">{t(meta.label)}</span>
          </span>
          <span className="text-sm font-semibold text-emerald-400">{t("Rename / type")} ›</span>
        </button>

        {meta.charging && (
          <>
            {/* Price per kWh */}
            <div className="px-4 py-4 rounded-2xl bg-slate-800/60 space-y-2">
              <label htmlFor="ms-kwh" className={sheetLabelCls}>{t("Price per kWh (€)")}</label>
              <div className="flex gap-2">
                <input id="ms-kwh" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={`${sheetInputCls} tabular-nums`} />
                <button onClick={() => void savePrice()} disabled={savingPrice || !priceChanged}
                  className="shrink-0 px-5 rounded-xl bg-emerald-500 text-white font-bold active:bg-emerald-600 disabled:opacity-40">
                  {savingPrice ? "…" : t("Save")}
                </button>
              </div>
              <p className="text-sm text-slate-500">{t("Charging costs are calculated with this price.")}</p>
            </div>

            {/* Charger export */}
            <div className="px-4 py-4 rounded-2xl bg-slate-800/60 space-y-3">
              <div>
                <p className="text-base font-semibold text-slate-100">{t("Import charger file")}</p>
                <p className="text-sm text-slate-500">{t("The .xlsx export of your home charger — sessions already imported are skipped.")}</p>
              </div>
              {preview ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-900 px-4 py-3 text-sm text-slate-300 space-y-0.5">
                    <p className="font-semibold text-slate-100 truncate">{preview.fileName}</p>
                    <p>{t("{n} sessions", { n: preview.sessions.length })} · {kwh(energyTotal)} · {eur(energyTotal * vehicle.kwhPrice)}</p>
                    <p className="text-slate-500">{date(preview.sessions[0].startAt)} – {date(preview.sessions[preview.sessions.length - 1].startAt)}</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => void confirmImport()} disabled={busy} className="flex-1 py-3.5 rounded-xl bg-emerald-500 text-white font-bold active:bg-emerald-600 disabled:opacity-50">
                      {busy ? t("Importing…") : t("Import {n} sessions", { n: preview.sessions.length })}
                    </button>
                    <button onClick={() => setPreview(null)} className="px-4 rounded-xl bg-slate-700 text-slate-200 font-semibold active:bg-slate-600">{t("Cancel")}</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => fileRef.current?.click()} disabled={busy} className="w-full py-3.5 rounded-xl bg-slate-700 text-slate-100 font-semibold active:bg-slate-600 disabled:opacity-50">
                  {busy ? t("Reading file…") : `📥 ${t("Choose file (.xlsx)")}`}
                </button>
              )}
              <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            </div>
          </>
        )}

        {msg && <p className={`text-base text-center ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>}

        <button onClick={onDelete} className="w-full py-3 rounded-2xl text-red-400 text-base font-semibold active:bg-red-950/40">{t("Delete vehicle")}</button>
      </div>
    </Sheet>
  );
}
