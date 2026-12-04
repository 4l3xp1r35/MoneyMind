"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import {
  btnCls, cardCls, dateInputToIso, dateOnly, eur, ghostCls, inputCls, labelCls, liters, num, toDateInput,
  type Category, type FuelEntry, type Vehicle, type Wallet,
} from "./shared";

const FUEL_CATEGORY_RE = /combust|fuel|gas[oó]l|gasolin|diesel|gpl|lpg|ve[ií]cul|vehic|carro|auto|transport/i;
const NEW_CATEGORY = "__new__";
const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

/**
 * Resizes the photo to ≤1600px and re-encodes it as JPEG in the browser. This keeps uploads small,
 * normalises formats, and drops EXIF metadata (GPS location, device) before anything leaves the phone.
 */
export async function photoToJpegBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("encode");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

interface Props {
  vehicle: Vehicle;
  entries: FuelEntry[];
  categories: Category[];
  wallets: Wallet[];
  lastKm: number | null;
  onChanged: () => Promise<void> | void;
  onCategoryCreated: (c: Category) => void;
}

export default function FuelPanel({ vehicle, entries, categories, wallets, lastKm, onChanged, onCategoryCreated }: Props) {
  const { t } = useI18n();
  const photoRef = useRef<HTMLInputElement>(null);
  const [scanEnabled, setScanEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [date, setDate] = useState(toDateInput(new Date()));
  const [lit, setLit] = useState("");
  const [total, setTotal] = useState("");
  const [odo, setOdo] = useState("");
  const [station, setStation] = useState("");
  const [fromReceipt, setFromReceipt] = useState(false);
  const [addExpense, setAddExpense] = useState(true);
  const [categoryId, setCategoryId] = useState("");
  const [walletId, setWalletId] = useState("");

  useEffect(() => {
    fetch("/api/vehicles/receipt").then((r) => (r.ok ? r.json() : { enabled: false })).then((d) => setScanEnabled(!!d.enabled)).catch(() => {});
  }, []);

  const parse = (s: string) => Number(s.replace(",", "."));
  const perLiter = parse(lit) > 0 && parse(total) > 0 ? parse(total) / parse(lit) : null;

  function reset() {
    setDate(toDateInput(new Date())); setLit(""); setTotal(""); setOdo(""); setStation(""); setFromReceipt(false);
    const guess = categories.find((c) => FUEL_CATEGORY_RE.test(c.name));
    setCategoryId(guess?.id ?? NEW_CATEGORY);
    setWalletId(wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");
  }

  function openForm() { reset(); setMsg(null); setOpen(true); }

  async function scan(file: File | undefined) {
    if (photoRef.current) photoRef.current.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES) { setMsg({ ok: false, text: t("Choose a photo (JPEG, PNG, HEIC…) up to 25 MB.") }); return; }
    if (!open) { reset(); setOpen(true); }
    setScanning(true); setMsg(null);
    try {
      let image: string;
      try { image = await photoToJpegBase64(file); }
      catch { setMsg({ ok: false, text: t("This photo format can't be read by your browser. Try a JPEG or a screenshot.") }); return; }
      const res = await fetch("/api/vehicles/receipt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      if (data.date) setDate(data.date);
      if (data.liters) setLit(String(data.liters));
      if (data.totalCost) setTotal(String(data.totalCost));
      if (data.station) setStation(data.station);
      setFromReceipt(true);
      const missing = [!data.liters && t("liters"), !data.totalCost && t("total"), !data.date && t("date")].filter(Boolean);
      setMsg({ ok: missing.length === 0, text: missing.length ? t("Read from the receipt — please fill in: {list}.", { list: missing.join(", ") }) : t("Read from the receipt — check the values before saving.") });
    } finally { setScanning(false); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg(null);
    try {
      let expense: { categoryId: string; walletId?: string } | undefined;
      if (addExpense) {
        let cat = categoryId;
        if (cat === NEW_CATEGORY) {
          const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: t("Fuel"), direction: "EXPENSE" }) });
          const c = await res.json().catch(() => null);
          if (res.ok && c?.id) { cat = c.id; onCategoryCreated(c); }
          else {
            const all: Category[] = await fetch("/api/category").then((r) => r.json()).catch(() => []);
            const found = all.find((x) => x.direction === "EXPENSE" && x.name.toLowerCase() === t("Fuel").toLowerCase());
            if (!found) { setMsg({ ok: false, text: t("Failed to create category — name may already exist.") }); return; }
            cat = found.id;
          }
        }
        expense = { categoryId: cat, walletId: walletId || undefined };
      }
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: dateInputToIso(date), liters: lit, totalCost: total,
          odometerKm: odo.trim() ? Number(odo.replace(/\D/g, "")) : undefined,
          station: station || undefined, source: fromReceipt ? "receipt" : "manual", expense,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setOpen(false);
      setMsg({ ok: true, text: t(addExpense ? "Refuel saved and added to your expenses." : "Refuel saved.") });
      await onChanged();
    } finally { setSaving(false); }
  }

  async function remove(entry: FuelEntry) {
    const q = entry.transactionId ? t("Delete this refuel and its expense transaction?") : t("Delete this refuel?");
    if (!confirm(q)) return;
    await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel?entryId=${encodeURIComponent(entry.id)}`, { method: "DELETE" });
    await onChanged();
  }

  const odoLow = lastKm !== null && odo.trim() !== "" && Number(odo.replace(/\D/g, "")) < lastKm;

  return (
    <div className="space-y-3">
      <div className={`${cardCls} p-5 flex items-center justify-between gap-3 flex-wrap`}>
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">⛽ {t("Refuels")}</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {scanEnabled ? t("Type it in or take a photo of the receipt — values are filled in for you to check.") : t("Add each refuel with liters and total paid.")}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {scanEnabled && (
            <>
              <button onClick={() => photoRef.current?.click()} disabled={scanning} className={btnCls}>
                {scanning ? t("Reading receipt…") : `📷 ${t("Scan receipt")}`}
              </button>
              <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void scan(e.target.files?.[0])} />
            </>
          )}
          <button onClick={openForm} className={scanEnabled ? ghostCls : btnCls}>+ {t("Add refuel")}</button>
        </div>
      </div>

      {msg && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${msg.ok
          ? "border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400"
          : "border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400"}`}>{msg.text}</div>
      )}

      {open && (
        <form onSubmit={save} className={`${cardCls} p-5 space-y-4 border-emerald-300 dark:border-emerald-800`}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="fuel-date" className={labelCls}>{t("Date")}</label>
              <input id="fuel-date" type="date" required value={date} max={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-full`} />
            </div>
            <div>
              <label htmlFor="fuel-l" className={labelCls}>{t("Liters")}</label>
              <input id="fuel-l" inputMode="decimal" required value={lit} onChange={(e) => setLit(e.target.value)} placeholder="42,5" className={`${inputCls} w-full`} />
            </div>
            <div>
              <label htmlFor="fuel-total" className={labelCls}>{t("Total paid (€)")}</label>
              <input id="fuel-total" inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} placeholder="71,80" className={`${inputCls} w-full`} />
              {perLiter !== null && <p className={`text-xs mt-1 ${perLiter < 0.5 || perLiter > 4 ? "text-amber-600" : "text-slate-400"}`}>{eur(perLiter)}/L</p>}
            </div>
            <div>
              <label htmlFor="fuel-odo" className={labelCls}>{t("Odometer (km)")} <span className="font-normal text-slate-400">{t("(optional)")}</span></label>
              <input id="fuel-odo" inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value)} placeholder={lastKm !== null ? String(lastKm) : "125000"} className={`${inputCls} w-full`} />
              {odoLow && <p className="text-xs mt-1 text-amber-600">{t("Lower than the last reading ({km}).", { km: num(lastKm!, 0) })}</p>}
            </div>
            <div className="col-span-2">
              <label htmlFor="fuel-station" className={labelCls}>{t("Station")} <span className="font-normal text-slate-400">{t("(optional)")}</span></label>
              <input id="fuel-station" value={station} maxLength={80} onChange={(e) => setStation(e.target.value)} placeholder="Galp, BP, Repsol…" className={`${inputCls} w-full`} />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={addExpense} onChange={(e) => setAddExpense(e.target.checked)} className="rounded text-emerald-500 focus:ring-emerald-500" />
              {t("Also add as an expense in Transactions")}
            </label>
            {addExpense && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fuel-cat" className={labelCls}>{t("Category")}</label>
                  <select id="fuel-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={`${inputCls} w-full`}>
                    <option value={NEW_CATEGORY}>+ {t("New category:")} {t("Fuel")}</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="fuel-wallet" className={labelCls}>{t("Account")}</label>
                  <select id="fuel-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} className={`${inputCls} w-full`}>
                    {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || scanning} className={btnCls}>{saving ? t("Saving…") : t("Save refuel")}</button>
            <button type="button" onClick={() => setOpen(false)} className={ghostCls}>{t("Cancel")}</button>
          </div>
        </form>
      )}

      <div className={`${cardCls} overflow-hidden`}>
        {entries.length === 0 ? (
          <p className="px-4 py-10 text-sm text-slate-400 text-center">{t("No refuels yet.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold">{t("Date")}</th>
                  <th className="px-4 py-2 text-left font-semibold">{t("Station")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Liters")}</th>
                  <th className="px-4 py-2 text-right font-semibold">€/L</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("Total")}</th>
                  <th className="px-4 py-2 text-right font-semibold">km</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {entries.map((f) => (
                  <tr key={f.id} className="group border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                    <td className="px-4 py-2.5 whitespace-nowrap">{dateOnly(f.date)}{f.source === "receipt" && <span title={t("Read from a receipt")} className="ml-1">📷</span>}</td>
                    <td className="px-4 py-2.5 text-slate-500">{f.station ?? "—"}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{liters(f.liters)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{eur(f.totalCost / f.liters)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                      {eur(f.totalCost)}{f.transactionId && <span title={t("Already in your transactions")} className="ml-1 text-emerald-600">✓</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{f.odometerKm !== null ? num(f.odometerKm, 0) : "—"}</td>
                    <td className="px-2 py-2.5 text-right">
                      <button onClick={() => remove(f)} title={t("Delete")} aria-label={t("Delete")} className="p-1 text-slate-400 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
