"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useKeptState } from "@/hooks/useKeptState";
import { categoryFits } from "@/lib/categories";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { BarChart, Bar, Cell, XAxis, ResponsiveContainer } from "recharts";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import MobileNav, { MOBILE_NAV_PADDING, barPrimary, barSecondary } from "@/components/mobile/MobileNav";
import MonthSwitcher, { currentMonthKey, formatMonth, recentMonthKeys, shiftMonth, useMonthSwipe } from "@/components/mobile/MonthSwitcher";
import Sheet, { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import { readOdometerPhoto, readReceiptFile } from "@/lib/vehicles/receiptOcr";
import VehicleForm from "@/components/vehicles/VehicleForm";
import TireHistory, { TireMenuButton } from "@/components/vehicles/TireHistory";
import ManualChargeForm from "@/components/vehicles/ManualChargeForm";
import { ChargeSheet, ChartDetailSheet, VehicleSettingsSheet, type MonthDetail } from "@/components/vehicles/MobileVehicleSheets";
import VehicleIcon, { ENERGY_TONE } from "@/components/vehicles/VehicleIcon";
import {
  dateInputToIso, ENERGY_META, eur, hm, kmByMonth, kwh, liters, monthKey, num, odometerPoints, toDateInput, kmOnTires, dateOnly,
  type Category, type Energy, type FuelEntry, type Reading, type Session, type Vehicle, type Wallet,
} from "@/components/vehicles/shared";

import { confirmDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import LoadError from "@/components/ui/LoadError";
const ENERGY_ORDER = Object.keys(ENERGY_META) as Energy[];

interface Posted { month: string; transactionId: string; amount: number; categoryId: string; walletId: string | null; occurredAt: string }

type SheetMode = null | "fuel" | "km" | "charge" | "charge-expense" | "chart" | "tires";

const FUEL_CATEGORY_RE = /combust|fuel|gas[oó]l|gasolin|diesel|gpl|lpg|ve[ií]cul|vehic|carro|auto|transport/i;
const CHARGING_CATEGORY_RE = /carreg|charg|el[eé]tric|electric|energ|combust|fuel|ve[ií]cul|vehic|carro|auto|transport/i;
const NEW_CATEGORY = "__new__";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { weekday: "short", day: "2-digit", month: "short" });
const shortTime = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit" });
const parseNum = (s: string) => Number(s.replace(",", "."));

/** Bounds of a "YYYY-MM" month in local time. */
function monthBounds(key: string) {
  const [y, m] = key.split("-").map(Number);
  return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) };
}

/** Default date for a new record: today, or the last day of the month being viewed. */
function defaultDateFor(month: string) {
  if (month === currentMonthKey()) return toDateInput(new Date());
  return toDateInput(new Date(monthBounds(month).to.getTime() - 86400_000));
}

/** Creates the category when the "new" option was picked; falls back to an existing one with that name. */
async function ensureCategory(id: string, name: string, onCreated: (c: Category) => void): Promise<string | null> {
  if (id !== NEW_CATEGORY) return id;
  const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, direction: "EXPENSE" }) });
  const cat = await res.json().catch(() => null);
  if (res.ok && cat?.id) { onCreated(cat); return cat.id; }
  const all: Category[] = await fetch("/api/category").then((r) => r.json()).catch(() => []);
  return all.find((c) => categoryFits(c, "EXPENSE") && c.name.toLowerCase() === name.toLowerCase())?.id ?? null;
}

// ── Sheets ────────────────────────────────────────────────────────────────────

interface ExpenseFieldsProps {
  categories: Category[]; wallets: Wallet[];
  categoryId: string; setCategoryId: (v: string) => void;
  walletId: string; setWalletId: (v: string) => void;
  newLabel: string;
}

function ExpenseFields({ categories, wallets, categoryId, setCategoryId, walletId, setWalletId, newLabel }: ExpenseFieldsProps) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor="m-cat" className={sheetLabelCls}>{t("Category")}</label>
        <select id="m-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={sheetInputCls}>
          <option value={NEW_CATEGORY}>+ {newLabel}</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="m-wallet" className={sheetLabelCls}>{t("Account")}</label>
        <select id="m-wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} className={sheetInputCls}>
          {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
        </select>
      </div>
    </div>
  );
}

function FuelSheet({ vehicle, month, lastKm, categories, wallets, onCategoryCreated, onClose, onSaved }: {
  vehicle: Vehicle; month: string; lastKm: number | null; categories: Category[]; wallets: Wallet[];
  onCategoryCreated: (c: Category) => void; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const { t } = useI18n();
  const photoRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [ocrPct, setOcrPct] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [date, setDate] = useState(defaultDateFor(month));
  const [lit, setLit] = useState("");
  const [total, setTotal] = useState("");
  const [odo, setOdo] = useState("");
  const [station, setStation] = useState("");
  const [fromReceipt, setFromReceipt] = useState(false);
  const [addExpense, setAddExpense] = useState(true);
  const [categoryId, setCategoryId] = useState(() => categories.find((c) => FUEL_CATEGORY_RE.test(c.name))?.id ?? NEW_CATEGORY);
  const [walletId, setWalletId] = useState(() => wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");

  const perLiter = parseNum(lit) > 0 && parseNum(total) > 0 ? parseNum(total) / parseNum(lit) : null;
  const odoLow = lastKm !== null && odo.trim() !== "" && Number(odo.replace(/\D/g, "")) < lastKm;

  async function scan(file: File | undefined) {
    if (photoRef.current) photoRef.current.value = "";
    if (pdfRef.current) pdfRef.current.value = "";
    if (!file) return;
    setScanning(true); setMsg(null); setOcrPct(null);
    try {
      const result = await readReceiptFile(file, (p) => setOcrPct(Math.round(p * 100)));
      if (!result.ok) { setMsg({ ok: false, text: t(result.error) }); return; }
      const data = result.data;
      if (data.date) setDate(data.date);
      if (data.liters) setLit(String(data.liters));
      if (data.totalCost) setTotal(String(data.totalCost));
      if (data.station) setStation(data.station);
      setFromReceipt(true);
      const missing = [!data.liters && t("liters"), !data.totalCost && t("total"), !data.date && t("date")].filter(Boolean);
      setMsg({ ok: missing.length === 0, text: missing.length ? t("Read from the receipt — please fill in: {list}.", { list: missing.join(", ") }) : t("Read from the receipt — check the values before saving.") });
    } finally { setScanning(false); setOcrPct(null); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg(null);
    try {
      let expense: { categoryId: string; walletId?: string } | undefined;
      if (addExpense) {
        const cat = await ensureCategory(categoryId, t("Fuel"), onCategoryCreated);
        if (!cat) { setMsg({ ok: false, text: t("Failed to create category — name may already exist.") }); return; }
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
      onSaved(t(addExpense ? "Refuel saved and added to your expenses." : "Refuel saved."));
    } finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={`${t("Add refuel")} · ${vehicle.name}`}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex gap-2">
          <button type="button" onClick={() => photoRef.current?.click()} disabled={scanning}
            className="flex-[3] min-h-11 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base font-semibold active:bg-slate-300/70 dark:active:bg-slate-700 disabled:opacity-50">
            {scanning ? (ocrPct !== null ? t("Reading receipt… {p}%", { p: ocrPct }) : t("Reading receipt…")) : <><Icon name="camera" className="mr-1.5 -mt-0.5" />{t("Scan receipt")}</>}
          </button>
          <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void scan(e.target.files?.[0])} />
          <button type="button" onClick={() => pdfRef.current?.click()} disabled={scanning}
            className="flex-[2] min-h-11 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base font-semibold active:bg-slate-300/70 dark:active:bg-slate-700 disabled:opacity-50">
            📄 {t("Invoice (PDF)")}
          </button>
          <input ref={pdfRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void scan(e.target.files?.[0])} />
        </div>
        {msg && <p className={`text-base text-center ${msg.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>{msg.text}</p>}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="f-l" className={sheetLabelCls}>{t("Liters")}</label>
            <input id="f-l" inputMode="decimal" required value={lit} onChange={(e) => setLit(e.target.value)} placeholder="42,5" className={`${sheetInputCls} text-lg font-semibold ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
          </div>
          <div>
            <label htmlFor="f-total" className={sheetLabelCls}>{t("Total paid (€)")}</label>
            <input id="f-total" inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} placeholder="71,80" className={`${sheetInputCls} text-lg font-semibold ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
            {perLiter !== null && <p className={`text-sm mt-1 ${perLiter < 0.5 || perLiter > 4 ? "text-amber-600 dark:text-amber-400" : "text-slate-500 dark:text-slate-400"}`}>{eur(perLiter)}/L</p>}
          </div>
          <div>
            <label htmlFor="f-date" className={sheetLabelCls}>{t("Date")}</label>
            <input id="f-date" type="date" required value={date} max={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} className={`${sheetInputCls} ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
          </div>
          <div>
            <label htmlFor="f-odo" className={sheetLabelCls}>{t("Odometer (km)")}</label>
            <input id="f-odo" inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value)} placeholder={lastKm !== null ? String(lastKm) : t("Optional")} className={sheetInputCls} />
            {odoLow && <p className="text-sm mt-1 text-amber-600 dark:text-amber-400">{t("Lower than the last reading ({km}).", { km: num(lastKm!, 0) })}</p>}
          </div>
          <div className="col-span-2">
            <label htmlFor="f-station" className={sheetLabelCls}>{t("Station")}</label>
            <input id="f-station" value={station} maxLength={80} onChange={(e) => setStation(e.target.value)} placeholder="Galp, BP, Repsol…" className={`${sheetInputCls} ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
          </div>
        </div>

        <div className="rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 p-3 space-y-3">
          <label className="flex items-center gap-2 text-base text-slate-800 dark:text-slate-200">
            <input type="checkbox" checked={addExpense} onChange={(e) => setAddExpense(e.target.checked)} className="w-4 h-4 rounded accent-emerald-500" />
            {t("Also add as an expense in Transactions")}
          </label>
          {addExpense && (
            <ExpenseFields categories={categories} wallets={wallets} categoryId={categoryId} setCategoryId={setCategoryId}
              walletId={walletId} setWalletId={setWalletId} newLabel={`${t("New category:")} ${t("Fuel")}`} />
          )}
        </div>

        <button type="submit" disabled={saving || scanning}
          className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : fromReceipt ? `✓ ${t("Confirm and save")}` : t("Save refuel")}
        </button>
      </form>
    </Sheet>
  );
}

function KmSheet({ vehicle, month, lastKm, onClose, onSaved }: {
  vehicle: Vehicle; month: string; lastKm: number | null; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const { t } = useI18n();
  const [date, setDate] = useState(defaultDateFor(month));
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kmNum = Number(value.replace(/\D/g, ""));
  const low = lastKm !== null && value.trim() !== "" && kmNum < lastKm;
  const photoRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<number | null>(null);   // OCR progress 0..100
  const [fromPhoto, setFromPhoto] = useState<number[] | null>(null); // numbers found, to pick another

  async function scan(file: File | undefined) {
    if (photoRef.current) photoRef.current.value = "";
    if (!file) return;
    setError(null); setReading(0); setFromPhoto(null);
    try {
      const res = await readOdometerPhoto(file, lastKm, (p) => setReading(Math.round(p * 100)));
      if ("error" in res) { setError(t(res.error)); return; }
      if (res.km === null) { setError(t("No odometer value found in the photo. Try closer, straight on and without glare — or type it.")); return; }
      setValue(String(res.km));
      setFromPhoto(res.candidates.filter((n) => n !== res.km));
    } finally { setReading(null); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/odometer`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: dateInputToIso(date), km: kmNum }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      onSaved(t("Odometer reading saved."));
    } finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={`${t("Odometer")} · ${vehicle.name}`}>
      <form onSubmit={save} className="space-y-4">
        <button type="button" onClick={() => photoRef.current?.click()} disabled={reading !== null}
          className="w-full min-h-11 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base font-semibold active:bg-slate-300/70 dark:active:bg-slate-700 disabled:opacity-60">
          {reading !== null ? t("Reading the odometer… {p}%", { p: reading }) : <><Icon name="camera" className="mr-1.5 -mt-0.5" />{t("Photo of the odometer")}</>}
        </button>
        <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void scan(e.target.files?.[0])} />
        <div className={`flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 ${fromPhoto ? "ring-2 ring-amber-400" : ""}`}>
          <input autoFocus inputMode="numeric" required value={value} onChange={(e) => setValue(e.target.value)}
            placeholder={lastKm !== null ? String(lastKm) : "125000"} aria-label={t("Odometer (km)")}
            className="w-full text-4xl font-semibold bg-transparent outline-none text-center text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-700 tabular-nums" />
          <span className="text-xl font-semibold text-slate-500 dark:text-slate-400">km</span>
        </div>
        {fromPhoto && (
          <div className="text-center space-y-2">
            <p className="text-sm text-amber-600 dark:text-amber-400">{t("Read from the photo — check it before saving.")}</p>
            {fromPhoto.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                <span className="text-sm text-slate-500 dark:text-slate-400 self-center">{t("Not this one?")}</span>
                {fromPhoto.map((n) => (
                  <button key={n} type="button" onClick={() => setValue(String(n))} className="h-10 px-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-base font-semibold tabular-nums active:bg-slate-300/70 dark:active:bg-slate-700">{num(n, 0)}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {lastKm !== null && <p className="text-sm text-center text-slate-500 dark:text-slate-400">{t("Last reading: {km}", { km: `${num(lastKm, 0)} km` })}</p>}
        {low && <p className="text-sm text-center text-amber-600 dark:text-amber-400">{t("Lower than the last reading ({km}).", { km: num(lastKm!, 0) })}</p>}
        <div>
          <label htmlFor="k-date" className={sheetLabelCls}>{t("Date")}</label>
          <input id="k-date" type="date" required value={date} max={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} className={sheetInputCls} />
        </div>
        {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !value.trim()}
          className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : t("Save")}
        </button>
      </form>
    </Sheet>
  );
}

function ChargeExpenseSheet({ vehicle, month, amount, energy, existing, categories, wallets, onCategoryCreated, onClose, onSaved }: {
  vehicle: Vehicle; month: string; amount: number; energy: number; existing: Posted | undefined;
  categories: Category[]; wallets: Wallet[]; onCategoryCreated: (c: Category) => void; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const { t } = useI18n();
  const { from, to } = monthBounds(month);
  const [categoryId, setCategoryId] = useState(() => existing?.categoryId ?? categories.find((c) => CHARGING_CATEGORY_RE.test(c.name))?.id ?? NEW_CATEGORY);
  const [walletId, setWalletId] = useState(() => existing?.walletId ?? wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");
  const [date, setDate] = useState(() => existing ? toDateInput(new Date(existing.occurredAt)) : toDateInput(new Date(Math.min(to.getTime() - 86400_000, Date.now()))));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true); setError(null);
    try {
      const cat = await ensureCategory(categoryId, t("EV charging"), onCategoryCreated);
      if (!cat) { setError(t("Failed to create category — name may already exist.")); return; }
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/expenses`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month, from: from.toISOString(), to: to.toISOString(), categoryId: cat, walletId: walletId || undefined,
          occurredAt: date ? dateInputToIso(date) : undefined,
          description: t("EV charging · {name} · {month}", { name: vehicle.name, month: formatMonth(month) }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      onSaved(t(data.updated ? "Expense updated: {amount}" : "Expense created: {amount}", { amount: eur(data.amount) }));
    } finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={`⚡ ${t(existing ? "Update expense for {month}" : "Add {month} as an expense", { month: formatMonth(month) })}`}>
      <div className="space-y-4">
        <div className="px-4 py-3 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 text-center">
          <p className="text-3xl font-semibold text-red-700 dark:text-red-300 tabular-nums">{eur(amount)}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t("{kwh} charged · {amount} with your tariffs", { kwh: kwh(energy), amount: eur(amount) })}</p>
        </div>
        <ExpenseFields categories={categories} wallets={wallets} categoryId={categoryId} setCategoryId={setCategoryId}
          walletId={walletId} setWalletId={setWalletId} newLabel={`${t("New category:")} ${t("EV charging")}`} />
        <div>
          <label htmlFor="c-date" className={sheetLabelCls}>{t("Date")}</label>
          <input id="c-date" type="date" value={date} onChange={(e) => setDate(e.target.value)}
            min={toDateInput(from)} max={toDateInput(new Date(to.getTime() - 86400_000))} className={sheetInputCls} />
        </div>
        {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button onClick={save} disabled={saving || !(amount > 0)}
          className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : t(existing ? "Update expense to {amount}" : "Create expense of {amount}", { amount: eur(amount) })}
        </button>
      </div>
    </Sheet>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Item =
  | { kind: "fuel"; at: string; entry: FuelEntry }
  | { kind: "charge"; at: string; session: Session }
  | { kind: "km"; at: string; reading: Reading };

export default function MobileVehiclesPage() {
  const { t } = useI18n();
  const { status } = useSession();

  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [activeId, setActiveId] = useState("");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [fuel, setFuel] = useState<FuelEntry[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [posted, setPosted] = useState<Record<string, Posted>>({});
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);

  const [month, setMonth] = useKeptState("vehicles.month", currentMonthKey);
  const [sheet, setSheet] = useState<SheetMode>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // New vehicle, or the vehicle whose name/type is being edited
  const [vehicleSheet, setVehicleSheet] = useState<null | "new" | Vehicle>(null);
  // The "⋯" menu of a vehicle card (rename, price, import, delete)
  const [menuVehicle, setMenuVehicle] = useState<Vehicle | null>(null);
  // Switch vehicle from the detail page (bottom sheet)
  const [picker, setPicker] = useState(false);
  // Charging session being edited (tap it in the month's activity)
  const [editCharge, setEditCharge] = useState<Session | null>(null);
  const swipe = useMonthSwipe(month, changeMonth);

  const active = vehicles?.find((v) => v.id === activeId) ?? null;
  const meta = active ? ENERGY_META[active.energy] : null;

  const [failed, setFailed] = useState(false);
  const loadVehicles = useCallback(async () => {
    let list: Vehicle[];
    try {
      const res = await fetch("/api/vehicles");
      if (!res.ok) throw new Error(String(res.status));
      list = await res.json();
      setFailed(false);
    } catch {
      // Not "no vehicles": keep what was shown and say the load failed
      setFailed(true);
      return;
    }
    setVehicles(list);
    // Keep the open vehicle; otherwise the one in the address; none → the list of vehicles
    setActiveId((cur) => {
      if (list.some((v) => v.id === cur)) return cur;
      const fromUrl = new URLSearchParams(window.location.search).get("v");
      return list.find((v) => v.id === fromUrl)?.id ?? "";
    });
  }, []);

  // The phone's Back button moves between the list and a vehicle
  useEffect(() => {
    const onPop = () => setActiveId(new URLSearchParams(window.location.search).get("v") ?? "");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /** Opens a vehicle: from the list (Back returns to it) or switching with the cards on top. */
  function openVehicle(id: string) {
    if (id === activeId) return;
    const url = `?v=${encodeURIComponent(id)}`;
    if (activeId) window.history.replaceState(window.history.state, "", url); else window.history.pushState({ mmOpened: true }, "", url);
    setActiveId(id); setNotice(null);
  }

  function backToList() {
    // Opened from the list → Back; reached through the navigation bar → there is no list behind it
    if (window.history.state?.mmOpened) { window.history.back(); return; }
    window.history.replaceState(null, "", window.location.pathname);
    setActiveId("");
  }

  async function saveVehicle(data: { name: string; energy: Energy }): Promise<string | null> {
    const editing = vehicleSheet && vehicleSheet !== "new" ? vehicleSheet : null;
    const res = await fetch(editing ? `/api/vehicles/${encodeURIComponent(editing.id)}` : "/api/vehicles", {
      method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return out.error ?? "Unknown error";
    setVehicleSheet(null);
    await loadVehicles();
    if (!editing) openVehicle(out.id);
    return null;
  }

  async function deleteVehicle(v: Vehicle) {
    if (!(await confirmDialog(t("Delete {name} and all its records? Expenses already in Transactions are kept.", { name: v.name })))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(v.id)}`, { method: "DELETE" });
    setVehicleSheet(null);
    if (v.id === activeId) backToList();
    await loadVehicles();
  }

  const loadDetails = useCallback(async (id: string) => {
    if (!id) { setSessions([]); setFuel([]); setReadings([]); setPosted({}); return; }
    setLoading(true);
    try {
      const base = `/api/vehicles/${encodeURIComponent(id)}`;
      const get = async <T,>(path: string, fallback: T): Promise<T> => { const r = await fetch(base + path); return r.ok ? r.json() : fallback; };
      const [s, f, r, p] = await Promise.all([
        get<Session[]>("/charging", []), get<FuelEntry[]>("/fuel", []), get<Reading[]>("/odometer", []), get<Posted[]>("/expenses", []),
      ]);
      setSessions(s); setFuel(f); setReadings(r);
      setPosted(Object.fromEntries(p.map((x) => [x.month, x])));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (status !== "authenticated") return;
    void loadVehicles();
    fetch("/api/category").then((r) => (r.ok ? r.json() : [])).then((c: Category[]) => setCategories(c.filter((x) => categoryFits(x, "EXPENSE")))).catch(() => {});
    fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })).then((d: { wallets: Wallet[] }) => setWallets(d.wallets ?? [])).catch(() => {});
  }, [status, loadVehicles]);

  useEffect(() => {
    void loadDetails(activeId);
    setConfirmId(null);
  }, [activeId, loadDetails]);

  async function refresh(msg?: string) {
    setSheet(null);
    if (msg) setNotice(msg);
    await Promise.all([loadVehicles(), loadDetails(activeId)]);
  }

  function changeMonth(m: string) { setConfirmId(null); setMonth(m); }

  // ── figures ───────────────────────────────────────────────────────────────
  const points = useMemo(() => odometerPoints(readings, fuel), [readings, fuel]);
  const lastKm = points.length ? points[points.length - 1].km : null;
  const tireKm = active ? kmOnTires(active, lastKm) : null;
  const lastTires = active?.tires[0] ?? null;
  const kmMonths = useMemo(() => kmByMonth(points), [points]);

  const byMonth = useMemo(() => {
    const map = new Map<string, { kwh: number; chargeCost: number; fuelCost: number; liters: number }>();
    const row = (k: string) => map.get(k) ?? { kwh: 0, chargeCost: 0, fuelCost: 0, liters: 0 };
    // Each session has its own cost: what was paid, or kWh × the tariff of its day
    for (const s of sessions) { const k = monthKey(s.startAt); const m = row(k); m.kwh += s.energyKwh; m.chargeCost += s.cost; map.set(k, m); }
    for (const f of fuel) { const k = monthKey(f.date); const m = row(k); m.fuelCost += f.totalCost; m.liters += f.liters ?? 0; map.set(k, m); }
    return map;
  }, [sessions, fuel]);

  const cur = byMonth.get(month) ?? { kwh: 0, chargeCost: 0, fuelCost: 0, liters: 0 };
  const chargeCost = Math.round(cur.chargeCost * 100) / 100;
  const totalCost = chargeCost + cur.fuelCost;
  const kmMonth = kmMonths.get(month) ?? 0;

  const chart = useMemo(() => recentMonthKeys(6).map((k) => {
    const m = byMonth.get(k);
    return { key: k, label: formatMonth(k, "short"), charging: Math.round((m?.chargeCost ?? 0) * 100) / 100, fuel: Math.round((m?.fuelCost ?? 0) * 100) / 100 };
  }), [byMonth]);
  const chartEmpty = chart.every((c) => c.charging === 0 && c.fuel === 0);
  const yearDetail: MonthDetail[] = useMemo(() => recentMonthKeys(12).map((k) => {
    const m = byMonth.get(k);
    return {
      key: k, kwh: m?.kwh ?? 0, liters: m?.liters ?? 0, km: kmMonths.get(k) ?? 0,
      charging: Math.round((m?.chargeCost ?? 0) * 100) / 100, fuel: Math.round((m?.fuelCost ?? 0) * 100) / 100,
    };
  }), [byMonth, kmMonths]);

  const items: Item[] = useMemo(() => {
    const inMonth = (iso: string) => monthKey(iso) === month;
    return [
      ...fuel.filter((f) => inMonth(f.date)).map((entry) => ({ kind: "fuel" as const, at: entry.date, entry })),
      ...sessions.filter((s) => inMonth(s.startAt)).map((session) => ({ kind: "charge" as const, at: session.startAt, session })),
      ...readings.filter((r) => inMonth(r.date)).map((reading) => ({ kind: "km" as const, at: reading.date, reading })),
    ].sort((a, b) => b.at.localeCompare(a.at));
  }, [fuel, sessions, readings, month]);

  async function removeItem(item: Item) {
    if (!active) return;
    const base = `/api/vehicles/${encodeURIComponent(active.id)}`;
    const url = item.kind === "fuel" ? `${base}/fuel?entryId=${encodeURIComponent(item.entry.id)}`
      : item.kind === "charge" ? `${base}/charging?sessionId=${encodeURIComponent(item.session.id)}`
      : `${base}/odometer?readingId=${encodeURIComponent(item.reading.id)}`;
    await fetch(url, { method: "DELETE" });
    setConfirmId(null);
    await refresh();
  }

  const itemId = (i: Item) => i.kind === "fuel" ? i.entry.id : i.kind === "charge" ? i.session.id : i.reading.id;

  // ── states ────────────────────────────────────────────────────────────────
  if (status === "unauthenticated") {
    return (
      <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-slate-500 dark:text-slate-400 text-base">{t("Sign in to track your finances")}</p>
        <Link href="/mobile" className="w-full max-w-xs py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg">{t("Sign In")}</Link>
      </div>
    );
  }

  const actionBtn = barSecondary;

  const vehicleSheetEl = vehicleSheet && (
    <Sheet onClose={() => setVehicleSheet(null)} title={vehicleSheet === "new" ? t("New vehicle") : t("Edit vehicle")}>
      <VehicleForm variant="sheet" key={vehicleSheet === "new" ? "new" : vehicleSheet.id}
        initial={vehicleSheet === "new" ? undefined : vehicleSheet}
        submitLabel={vehicleSheet === "new" ? t("Create") : t("Save")}
        onSubmit={saveVehicle}
        onDelete={vehicleSheet === "new" ? undefined : () => void deleteVehicle(vehicleSheet)} />
    </Sheet>
  );

  const sorted = [...(vehicles ?? [])].sort((a, b) => ENERGY_ORDER.indexOf(a.energy) - ENERGY_ORDER.indexOf(b.energy) || a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  const menuEl = menuVehicle && (
    <VehicleSettingsSheet vehicle={menuVehicle}
      onEdit={() => { setVehicleSheet(menuVehicle); setMenuVehicle(null); }}
      onDelete={() => { const v = menuVehicle; setMenuVehicle(null); void deleteVehicle(v); }}
      onChanged={(m) => { if (m) { setMenuVehicle(null); void refresh(m); } else void loadVehicles(); }}
      onClose={() => setMenuVehicle(null)} />
  );

  // ── List of vehicles (first page): by type, then alphabetical ──
  if (!active || !meta) {
    return (
      <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col" style={{ paddingBottom: MOBILE_NAV_PADDING }}>
        <div className="px-4 pb-4" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("nav.vehicles")}</h1>
          {sorted.length > 0 && <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{t(sorted.length === 1 ? "{n} vehicle" : "{n} vehicles", { n: sorted.length })}</p>}
        </div>
        <div className="flex-1 px-4 pt-2 space-y-5">
          {vehicles === null && failed ? (
            <LoadError title={t("Couldn't load your vehicles")} onRetry={() => void loadVehicles()} />
          ) : vehicles === null ? (
            Array.from({ length: 2 }).map((_, k) => <div key={k} className="h-14 rounded-lg bg-slate-200/60 dark:bg-slate-800 animate-pulse motion-reduce:animate-none" />)
          ) : sorted.length === 0 ? (
            <div className="text-center py-16 space-y-2">
              <div className="mx-auto w-16 h-14 rounded-2xl flex items-center justify-center bg-slate-200/60 dark:bg-slate-800 text-slate-500 dark:text-slate-400"><VehicleIcon energy="ELECTRIC" size={36} /></div>
              <p className="text-lg text-slate-700 dark:text-slate-300 font-semibold">{t("Add your first vehicle")}</p>
              <p className="text-base text-slate-500 dark:text-slate-400">{t("Then add refuels, charges and km — and see what it costs you.")}</p>
            </div>
          ) : (
            <ul className="-mx-4 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {sorted.map((v) => {
                const m = ENERGY_META[v.energy];
                const cost = (m.charging ? v.totalChargingCost : 0) + (m.fuel ? v.totalFuelCost : 0);
                return (
                  <li key={v.id} className="flex items-center">
                    <button onClick={() => openVehicle(v.id)} className="flex-1 min-w-0 flex items-center gap-3 min-h-16 pl-4 pr-1 py-3 text-left active:bg-slate-200/60 dark:active:bg-slate-800">
                      <span aria-hidden className="w-8 flex justify-center shrink-0 text-mod-vehicles"><VehicleIcon energy={v.energy} size={24} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{v.name}</span>
                        <span className="block text-[13px] text-slate-600 dark:text-slate-400 truncate">{t(m.label)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">{eur(cost)}</span>
                        <span className="block text-[13px] text-slate-600 dark:text-slate-400">{t("All time")}</span>
                      </span>
                    </button>
                    <button onClick={() => setMenuVehicle(v)} aria-label={t("More options")}
                      className="w-12 h-12 mr-1 shrink-0 flex items-center justify-center rounded-full text-xl text-slate-600 dark:text-slate-400 active:bg-slate-200/60 dark:active:bg-slate-800">⋯</button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <MobileNav>
          <button onClick={() => setVehicleSheet("new")} className={barPrimary}>+ {t("New vehicle")}</button>
        </MobileNav>
        {vehicleSheetEl}
        {menuEl}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col" style={{ paddingBottom: MOBILE_NAV_PADDING }}>
      {/* ── Header ── */}
      <div className="px-4 pb-4" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}>
        {/* Top bar: back to the list · options of this vehicle */}
        <div className="flex items-center justify-between mb-3">
          <button onClick={backToList} className="h-11 -ml-2 px-2 rounded-xl text-base font-semibold text-emerald-700 dark:text-emerald-400 active:bg-slate-200/60 dark:active:bg-slate-800">‹ {t("nav.vehicles")}</button>
          <button onClick={() => setMenuVehicle(active)} aria-label={t("More options")}
            className="w-11 h-11 -mr-2 rounded-xl flex items-center justify-center text-xl text-slate-500 dark:text-slate-400 active:bg-slate-200/60 dark:active:bg-slate-800">⋯</button>
        </div>

        {vehicles === null ? (
          <div className="h-14 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse mb-4" />
        ) : (
          <>
            {/* Current vehicle; with more than one, tap to switch (list by type, alphabetical) */}
            <button onClick={() => sorted.length > 1 && setPicker(true)} disabled={sorted.length < 2}
              className="w-full flex items-center gap-3 mb-4 text-left rounded-2xl active:bg-slate-200/60 dark:active:bg-slate-800/60 disabled:active:bg-transparent">
              <span className={`w-12 h-11 rounded-xl flex items-center justify-center shrink-0 ${ENERGY_TONE[active.energy]}`}><VehicleIcon energy={active.energy} size={28} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                  <span className="truncate">{active.name}</span>
                  {sorted.length > 1 && <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-500 dark:text-slate-400"><polyline points="6 9 12 15 18 9" /></svg>}
                </span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">
                  {t(meta.label)}{sorted.length > 1 && <> · <span className="text-emerald-700 dark:text-emerald-400">{t("{n} vehicles", { n: sorted.length })}</span></>}
                </span>
              </span>
            </button>

            <div className="mb-3"><MonthSwitcher month={month} onChange={changeMonth} /></div>

            {/* Month card (swipe to change month) */}
            <div className="py-1 touch-pan-y" {...swipe}>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">{t("Cost in {month}", { month: formatMonth(month) })}</p>
              <p className="text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{eur(totalCost)}</p>
              {meta.charging && meta.fuel && (
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">⚡ {eur(chargeCost)} · ⛽ {eur(cur.fuelCost)}</p>
              )}
              <div className="grid grid-cols-2 gap-x-2 gap-y-3 mt-3">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">{t("Km driven")}</p>
                  <p className="text-base font-semibold tabular-nums">{kmMonth ? `${num(kmMonth, 0)} km` : "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">{t("Cost per km")}</p>
                  <p className="text-base font-semibold tabular-nums">{kmMonth && totalCost ? eur(totalCost / kmMonth) : "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">{meta.charging ? t("Energy") : t("Liters")}</p>
                  <p className="text-base font-semibold tabular-nums">
                    {meta.charging ? (cur.kwh ? kwh(cur.kwh) : "—") : (cur.liters ? liters(cur.liters) : "—")}
                  </p>
                </div>
                <div className="flex items-start justify-between">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">{t("Tyre")}</p>
                    <p className="text-base font-semibold tabular-nums">{tireKm !== null ? t("{km} ago", { km: `${num(tireKm, 0)} km` }) : "—"}</p>
                    {lastTires?.date && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{dateOnly(dateInputToIso(lastTires.date))}</p>}
                  </div>
                  <TireMenuButton expanded={sheet === "tires"} onClick={() => { setNotice(null); setSheet("tires"); }} className="shrink-0 w-11 h-11 -mt-2" />
                </div>
              </div>
              {lastKm !== null && <p className="text-sm text-slate-500 dark:text-slate-400 mt-3">{t("Odometer: {km}", { km: `${num(lastKm, 0)} km` })}</p>}
              {lastTires && <p className={`text-sm text-slate-500 dark:text-slate-400 ${lastKm !== null ? "mt-0.5" : "mt-3"}`}>{t("Tyre change: {km}", { km: `${num(lastTires.km, 0)} km` })}</p>}
            </div>
          </>
        )}
      </div>

      {active && meta && (
        <>
          {/* Charging → expense for this month */}
          {meta.charging && chargeCost > 0 && (
            <div className="mx-4 mt-4 flex items-center gap-3 bg-white dark:bg-slate-900 rounded-2xl px-4 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-base font-medium text-slate-800 dark:text-slate-200">⚡ {t("Charging")} · {eur(chargeCost)}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
                  {posted[month]
                    ? Math.abs(posted[month].amount - chargeCost) >= 0.01
                      ? t("In Transactions as {amount} — out of date", { amount: eur(posted[month].amount) })
                      : `✓ ${t("Already in your transactions")}`
                    : t("Not in your transactions yet")}
                </p>
              </div>
              {(!posted[month] || Math.abs(posted[month].amount - chargeCost) >= 0.01) && (
                <button onClick={() => setSheet("charge-expense")}
                  className="shrink-0 px-3 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold active:bg-emerald-800">
                  {posted[month] ? t("Update") : t("Add as expense")}
                </button>
              )}
            </div>
          )}

          {notice && (
            <button onClick={() => setNotice(null)} className="mx-4 mt-4 text-left rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/50 px-4 py-3 text-base text-emerald-700 dark:text-emerald-300">
              {notice}
            </button>
          )}

          {/* 6-month cost chart */}
          <div role="button" tabIndex={0} onClick={() => !chartEmpty && setSheet("chart")}
            onKeyDown={(e) => { if (!chartEmpty && (e.key === "Enter" || e.key === " ")) setSheet("chart"); }}
            className="mx-4 mt-4 bg-white dark:bg-slate-900 rounded-2xl px-4 pt-4 pb-2 select-none [-webkit-tap-highlight-color:transparent] active:bg-slate-200/60 dark:active:bg-slate-800/80 focus:outline-none">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{t("Last 6 months")}</p>
              {meta.charging && meta.fuel && (
                <div className="flex gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-500" />{t("Charging")}</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />{t("Fuel")}</span>
                </div>
              )}
            </div>
            {chartEmpty ? (
              <div className="h-32 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">{t("No data yet")}</div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={128}>
                  <BarChart data={chart} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--chart-ink)" }} axisLine={false} tickLine={false} />
                    {meta.charging && (
                      <Bar dataKey="charging" stackId="c" fill="#0ea5e9" maxBarSize={22} radius={meta.fuel ? [0, 0, 0, 0] : [4, 4, 0, 0]}>
                        {chart.map((d) => <Cell key={d.key} fillOpacity={d.key === month ? 1 : 0.35} />)}
                      </Bar>
                    )}
                    {meta.fuel && (
                      <Bar dataKey="fuel" stackId="c" fill="#f59e0b" maxBarSize={22} radius={[4, 4, 0, 0]}>
                        {chart.map((d) => <Cell key={d.key} fillOpacity={d.key === month ? 1 : 0.35} />)}
                      </Bar>
                    )}
                  </BarChart>
                </ResponsiveContainer>
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center pb-1">{t("Tap the chart for the detail")} ›</p>
              </>
            )}
          </div>

          {/* Month activity */}
          <div className="flex-1 px-4 pt-4">
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-2 px-1">{t("Activity in {month}", { month: formatMonth(month) })}</p>
            {loading && items.length === 0 ? (
              <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-12 rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />)}</div>
            ) : items.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-slate-500 dark:text-slate-400 text-base">{t("Nothing recorded this month")}</p>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">{t("Use the buttons below to add a refuel or the km")}</p>
                {month !== currentMonthKey() && (
                  <button onClick={() => changeMonth(shiftMonth(month, -1))} className="mt-3 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    ‹ {formatMonth(shiftMonth(month, -1))}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {items.map((item) => {
                  const id = itemId(item);
                  const icon = item.kind === "fuel" ? "⛽" : item.kind === "charge" ? "⚡" : "🛣️";
                  const iconBg = item.kind === "fuel" ? "bg-amber-50 dark:bg-amber-950/60" : item.kind === "charge" ? "bg-sky-50 dark:bg-sky-950/60" : "bg-slate-200/60 dark:bg-slate-800";
                  let title = "", sub = "", value = "";
                  if (item.kind === "fuel") {
                    const f = item.entry;
                    title = f.station ?? f.description ?? t("Refuel");
                    sub = `${shortDate(f.date)} · ${f.liters !== null ? `${liters(f.liters)} · ${eur(f.totalCost / f.liters)}/L` : t("no liters yet")}${f.odometerKm !== null ? ` · ${num(f.odometerKm, 0)} km` : ""}`;
                    value = eur(f.totalCost);
                  } else if (item.kind === "charge") {
                    const s = item.session;
                    title = `${t("vehicles.charge")} · ${kwh(s.energyKwh)}`;
                    sub = `${shortDate(s.startAt)} ${shortTime(s.startAt)} · ${hm(s.durationMin)}`;
                    value = eur(s.cost);
                    if (s.paid !== null) sub += ` · ${t("paid")}`;
                  } else {
                    title = `${num(item.reading.km, 0)} km`;
                    sub = `${shortDate(item.reading.date)} · ${t("Odometer")}`;
                  }
                  return (
                    <div key={`${item.kind}-${id}`}>
                      <div className="flex items-center gap-3 bg-white dark:bg-slate-900 rounded-2xl px-4 py-3">
                        <div className={`w-12 h-11 rounded-2xl flex items-center justify-center shrink-0 text-lg ${iconBg}`}>{icon}</div>
                        <div className={`flex-1 min-w-0 ${item.kind === "charge" ? "cursor-pointer" : ""}`}
                          onClick={item.kind === "charge" ? () => setEditCharge(item.session) : undefined}>
                          <p className="text-base font-medium text-slate-800 dark:text-slate-200 truncate">
                            {title}
                            {item.kind === "fuel" && item.entry.transactionId && <span className="ml-1 text-emerald-700 dark:text-emerald-400" title={t("Already in your transactions")}>✓</span>}
                          </p>
                          <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{sub}</p>
                        </div>
                        {value && <p className="text-base font-semibold tabular-nums shrink-0 text-red-700 dark:text-red-400">−{value}</p>}
                        <button onClick={() => setConfirmId(confirmId === id ? null : id)} aria-label={t("Delete")}
                          className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 active:bg-red-50 dark:active:bg-red-950/50 active:text-red-600 dark:active:text-red-400">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4h6v2" /></svg>
                        </button>
                      </div>
                      {confirmId === id && (
                        <div className="mt-1 px-1 space-y-1">
                          {item.kind === "fuel" && item.entry.transactionId && (
                            <p className="text-sm text-slate-500 dark:text-slate-400 text-center">{t("Its expense in Transactions is deleted too.")}</p>
                          )}
                          <div className="flex gap-2">
                            <button onClick={() => removeItem(item)} className="flex-1 min-h-11 py-3 rounded-xl bg-red-600 text-white text-base font-semibold active:bg-red-700">{t("Delete")}</button>
                            <button onClick={() => setConfirmId(null)} className="flex-1 min-h-11 py-3 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-base font-medium active:bg-slate-300/70 dark:active:bg-slate-700">{t("Cancel")}</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Bottom bar: quick actions for the vehicle + section tabs ── */}
      <MobileNav>
        {active && meta && (
          <>
            {meta.fuel && (
              <button onClick={() => { setNotice(null); setSheet("fuel"); }} className={`${actionBtn} text-amber-700 dark:text-amber-400`}><Icon name="fuel" size={20} />{t("Refuel")}</button>
            )}
            {meta.charging && (
              <button onClick={() => { setNotice(null); setSheet("charge"); }} className={`${actionBtn} text-sky-700 dark:text-sky-400`}><Icon name="bolt" size={20} />{t("Charge")}</button>
            )}
            <button onClick={() => { setNotice(null); setSheet("km"); }} className={`${actionBtn} text-slate-800 dark:text-slate-100`}><Icon name="road" size={20} />{t("Km")}</button>
          </>
        )}
      </MobileNav>

      {active && sheet === "fuel" && (
        <FuelSheet vehicle={active} month={month} lastKm={lastKm} categories={categories} wallets={wallets}
          onCategoryCreated={(c) => setCategories((cs) => [...cs, c])} onClose={() => setSheet(null)} onSaved={(m) => void refresh(m)} />
      )}
      {active && sheet === "charge" && (
        <ChargeSheet vehicle={active} onSaved={(m) => void refresh(m)} onClose={() => setSheet(null)} />
      )}
      {active && sheet === "km" && (
        <KmSheet vehicle={active} month={month} lastKm={lastKm} onClose={() => setSheet(null)} onSaved={(m) => void refresh(m)} />
      )}
      {active && sheet === "tires" && (
        <Sheet onClose={() => setSheet(null)} title={`${t("Tyre history")} · ${active.name}`}>
          <TireHistory vehicle={active} variant="sheet" onChanged={loadVehicles} />
        </Sheet>
      )}
      {vehicleSheetEl}
      {picker && (
        <Sheet onClose={() => setPicker(false)} title={t("Switch vehicle")}>
          <div className="space-y-4">
            {ENERGY_ORDER.filter((en) => sorted.some((v) => v.energy === en)).map((en) => (
              <section key={en}>
                <p className="flex items-center gap-1.5 mb-2 px-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  <VehicleIcon energy={en} size={16} /> {t(ENERGY_META[en].label)}
                </p>
                <div className="space-y-2">
                  {sorted.filter((v) => v.energy === en).map((v) => {
                    const m = ENERGY_META[v.energy];
                    const cost = (m.charging ? v.totalChargingCost : 0) + (m.fuel ? v.totalFuelCost : 0);
                    const on = v.id === activeId;
                    return (
                      <button key={v.id} onClick={() => { setPicker(false); openVehicle(v.id); }} aria-pressed={on}
                        className={`w-full flex items-center gap-3 px-3 py-3 rounded-2xl text-left ${on ? "bg-emerald-500/15 ring-2 ring-emerald-500" : "bg-slate-200/60 dark:bg-slate-800/60 active:bg-slate-300/60 dark:active:bg-slate-700/60"}`}>
                        <span className={`w-12 h-11 rounded-xl flex items-center justify-center shrink-0 ${ENERGY_TONE[v.energy]}`}><VehicleIcon energy={v.energy} size={26} /></span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{v.name}</span>
                          <span className="block text-sm text-slate-500 dark:text-slate-400 tabular-nums">{eur(cost)}</span>
                        </span>
                        {on && <span className="text-emerald-700 dark:text-emerald-400 text-lg">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </Sheet>
      )}
      {active && editCharge && (
        <Sheet onClose={() => setEditCharge(null)} title={`⚡ ${t("Edit charging")}`}>
          <ManualChargeForm key={editCharge.id} vehicle={active} session={editCharge} variant="sheet"
            onSaved={(m) => { setEditCharge(null); void refresh(m); }} />
        </Sheet>
      )}
      {active && sheet === "chart" && (
        <ChartDetailSheet vehicle={active} months={yearDetail} current={month}
          onPick={(m) => { changeMonth(m); setSheet(null); }} onClose={() => setSheet(null)} />
      )}
      {menuEl}
      {active && sheet === "charge-expense" && (
        <ChargeExpenseSheet vehicle={active} month={month} amount={chargeCost} energy={cur.kwh} existing={posted[month]}
          categories={categories} wallets={wallets} onCategoryCreated={(c) => setCategories((cs) => [...cs, c])}
          onClose={() => setSheet(null)} onSaved={(m) => void refresh(m)} />
      )}
    </div>
  );
}
