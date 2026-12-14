"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { DEFAULT_OFF_PEAK, hmToMinutes, localDay, minutesToHm, tariffOn, type Tariff } from "@/lib/vehicles/tariffs";

import { confirmDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
const price4 = (n: number) => `${new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(n)} €`;
const dayLabel = (d: string) => (d <= "2000-01-01" ? null : new Date(`${d}T12:00:00`).toLocaleDateString(intlLocale(), { day: "2-digit", month: "short", year: "numeric" }));
const num = (v: string) => Number(v.replace(",", "."));

/**
 * Electricity tariffs of a vehicle, each from a date on: one price, or dual ("bi-horário")
 * with off-peak hours. Older sessions keep the price they had. `variant="sheet"` = mobile look.
 */
export default function TariffsEditor({ vehicleId, variant = "card", onChanged }: {
  vehicleId: string; variant?: "card" | "sheet"; onChanged?: (tariffs: Tariff[]) => void;
}) {
  const { t } = useI18n();
  const sheet = variant === "sheet";
  const [tariffs, setTariffs] = useState<Tariff[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState(localDay(new Date()));
  const [dual, setDual] = useState(false);
  const [price, setPrice] = useState("");
  const [offPrice, setOffPrice] = useState("");
  const [offStart, setOffStart] = useState(minutesToHm(DEFAULT_OFF_PEAK.start));
  const [offEnd, setOffEnd] = useState(minutesToHm(DEFAULT_OFF_PEAK.end));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const base = `/api/vehicles/${encodeURIComponent(vehicleId)}/tariffs`;
  const load = useCallback(async () => {
    const res = await fetch(base);
    if (res.ok) setTariffs(await res.json());
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const current = tariffs ? tariffOn(localDay(new Date()), tariffs) : null;

  function startAdding() {
    // Start from the current tariff, so a price change is a quick edit
    setFrom(localDay(new Date()));
    setDual(current?.dual ?? false);
    setPrice(current ? String(current.price).replace(".", ",") : "");
    setOffPrice(current?.offPeakPrice != null ? String(current.offPeakPrice).replace(".", ",") : "");
    setOffStart(minutesToHm(current?.offPeakStart ?? DEFAULT_OFF_PEAK.start));
    setOffEnd(minutesToHm(current?.offPeakEnd ?? DEFAULT_OFF_PEAK.end));
    setError(null); setAdding(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const s = hmToMinutes(offStart), en = hmToMinutes(offEnd);
    if (dual && (s === null || en === null)) { setError(t("Invalid off-peak hours")); return; }
    setSaving(true);
    try {
      const res = await fetch(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ validFrom: from, price: num(price), dual, ...(dual ? { offPeakPrice: num(offPrice), offPeakStart: s, offPeakEnd: en } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t((data as { error?: string }).error ?? "Unknown error")); return; }
      setTariffs(data as Tariff[]); setAdding(false); onChanged?.(data as Tariff[]);
    } finally { setSaving(false); }
  }

  async function remove(tf: Tariff) {
    if (!tf.id || !(await confirmDialog(t("Delete this tariff? Sessions in its period will use the previous one.")))) return;
    const res = await fetch(`${base}?tariffId=${encodeURIComponent(tf.id)}`, { method: "DELETE" });
    if (res.ok) { const list = await res.json(); setTariffs(list); onChanged?.(list); }
  }

  const describe = (tf: Tariff) => tf.dual && tf.offPeakPrice !== null
    ? <>{t("Off-peak")} <b>{price4(tf.offPeakPrice)}</b> ({minutesToHm(tf.offPeakStart ?? 0)}–{minutesToHm(tf.offPeakEnd ?? 0)}) · {t("Peak")} <b>{price4(tf.price)}</b></>
    : <><b>{price4(tf.price)}</b> / kWh</>;

  const input = sheet
    ? "w-full px-4 py-3 rounded-xl bg-slate-800 text-slate-100 text-base tabular-nums placeholder-slate-600 outline-none focus:ring-2 focus:ring-emerald-500"
    : "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
  const label = sheet ? "text-sm font-semibold text-slate-500 dark:text-slate-400 mb-1.5 block" : "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";
  const muted = sheet ? "text-sm text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400";
  const text = sheet ? "text-base text-slate-200" : "text-sm text-slate-700 dark:text-slate-200";

  return (
    <div className={sheet ? "space-y-3" : "space-y-3"}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={sheet ? "text-base font-semibold text-slate-100" : "text-sm font-semibold text-slate-700 dark:text-slate-200"}>{t("Electricity tariffs")}</p>
          <p className={muted}>{t("When the price changes, add a new tariff — older charges keep the price they had.")}</p>
        </div>
        {!adding && (
          <button type="button" onClick={startAdding}
            className={sheet ? "shrink-0 h-11 px-4 rounded-xl bg-emerald-700 text-white font-semibold active:bg-emerald-800" : "shrink-0 px-3 py-1.5 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"}>
            + {t("New tariff")}
          </button>
        )}
      </div>

      {adding && (
        <form onSubmit={save} className={sheet ? "space-y-4 rounded-2xl bg-slate-800/60 p-4" : "space-y-3 rounded-lg border border-slate-200 dark:border-slate-700 p-4"}>
          <div>
            <label htmlFor={`tf-from-${variant}`} className={label}>{t("Valid from")}</label>
            <input id={`tf-from-${variant}`} type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
          </div>
          <div>
            <span className={label}>{t("Do you have a dual (off-peak) tariff?")}</span>
            <div className={`grid grid-cols-2 gap-2 ${sheet ? "" : "max-w-xs"}`}>
              {[false, true].map((v) => (
                <button key={String(v)} type="button" onClick={() => setDual(v)} aria-pressed={dual === v}
                  className={`${sheet ? "h-12 rounded-xl text-base" : "py-2 rounded-lg text-sm"} font-semibold transition-colors ${dual === v
                    ? "bg-emerald-700 text-white"
                    : sheet ? "bg-slate-700 text-slate-300 active:bg-slate-600" : "border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                  {v ? t("Yes, dual") : t("No, single price")}
                </button>
              ))}
            </div>
          </div>
          {dual ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`tf-off-${variant}`} className={label}>{t("Off-peak €/kWh")}</label>
                  <input id={`tf-off-${variant}`} required inputMode="decimal" value={offPrice} onChange={(e) => setOffPrice(e.target.value)} placeholder="0,10" className={input} />
                </div>
                <div>
                  <label htmlFor={`tf-peak-${variant}`} className={label}>{t("Peak €/kWh")}</label>
                  <input id={`tf-peak-${variant}`} required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,20" className={input} />
                </div>
              </div>
              <div>
                <span className={label}>{t("Off-peak hours")}</span>
                <div className="flex items-center gap-2">
                  <input type="time" aria-label={t("Off-peak starts")} required value={offStart} onChange={(e) => setOffStart(e.target.value)} className={input} />
                  <span className={muted}>→</span>
                  <input type="time" aria-label={t("Off-peak ends")} required value={offEnd} onChange={(e) => setOffEnd(e.target.value)} className={input} />
                </div>
                <p className={`${muted} mt-1`}>{t("Charges are split between off-peak and peak by the time they took.")}</p>
              </div>
            </>
          ) : (
            <div className={sheet ? "" : "max-w-xs"}>
              <label htmlFor={`tf-price-${variant}`} className={label}>{t("Price per kWh (€)")}</label>
              <input id={`tf-price-${variant}`} required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,16" className={input} />
            </div>
          )}
          {error && <p className={sheet ? "text-base text-red-400" : "text-sm text-red-700 dark:text-red-400"}>{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving || !price.trim() || (dual && !offPrice.trim())}
              className={sheet ? "flex-1 py-3.5 rounded-xl bg-emerald-700 text-white font-semibold active:bg-emerald-800 disabled:opacity-50" : "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"}>
              {saving ? t("Saving…") : t("Save tariff")}
            </button>
            <button type="button" onClick={() => setAdding(false)}
              className={sheet ? "px-5 rounded-xl bg-slate-700 text-slate-200 font-semibold active:bg-slate-600" : "px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}>
              {t("Cancel")}
            </button>
          </div>
        </form>
      )}

      {tariffs === null ? (
        <p className={muted}>{t("Loading…")}</p>
      ) : tariffs.length === 0 ? (
        !adding && <p className={sheet ? "text-base text-amber-400" : "text-sm text-amber-600 dark:text-amber-400"}>{t("No tariff yet — charges have no cost until you add one.")}</p>
      ) : (
        <ul className={sheet ? "space-y-2" : "divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"}>
          {tariffs.map((tf) => (
            <li key={tf.id ?? tf.validFrom} className={sheet ? "flex items-center gap-3 rounded-2xl bg-slate-800/60 pl-4 pr-1 py-2" : "flex items-center gap-3 px-3 py-2"}>
              <div className="flex-1 min-w-0">
                <p className={muted}>
                  {dayLabel(tf.validFrom) ? t("From {date}", { date: dayLabel(tf.validFrom)! }) : t("Since the start")}
                  {tf === current && <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold">{t("current")}</span>}
                </p>
                <p className={text}>{describe(tf)}</p>
              </div>
              <button type="button" onClick={() => void remove(tf)} aria-label={t("Delete")}
                className={sheet ? "w-11 h-11 rounded-xl text-slate-500 dark:text-slate-400 active:bg-red-950/50 active:text-red-400" : "w-8 h-8 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"}><Icon name="close" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
