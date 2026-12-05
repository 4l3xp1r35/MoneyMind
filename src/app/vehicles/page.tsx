"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { readXlsxGrid, XlsxError } from "@/lib/xlsx/readXlsx";
import { ChargingImportError, parseChargingExport, type ChargingExport } from "@/lib/vehicles/chargingImport";
import SpendingChart, { type MonthSpend } from "@/components/vehicles/SpendingChart";
import FuelPanel from "@/components/vehicles/FuelPanel";
import OdometerPanel from "@/components/vehicles/OdometerPanel";
import ManualChargeForm from "@/components/vehicles/ManualChargeForm";
import {
  btnCls, BulkBar, bulkDelete, cardCls, checkboxCls, dateTime, IconButton, useSelection, ENERGY_META, eur, ghostCls, hm, inputCls, km, kmByMonth, kwh, labelCls, liters, monthKey,
  monthLabel, num, odometerPoints, SafeStat as Stat, toDateInput,
  type Category, type Energy, type FuelEntry, type Reading, type Session, type Vehicle, type Wallet,
} from "@/components/vehicles/shared";

interface Posted { month: string; transactionId: string; amount: number; energyKwh: number; categoryId: string; walletId: string | null; occurredAt: string }

/** Categories that probably fit EV charging, in PT and EN. */
const CHARGING_CATEGORY_RE = /carreg|charg|el[eé]tric|electric|energ|combust|fuel|ve[ií]cul|vehic|carro|auto|transport/i;
const NEW_CATEGORY = "__new__";
const ENERGIES = Object.keys(ENERGY_META) as Energy[];

type Tab = "overview" | "charging" | "fuel" | "odometer";

export default function VehiclesPage() {
  const { t } = useI18n();
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [activeId, setActiveId] = useState("");
  const [tab, setTab] = useState<Tab>("overview");

  const [sessions, setSessions] = useState<Session[]>([]);
  const [fuel, setFuel] = useState<FuelEntry[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [posted, setPosted] = useState<Record<string, Posted>>({});
  const [loading, setLoading] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);

  // new vehicle
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEnergy, setNewEnergy] = useState<Energy>("ELECTRIC");
  const [creating, setCreating] = useState(false);

  // price editing
  const [price, setPrice] = useState("");
  const [savingPrice, setSavingPrice] = useState(false);
  const [priceMsg, setPriceMsg] = useState<string | null>(null);

  // charging import
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);
  const [preview, setPreview] = useState<(ChargingExport & { fileName: string }) | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showManualCharge, setShowManualCharge] = useState(false);
  const sessionSel = useSelection(useMemo(() => sessions.map((s) => s.id), [sessions]));
  const [deletingSessions, setDeletingSessions] = useState(false);

  // monthly charging expense
  const [postMonth, setPostMonth] = useState<string | null>(null);
  const [postCategory, setPostCategory] = useState("");
  const [postWallet, setPostWallet] = useState("");
  const [postDate, setPostDate] = useState("");
  const [posting, setPosting] = useState(false);

  const active = vehicles?.find((v) => v.id === activeId) ?? null;
  const meta = active ? ENERGY_META[active.energy] : null;
  const unitPrice = active?.kwhPrice ?? 0;

  const loadVehicles = useCallback(async () => {
    const res = await fetch("/api/vehicles");
    const list: Vehicle[] = res.ok ? await res.json() : [];
    setVehicles(list);
    setActiveId((cur) => (list.some((v) => v.id === cur) ? cur : list[0]?.id ?? ""));
  }, []);

  const loadDetails = useCallback(async (id: string) => {
    if (!id) { setSessions([]); setFuel([]); setReadings([]); setPosted({}); return; }
    setLoading(true);
    try {
      const base = `/api/vehicles/${encodeURIComponent(id)}`;
      const get = async <T,>(path: string, fallback: T): Promise<T> => {
        const r = await fetch(base + path);
        return r.ok ? r.json() : fallback;
      };
      const [s, f, r, p] = await Promise.all([
        get<Session[]>("/charging", []), get<FuelEntry[]>("/fuel", []), get<Reading[]>("/odometer", []), get<Posted[]>("/expenses", []),
      ]);
      setSessions(s); setFuel(f); setReadings(r);
      setPosted(Object.fromEntries(p.map((x) => [x.month, x])));
    } finally { setLoading(false); }
  }, []);

  const refresh = useCallback(async () => { await Promise.all([loadVehicles(), loadDetails(activeId)]); }, [activeId, loadVehicles, loadDetails]);

  useEffect(() => { void loadVehicles(); }, [loadVehicles]);
  useEffect(() => {
    fetch("/api/category").then((r) => (r.ok ? r.json() : [])).then((c: Category[]) => setCategories(c.filter((x) => categoryFits(x, "EXPENSE")))).catch(() => {});
    fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })).then((d: { wallets: Wallet[] }) => setWallets(d.wallets ?? [])).catch(() => {});
  }, []);
  useEffect(() => { void loadDetails(activeId); setPreview(null); setNotice(null); setPostMonth(null); setTab("overview"); }, [activeId, loadDetails]);
  useEffect(() => { setPrice(active ? String(active.kwhPrice) : ""); setPriceMsg(null); }, [active?.id, active?.kwhPrice]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── vehicle CRUD ──────────────────────────────────────────────────────────
  async function createVehicle(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true); setNotice(null);
    try {
      const res = await fetch("/api/vehicles", {
        method: "POST", headers: { "Content-Type": "application/json" },
        // The price per kWh is set later, in the vehicle's charging settings
        body: JSON.stringify({ name: newName, energy: newEnergy }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setNotice({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setShowNew(false); setNewName("");
      await loadVehicles();
      setActiveId(data.id);
    } finally { setCreating(false); }
  }

  async function patchVehicle(data: Record<string, unknown>) {
    if (!active) return null;
    const res = await fetch(`/api/vehicles/${encodeURIComponent(active.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { setNotice({ ok: false, text: t(out.error ?? "Unknown error") }); return null; }
    setVehicles((vs) => vs?.map((v) => (v.id === active.id ? { ...v, ...out } : v)) ?? vs);
    return out;
  }

  async function savePrice() {
    setSavingPrice(true); setPriceMsg(null);
    try { if (await patchVehicle({ kwhPrice: price })) setPriceMsg(t("Saved")); }
    finally { setSavingPrice(false); }
  }

  async function deleteVehicle() {
    if (!active || !confirm(t("Delete {name} and all its records? Expenses already in Transactions are kept.", { name: active.name }))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(active.id)}`, { method: "DELETE" });
    await loadVehicles();
  }

  // ── charging import ───────────────────────────────────────────────────────
  async function deleteSession(id: string) {
    if (!active || !confirm(t("Delete this charging session?"))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/charging?sessionId=${encodeURIComponent(id)}`, { method: "DELETE" });
    await refresh();
  }

  async function deleteSessions(target: string[] | "all") {
    if (!active) return;
    const n = target === "all" ? sessions.length : target.length;
    if (!confirm(t("Delete {n} charging sessions? Expenses already in Transactions are kept.", { n }))) return;
    setDeletingSessions(true);
    try {
      const err = await bulkDelete(`/api/vehicles/${encodeURIComponent(active.id)}/charging`, target);
      setNotice(err ? { ok: false, text: t(err) } : { ok: true, text: t("{n} charging sessions deleted.", { n }) });
      sessionSel.clear();
      await refresh();
    } finally { setDeletingSessions(false); }
  }

  async function handleFile(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setNotice(null); setPreview(null);
    if (!/\.xlsx$/i.test(file.name)) { setNotice({ ok: false, text: t("Choose an .xlsx file exported from your charger.") }); return; }
    setParsing(true);
    try {
      const parsed = parseChargingExport(await readXlsxGrid(file));
      if (parsed.sessions.length === 0) { setNotice({ ok: false, text: t("No charging sessions with energy were found in this file.") }); return; }
      setPreview({ ...parsed, fileName: file.name.slice(0, 120) });
    } catch (e) {
      setNotice({
        ok: false,
        text: e instanceof ChargingImportError
          ? t("This file doesn't look like a charger export (no Start time / Charge energy columns).")
          : e instanceof XlsxError ? t("Could not read the file: it isn't a valid or supported .xlsx.") : t("Unknown error"),
      });
    } finally { setParsing(false); }
  }

  async function confirmImport() {
    if (!active || !preview) return;
    setImporting(true); setNotice(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/charging`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessions: preview.sessions, deviceId: preview.deviceId, source: preview.source }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setNotice({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setNotice({ ok: true, text: t("{n} sessions imported · {d} already existed", { n: data.inserted, d: data.duplicates }) });
      setPreview(null);
      await refresh();
    } finally { setImporting(false); }
  }

  // ── monthly charging expense ──────────────────────────────────────────────
  const monthBounds = (key: string) => { const [y, m] = key.split("-").map(Number); return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) }; };

  function openPost(key: string) {
    const existing = posted[key];
    const guess = categories.find((c) => CHARGING_CATEGORY_RE.test(c.name));
    setPostCategory(existing?.categoryId ?? guess?.id ?? NEW_CATEGORY);
    setPostWallet(existing?.walletId ?? wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");
    const { to } = monthBounds(key);
    setPostDate(existing ? toDateInput(new Date(existing.occurredAt)) : toDateInput(new Date(Math.min(to.getTime() - 86400_000, Date.now()))));
    setPostMonth(key);
    setNotice(null);
  }

  async function ensureCategory(id: string, name: string): Promise<string | null> {
    if (id !== NEW_CATEGORY) return id;
    const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, direction: "EXPENSE" }) });
    const cat = await res.json().catch(() => null);
    if (res.ok && cat?.id) { setCategories((c) => [...c, cat]); return cat.id; }
    const all: Category[] = await fetch("/api/category").then((r) => r.json()).catch(() => []);
    return all.find((c) => categoryFits(c, "EXPENSE") && c.name.toLowerCase() === name.toLowerCase())?.id ?? null;
  }

  async function submitPost() {
    if (!active || !postMonth) return;
    setPosting(true); setNotice(null);
    try {
      const categoryId = await ensureCategory(postCategory, t("EV charging"));
      if (!categoryId) { setNotice({ ok: false, text: t("Failed to create category — name may already exist.") }); return; }
      const { from, to } = monthBounds(postMonth);
      const [y, m, d] = postDate.split("-").map(Number);
      const when = postDate ? new Date(y, m - 1, d, 12, 0) : null;
      const res = await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/expenses`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: postMonth, from: from.toISOString(), to: to.toISOString(), categoryId, walletId: postWallet || undefined,
          occurredAt: when && !isNaN(when.getTime()) ? when.toISOString() : undefined,
          description: t("EV charging · {name} · {month}", { name: active.name, month: monthLabel(postMonth) }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setNotice({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setNotice({ ok: true, text: t(data.updated ? "Expense updated: {amount}" : "Expense created: {amount}", { amount: eur(data.amount) }) });
      setPostMonth(null);
      await loadDetails(active.id);
    } finally { setPosting(false); }
  }

  async function removePosted(key: string) {
    if (!active || !confirm(t("Delete the expense transaction for {month}?", { month: monthLabel(key) }))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/expenses?month=${encodeURIComponent(key)}`, { method: "DELETE" });
    await loadDetails(active.id);
  }

  // ── derived figures ───────────────────────────────────────────────────────
  const points = useMemo(() => odometerPoints(readings, fuel), [readings, fuel]);
  const lastKm = points.length ? points[points.length - 1].km : null;
  const kmTotal = points.length > 1 ? Math.max(0, points[points.length - 1].km - points[0].km) : 0;
  const kmMonths = useMemo(() => kmByMonth(points), [points]);

  const months = useMemo(() => {
    const map = new Map<string, { sessions: number; kwh: number; minutes: number; fuelCost: number; liters: number }>();
    const row = (k: string) => map.get(k) ?? { sessions: 0, kwh: 0, minutes: 0, fuelCost: 0, liters: 0 };
    for (const s of sessions) { const k = monthKey(s.startAt); const m = row(k); m.sessions++; m.kwh += s.energyKwh; m.minutes += s.durationMin; map.set(k, m); }
    for (const f of fuel) { const k = monthKey(f.date); const m = row(k); m.fuelCost += f.totalCost; m.liters += f.liters ?? 0; map.set(k, m); }
    for (const k of kmMonths.keys()) if (!map.has(k)) map.set(k, row(k));
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [sessions, fuel, kmMonths]);

  const chartData: MonthSpend[] = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 12 }, (_, i) => {
      const k = monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1).toISOString());
      const m = months.find(([key]) => key === k)?.[1];
      return { month: k, charging: Math.round((m?.kwh ?? 0) * unitPrice * 100) / 100, fuel: Math.round((m?.fuelCost ?? 0) * 100) / 100 };
    });
  }, [months, unitPrice]);

  const chargingCost = (active?.totalKwh ?? 0) * unitPrice;
  // From the refuel list: linked refuels follow their transaction, and liters may still be missing
  const fuelCost = fuel.reduce((n, f) => n + f.totalCost, 0);
  const withLiters = fuel.filter((f) => f.liters !== null);
  const litersSum = withLiters.reduce((n, f) => n + (f.liters ?? 0), 0);
  const costWithLiters = withLiters.reduce((n, f) => n + f.totalCost, 0);
  const missingLiters = fuel.length - withLiters.length;
  const totalCost = chargingCost + fuelCost;

  if (vehicles === null) return <div className="p-6 md:p-8 text-sm text-slate-400">{t("Loading…")}</div>;

  const tabs: { id: Tab; label: string }[] = meta ? [
    { id: "overview", label: t("Overview") },
    ...(meta.charging ? [{ id: "charging" as Tab, label: `⚡ ${t("Charging")}` }] : []),
    ...(meta.fuel ? [{ id: "fuel" as Tab, label: `⛽ ${t("Refuels")}` }] : []),
    { id: "odometer", label: `🛣️ ${t("Odometer")}` },
  ] : [];

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t("vehicles.title")}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t("Charging, fuel and km for each vehicle — and what it all costs you")}</p>
        </div>
        <button onClick={() => setShowNew((s) => !s)} className={ghostCls}>+ {t("New vehicle")}</button>
      </div>

      {/* New vehicle */}
      {(showNew || vehicles.length === 0) && (
        <form onSubmit={createVehicle} className={`${cardCls} p-5 space-y-4`}>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{vehicles.length === 0 ? t("Add your first vehicle") : t("New vehicle")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="veh-name" className={labelCls}>{t("Name")}</label>
              <input id="veh-name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} required placeholder={t("e.g. Tesla Model 3")} className={`${inputCls} w-full`} />
            </div>
            <div>
              <label htmlFor="veh-energy" className={labelCls}>{t("Type")}</label>
              <select id="veh-energy" value={newEnergy} onChange={(e) => setNewEnergy(e.target.value as Energy)} className={`${inputCls} w-full`}>
                {ENERGIES.map((en) => <option key={en} value={en}>{ENERGY_META[en].icon} {t(ENERGY_META[en].label)}</option>)}
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={creating || !newName.trim()} className={btnCls}>{creating ? t("Creating…") : t("Create")}</button>
            {vehicles.length > 0 && <button type="button" onClick={() => setShowNew(false)} className={ghostCls}>{t("Cancel")}</button>}
          </div>
        </form>
      )}

      {notice && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${notice.ok
          ? "border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400"
          : "border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400"}`}>{notice.text}</div>
      )}

      {active && meta && (
        <>
          {/* Vehicle picker */}
          {vehicles.length > 1 && (
            <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-1 w-fit max-w-full overflow-x-auto">
              {vehicles.map((v) => (
                <button key={v.id} onClick={() => setActiveId(v.id)}
                  className={`px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${v.id === activeId ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"}`}>
                  {ENERGY_META[v.energy].icon} {v.name}
                </button>
              ))}
            </div>
          )}

          {/* Section tabs */}
          <div role="tablist" className="m-tabs flex gap-4 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
            {tabs.map((tb) => (
              <button key={tb.id} role="tab" aria-selected={tab === tb.id} onClick={() => setTab(tb.id)}
                className={`pb-2 -mb-px text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${tab === tb.id ? "border-emerald-500 text-slate-800 dark:text-slate-100" : "border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"}`}>
                {tb.label}
              </button>
            ))}
          </div>

          {loading && <p className="text-xs text-slate-400">{t("Loading…")}</p>}

          {/* ── Overview ── */}
          {tab === "overview" && (
            <div className="space-y-6">
              {/* All registered vehicles, by type and in alphabetical order */}
              <div className={`${cardCls} p-4`}>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">{t("Your vehicles")} · {vehicles.length}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {ENERGIES.filter((en) => vehicles.some((v) => v.energy === en)).map((en) => (
                    <div key={en}>
                      <p className="text-xs font-medium text-slate-500 mb-1.5">{ENERGY_META[en].icon} {t(ENERGY_META[en].label)}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {vehicles.filter((v) => v.energy === en).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })).map((v) => (
                          <button key={v.id} onClick={() => setActiveId(v.id)}
                            className={`px-3 py-1.5 rounded-full text-sm transition-colors ${v.id === activeId ? "bg-emerald-500 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"}`}>
                            {v.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label={t("Total cost")} value={eur(totalCost)} accent
                  sub={meta.charging && meta.fuel ? `⚡ ${eur(chargingCost)} · ⛽ ${eur(fuelCost)}` : undefined} />
                <Stat label={t("Km driven")} value={kmTotal ? km(kmTotal) : "—"} sub={lastKm !== null ? t("Odometer: {km}", { km: km(lastKm) }) : t("Add odometer readings")} />
                <Stat label={t("Cost per km")} value={kmTotal ? eur(totalCost / kmTotal) : "—"} sub={kmTotal ? t("{n} € per 100 km", { n: num((totalCost / kmTotal) * 100) }) : undefined} />
                <Stat label={t("Consumption")}
                  value={kmTotal ? [
                    meta.charging && active.totalKwh ? `${num((active.totalKwh / kmTotal) * 100, 1)} kWh` : null,
                    meta.fuel && litersSum && !missingLiters ? `${num((litersSum / kmTotal) * 100, 1)} L` : null,
                  ].filter(Boolean).join(" · ") || "—" : "—"}
                  sub={meta.fuel && missingLiters ? t("{n} refuels without liters", { n: missingLiters }) : kmTotal ? t("per 100 km (average)") : undefined} />
              </div>

              <SpendingChart data={chartData} />

              {/* Post a month of charging as an expense */}
              {postMonth && (() => {
                const m = months.find(([k]) => k === postMonth)?.[1];
                const amount = Math.round((m?.kwh ?? 0) * unitPrice * 100) / 100;
                return (
                  <div className={`${cardCls} p-5 space-y-4 border-emerald-300 dark:border-emerald-800`}>
                    <div>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {t(posted[postMonth] ? "Update expense for {month}" : "Add {month} as an expense", { month: monthLabel(postMonth) })}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">{t("{kwh} × {price}/kWh = {amount}", { kwh: kwh(m?.kwh ?? 0), price: eur(unitPrice), amount: eur(amount) })}</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="post-cat" className={labelCls}>{t("Category")}</label>
                        <select id="post-cat" value={postCategory} onChange={(e) => setPostCategory(e.target.value)} className={`${inputCls} w-full`}>
                          <option value={NEW_CATEGORY}>+ {t("New category:")} {t("EV charging")}</option>
                          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="post-wallet" className={labelCls}>{t("Account")}</label>
                        <select id="post-wallet" value={postWallet} onChange={(e) => setPostWallet(e.target.value)} className={`${inputCls} w-full`}>
                          {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="post-date" className={labelCls}>{t("Date")}</label>
                        <input id="post-date" type="date" value={postDate} onChange={(e) => setPostDate(e.target.value)}
                          min={toDateInput(monthBounds(postMonth).from)} max={toDateInput(new Date(monthBounds(postMonth).to.getTime() - 86400_000))}
                          className={`${inputCls} w-full`} />
                      </div>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <button onClick={submitPost} disabled={posting || !(amount > 0)} className={btnCls}>
                        {posting ? t("Saving…") : t(posted[postMonth] ? "Update expense to {amount}" : "Create expense of {amount}", { amount: eur(amount) })}
                      </button>
                      <button onClick={() => setPostMonth(null)} className={ghostCls}>{t("Cancel")}</button>
                    </div>
                  </div>
                );
              })()}

              {/* By month — also the table view of the chart */}
              {months.length > 0 && (
                <div className={`${cardCls} overflow-hidden`}>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-4 py-3 border-b border-slate-100 dark:border-slate-800">{t("By month")}</p>
                  <div className="overflow-x-auto">
                    <table className="m-cards w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wider">
                        <tr>
                          <th className="px-4 py-2 text-left font-semibold">{t("Month")}</th>
                          <th className="px-4 py-2 text-right font-semibold">km</th>
                          {meta.charging && <th className="px-4 py-2 text-right font-semibold">{t("Energy")}</th>}
                          {meta.charging && <th className="px-4 py-2 text-right font-semibold">{t("Charging")}</th>}
                          {meta.fuel && <th className="px-4 py-2 text-right font-semibold">{t("Fuel")}</th>}
                          <th className="px-4 py-2 text-right font-semibold">{t("Total")}</th>
                          <th className="px-4 py-2 text-right font-semibold">€/km</th>
                          {meta.charging && <th className="px-4 py-2 text-right font-semibold">{t("Expense")}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {months.map(([k, m]) => {
                          const charge = Math.round(m.kwh * unitPrice * 100) / 100;
                          const tot = charge + m.fuelCost;
                          const kmM = kmMonths.get(k) ?? 0;
                          return (
                            <tr key={k} className="border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                              <td className="m-full m-title px-4 py-2.5 capitalize">{monthLabel(k)}</td>
                              <td data-label={t("Total")} className="m-only px-4 py-2.5 text-right tabular-nums font-semibold">{eur(tot)}</td>
                              <td data-label="km" className="px-4 py-2.5 text-right tabular-nums">{kmM ? num(kmM, 0) : "—"}</td>
                              {meta.charging && <td data-label={t("Energy")} className="px-4 py-2.5 text-right tabular-nums">{m.kwh ? kwh(m.kwh) : "—"}</td>}
                              {meta.charging && <td data-label={t("Charging")} className="px-4 py-2.5 text-right tabular-nums">{charge ? eur(charge) : "—"}</td>}
                              {meta.fuel && <td data-label={t("Fuel")} className="px-4 py-2.5 text-right tabular-nums">{m.fuelCost ? eur(m.fuelCost) : "—"}</td>}
                              <td data-label={t("Total")} className="m-hide px-4 py-2.5 text-right tabular-nums font-semibold">{eur(tot)}</td>
                              <td data-label="€/km" className="px-4 py-2.5 text-right tabular-nums text-slate-500">{kmM && tot ? eur(tot / kmM) : "—"}</td>
                              {meta.charging && (
                                <td data-label={t("Expense")} className="m-full px-4 py-2.5 text-right whitespace-nowrap">
                                  {posted[k] ? (
                                    <span className="inline-flex items-center gap-2">
                                      <span className="text-xs text-emerald-600 dark:text-emerald-400" title={t("Already in your transactions")}>✓ {eur(posted[k].amount)}</span>
                                      {Math.abs(posted[k].amount - charge) >= 0.01 && <button onClick={() => openPost(k)} className="text-xs text-amber-600 hover:underline">{t("Update")}</button>}
                                      <IconButton kind="delete" label={t("Delete")} onClick={() => void removePosted(k)} />
                                    </span>
                                  ) : charge > 0 ? (
                                    <button onClick={() => openPost(k)} disabled={!(unitPrice > 0)} title={unitPrice > 0 ? undefined : t("Set the price per kWh first.")}
                                      className="text-xs font-medium text-emerald-600 hover:underline disabled:text-slate-400 disabled:no-underline">+ {t("Add as expense")}</button>
                                  ) : <span className="text-xs text-slate-300">—</span>}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {meta.fuel && <p className="px-4 py-2 text-xs text-slate-400 border-t border-slate-100 dark:border-slate-800">{t("Refuels are added to your expenses when you save them.")}</p>}
                </div>
              )}

              {/* Vehicle settings */}
              <div className={`${cardCls} p-5 flex flex-col sm:flex-row gap-4 sm:items-end`}>
                <div>
                  <label htmlFor="veh-type" className={labelCls}>{t("Type")}</label>
                  <select id="veh-type" value={active.energy} onChange={(e) => void patchVehicle({ energy: e.target.value })} className={inputCls}>
                    {ENERGIES.map((en) => <option key={en} value={en}>{ENERGY_META[en].icon} {t(ENERGY_META[en].label)}</option>)}
                  </select>
                </div>
                <div className="flex-1" />
                <button onClick={deleteVehicle} className="text-xs text-red-500 hover:underline self-start sm:self-end">{t("Delete vehicle")}</button>
              </div>
            </div>
          )}

          {/* ── Charging ── */}
          {tab === "charging" && meta.charging && (
            <div className="space-y-4">
              <div className={`${cardCls} p-5 flex flex-col lg:flex-row gap-5 lg:items-end`}>
                <div className="flex-1">
                  <label htmlFor="kwh-price" className={labelCls}>{t("Price per kWh (€) for {name}", { name: active.name })}</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input id="kwh-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void savePrice(); }} className={`${inputCls} w-32`} />
                    <button onClick={savePrice} disabled={savingPrice || price === String(active.kwhPrice)} className={btnCls}>{savingPrice ? t("Saving…") : t("Save")}</button>
                    {priceMsg && <span className="text-xs text-slate-500">{priceMsg}</span>}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{t("Costs below are calculated with this price.")}</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button onClick={() => setShowManualCharge((v) => !v)} className={ghostCls}>+ {t("Add charging")}</button>
                  <button onClick={() => fileRef.current?.click()} disabled={parsing || importing} className={btnCls}>
                    {parsing ? t("Reading file…") : `📥 ${t("Import charger file (.xlsx)")}`}
                  </button>
                  <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
                </div>
              </div>

              {showManualCharge && (
                <div className={`${cardCls} p-5 space-y-3`}>
                  <div>
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">⚡ {t("Add charging")}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{t("For charges outside your charger's export — e.g. at work or a public station.")}</p>
                  </div>
                  <ManualChargeForm vehicle={active} onCancel={() => setShowManualCharge(false)}
                    onSaved={(msg) => { setShowManualCharge(false); setNotice({ ok: true, text: msg }); void refresh(); }} />
                </div>
              )}

              {preview && (
                <div className={`${cardCls} p-5 space-y-3 border-emerald-300 dark:border-emerald-800`}>
                  <div>
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("Import preview")} · <span className="font-normal text-slate-500">{preview.fileName}</span></p>
                    <p className="text-xs text-slate-400 mt-0.5">{preview.source}{preview.deviceId ? ` · ${t("Device")} ${preview.deviceId}` : ""}{preview.owner ? ` · ${preview.owner}` : ""}</p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <Stat label={t("Sessions")} value={String(preview.sessions.length)} />
                    <Stat label={t("Period")} value={`${new Date(preview.sessions[0].startAt).toLocaleDateString(intlLocale())} – ${new Date(preview.sessions[preview.sessions.length - 1].startAt).toLocaleDateString(intlLocale())}`} />
                    <Stat label={t("Energy")} value={kwh(preview.sessions.reduce((n, s) => n + s.energyKwh, 0))} />
                    <Stat label={t("Estimated cost")} value={eur(preview.sessions.reduce((n, s) => n + s.energyKwh, 0) * unitPrice)} accent />
                  </div>
                  {(preview.skippedEmpty > 0 || preview.skippedInvalid > 0) && (
                    <p className="text-xs text-slate-500">{t("Ignored: {empty} sessions with 0 kWh (cancelled or still charging), {invalid} unreadable rows.", { empty: preview.skippedEmpty, invalid: preview.skippedInvalid })}</p>
                  )}
                  <p className="text-xs text-slate-400">{t("Times in the file are UTC{offset}; they are shown in your local time.", { offset: preview.utcOffsetMin >= 0 ? `+${preview.utcOffsetMin / 60}` : String(preview.utcOffsetMin / 60) })}</p>
                  <div className="flex gap-2">
                    <button onClick={confirmImport} disabled={importing} className={btnCls}>{importing ? t("Importing…") : t("Import {n} sessions into {name}", { n: preview.sessions.length, name: active.name })}</button>
                    <button onClick={() => setPreview(null)} className={ghostCls}>{t("Cancel")}</button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label={t("Sessions")} value={String(active.sessions)} />
                <Stat label={t("Energy")} value={kwh(active.totalKwh)} />
                <Stat label={t("Charging time")} value={hm(active.totalMinutes)} />
                <Stat label={t("Charging cost")} value={eur(chargingCost)} accent />
              </div>

              <div className={`${cardCls} overflow-hidden`}>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-4 py-3 border-b border-slate-100 dark:border-slate-800">{t("Charging sessions")}</p>
                <BulkBar t={t} total={sessions.length} selectedCount={sessionSel.selected.size} busy={deletingSessions}
                  onDeleteSelected={() => void deleteSessions([...sessionSel.selected])} onDeleteAll={() => void deleteSessions("all")} onClear={sessionSel.clear} />
                {sessions.length === 0 ? (
                  <p className="px-4 py-10 text-sm text-slate-400 text-center">{t("No charging sessions yet — import your charger's .xlsx export.")}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="m-cards w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wider">
                        <tr>
                          <th className="pl-4 pr-1 py-2 w-8">
                            <input type="checkbox" className={checkboxCls} aria-label={t("Select all")} checked={sessionSel.allSelected}
                              ref={(el) => { if (el) el.indeterminate = sessionSel.someSelected; }} onChange={sessionSel.toggleAll} />
                          </th>
                          <th className="px-4 py-2 text-left font-semibold">{t("Start")}</th>
                          <th className="px-4 py-2 text-left font-semibold">{t("End")}</th>
                          <th className="px-4 py-2 text-right font-semibold">{t("Duration")}</th>
                          <th className="px-4 py-2 text-right font-semibold">{t("Energy")}</th>
                          <th className="px-4 py-2 text-right font-semibold">{t("Cost")}</th>
                          <th className="px-2 py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {sessions.map((s) => (
                          <tr key={s.id} className={`border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300 ${sessionSel.selected.has(s.id) ? "bg-emerald-50/60 dark:bg-emerald-950/20" : ""}`}>
                            <td className="m-select pl-4 pr-1 py-1">
                              <input type="checkbox" className={checkboxCls} aria-label={t("Select")} checked={sessionSel.selected.has(s.id)} onChange={() => sessionSel.toggle(s.id)} />
                            </td>
                            <td data-label={t("Start")} className="px-4 py-2.5 whitespace-nowrap">{dateTime(s.startAt)}</td>
                            <td data-label={t("Cost")} className="m-only px-4 py-2.5 text-right tabular-nums font-semibold">{eur(s.energyKwh * unitPrice)}</td>
                            <td data-label={t("End")} className="m-hide px-4 py-2.5 whitespace-nowrap text-slate-500">{s.endAt ? dateTime(s.endAt) : "—"}</td>
                            <td data-label={t("Duration")} className="px-4 py-2.5 text-right tabular-nums">{hm(s.durationMin)}</td>
                            <td data-label={t("Energy")} className="px-4 py-2.5 text-right tabular-nums">{kwh(s.energyKwh)}</td>
                            <td data-label={t("Cost")} className="m-hide px-4 py-2.5 text-right tabular-nums font-medium">{eur(s.energyKwh * unitPrice)}</td>
                            <td className="m-actions px-2 py-1 text-right">
                              <IconButton kind="delete" label={t("Delete")} onClick={() => void deleteSession(s.id)} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Fuel ── */}
          {tab === "fuel" && meta.fuel && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label={t("Refuels")} value={String(fuel.length)} sub={missingLiters ? t("{n} refuels without liters", { n: missingLiters }) : undefined} />
                <Stat label={t("Liters")} value={liters(litersSum)} />
                <Stat label={t("Average price")} value={litersSum ? `${eur(costWithLiters / litersSum)}/L` : "—"} />
                <Stat label={t("Fuel cost")} value={eur(fuelCost)} accent />
              </div>
              <FuelPanel vehicle={active} entries={fuel} categories={categories} wallets={wallets} lastKm={lastKm}
                onChanged={refresh} onCategoryCreated={(c) => setCategories((cs) => [...cs, c])} />
            </div>
          )}

          {/* ── Odometer ── */}
          {tab === "odometer" && <OdometerPanel vehicle={active} readings={readings} lastKm={lastKm} onChanged={refresh} />}
        </>
      )}
    </div>
  );
}
