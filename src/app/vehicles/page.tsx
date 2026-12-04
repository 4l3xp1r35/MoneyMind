"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { readXlsxGrid, XlsxError } from "@/lib/xlsx/readXlsx";
import { ChargingImportError, parseChargingExport, type ChargingExport } from "@/lib/vehicles/chargingImport";

interface Vehicle { id: string; name: string; kwhPrice: number; sessions: number; totalKwh: number; totalMinutes: number }
interface Posted { month: string; transactionId: string; amount: number; energyKwh: number; categoryId: string; walletId: string | null; occurredAt: string }
interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" }
interface Wallet { id: string; name: string; icon: string; isDefault: boolean }

/** Categories that probably fit EV charging, in PT and EN. */
const CHARGING_CATEGORY_RE = /carreg|charg|el[eé]tric|electric|energ|combust|fuel|ve[ií]cul|vehic|carro|auto|transport/i;
const NEW_CATEGORY = "__new__";

interface Session { id: string; startAt: string; endAt: string | null; durationMin: number; energyKwh: number; cardNo: string | null; source: string }

const eur = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(n);
const kwh = (n: number) => `${new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 2 }).format(n)} kWh`;
const dateTime = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
const monthKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthLabel = (key: string) => { const [y, m] = key.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString(intlLocale(), { month: "long", year: "numeric" }); };

const cardCls = "bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm";
const inputCls = "px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
const btnCls = "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white transition-colors disabled:opacity-50";
const ghostCls = "px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50";

export default function VehiclesPage() {
  const { t } = useI18n();
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [activeId, setActiveId] = useState("");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  // new vehicle
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [creating, setCreating] = useState(false);

  // price editing
  const [price, setPrice] = useState("");
  const [savingPrice, setSavingPrice] = useState(false);
  const [priceMsg, setPriceMsg] = useState<string | null>(null);

  // import
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);
  const [preview, setPreview] = useState<(ChargingExport & { fileName: string }) | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // monthly expenses
  const [posted, setPosted] = useState<Record<string, Posted>>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [postMonth, setPostMonth] = useState<string | null>(null);
  const [postCategory, setPostCategory] = useState("");
  const [postWallet, setPostWallet] = useState("");
  const [postDate, setPostDate] = useState("");
  const [posting, setPosting] = useState(false);

  const active = vehicles?.find((v) => v.id === activeId) ?? null;
  const unitPrice = active?.kwhPrice ?? 0;

  const loadVehicles = useCallback(async () => {
    const res = await fetch("/api/vehicles");
    const list: Vehicle[] = res.ok ? await res.json() : [];
    setVehicles(list);
    setActiveId((cur) => (list.some((v) => v.id === cur) ? cur : list[0]?.id ?? ""));
  }, []);

  const loadSessions = useCallback(async (id: string) => {
    if (!id) { setSessions([]); return; }
    setLoadingSessions(true);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(id)}/charging`);
      setSessions(res.ok ? await res.json() : []);
    } finally { setLoadingSessions(false); }
  }, []);

  const loadPosted = useCallback(async (id: string) => {
    if (!id) { setPosted({}); return; }
    const res = await fetch(`/api/vehicles/${encodeURIComponent(id)}/expenses`);
    const list: Posted[] = res.ok ? await res.json() : [];
    setPosted(Object.fromEntries(list.map((p) => [p.month, p])));
  }, []);

  useEffect(() => { void loadVehicles(); }, [loadVehicles]);
  useEffect(() => {
    fetch("/api/category").then((r) => (r.ok ? r.json() : [])).then((c: Category[]) => setCategories(c.filter((x) => x.direction === "EXPENSE"))).catch(() => {});
    fetch("/api/wallets").then((r) => (r.ok ? r.json() : { wallets: [] })).then((d: { wallets: Wallet[] }) => setWallets(d.wallets ?? [])).catch(() => {});
  }, []);
  useEffect(() => { void loadPosted(activeId); setPostMonth(null); }, [activeId, loadPosted]);
  useEffect(() => { void loadSessions(activeId); setPreview(null); setNotice(null); }, [activeId, loadSessions]);
  useEffect(() => { setPrice(active ? String(active.kwhPrice) : ""); setPriceMsg(null); }, [active?.id, active?.kwhPrice]); // eslint-disable-line react-hooks/exhaustive-deps

  async function createVehicle(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true); setNotice(null);
    try {
      const res = await fetch("/api/vehicles", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName, kwhPrice: newPrice || 0 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setNotice({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setShowNew(false); setNewName(""); setNewPrice("");
      await loadVehicles();
      setActiveId(data.id);
    } finally { setCreating(false); }
  }

  async function savePrice() {
    if (!active) return;
    setSavingPrice(true); setPriceMsg(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(active.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kwhPrice: price }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPriceMsg(t(data.error ?? "Unknown error")); return; }
      setVehicles((vs) => vs?.map((v) => (v.id === active.id ? { ...v, kwhPrice: data.kwhPrice } : v)) ?? vs);
      setPriceMsg(t("Saved"));
    } finally { setSavingPrice(false); }
  }

  async function deleteVehicle() {
    if (!active || !confirm(t("Delete {name} and all its charging sessions?", { name: active.name }))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(active.id)}`, { method: "DELETE" });
    await loadVehicles();
  }

  async function deleteSession(id: string) {
    if (!active) return;
    await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/charging?sessionId=${encodeURIComponent(id)}`, { method: "DELETE" });
    await Promise.all([loadSessions(active.id), loadVehicles()]);
  }

  async function handleFile(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setNotice(null); setPreview(null);
    if (!/\.xlsx$/i.test(file.name)) { setNotice({ ok: false, text: t("Choose an .xlsx file exported from your charger.") }); return; }
    setParsing(true);
    try {
      const grid = await readXlsxGrid(file);
      const parsed = parseChargingExport(grid);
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
      await Promise.all([loadSessions(active.id), loadVehicles()]);
    } finally { setImporting(false); }
  }

  /** Local calendar bounds of "YYYY-MM", as ISO strings for the API. */
  const monthBounds = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) };
  };
  const toDateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  function openPost(key: string) {
    const existing = posted[key];
    const guess = categories.find((c) => CHARGING_CATEGORY_RE.test(c.name));
    setPostCategory(existing?.categoryId ?? guess?.id ?? NEW_CATEGORY);
    setPostWallet(existing?.walletId ?? wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? "");
    const { to } = monthBounds(key);
    const last = new Date(Math.min(to.getTime() - 86400_000, Date.now()));
    setPostDate(existing ? toDateInput(new Date(existing.occurredAt)) : toDateInput(last));
    setPostMonth(key);
    setNotice(null);
  }

  async function submitPost() {
    if (!active || !postMonth) return;
    setPosting(true); setNotice(null);
    try {
      let categoryId = postCategory;
      if (categoryId === NEW_CATEGORY) {
        const res = await fetch("/api/category", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: t("EV charging"), direction: "EXPENSE" }),
        });
        const cat = await res.json().catch(() => null);
        if (res.ok && cat?.id) { categoryId = cat.id; setCategories((c) => [...c, cat]); }
        else {
          // Already exists (409): reuse it
          const all: Category[] = await fetch("/api/category").then((r) => r.json()).catch(() => []);
          const found = all.find((c) => c.direction === "EXPENSE" && c.name.toLowerCase() === t("EV charging").toLowerCase());
          if (!found) { setNotice({ ok: false, text: t("Failed to create category — name may already exist.") }); return; }
          categoryId = found.id;
        }
      }
      const { from, to } = monthBounds(postMonth);
      const [y, m, d] = postDate.split("-").map(Number);
      const when = postDate ? new Date(y, m - 1, d, 12, 0) : null;
      const res = await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/expenses`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: postMonth, from: from.toISOString(), to: to.toISOString(),
          categoryId, walletId: postWallet || undefined,
          occurredAt: when && !isNaN(when.getTime()) ? when.toISOString() : undefined,
          description: t("EV charging · {name} · {month}", { name: active.name, month: monthLabel(postMonth) }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setNotice({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setNotice({ ok: true, text: t(data.updated ? "Expense updated: {amount}" : "Expense created: {amount}", { amount: eur(data.amount) }) });
      setPostMonth(null);
      await loadPosted(active.id);
    } finally { setPosting(false); }
  }

  async function removePosted(key: string) {
    if (!active || !confirm(t("Delete the expense transaction for {month}?", { month: monthLabel(key) }))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(active.id)}/expenses?month=${encodeURIComponent(key)}`, { method: "DELETE" });
    await loadPosted(active.id);
  }

  const months = useMemo(() => {
    const map = new Map<string, { sessions: number; kwh: number; minutes: number }>();
    for (const s of sessions) {
      const k = monthKey(s.startAt);
      const m = map.get(k) ?? { sessions: 0, kwh: 0, minutes: 0 };
      m.sessions++; m.kwh += s.energyKwh; m.minutes += s.durationMin;
      map.set(k, m);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [sessions]);

  const previewKwh = preview?.sessions.reduce((n, s) => n + s.energyKwh, 0) ?? 0;

  if (vehicles === null) return <div className="p-6 md:p-8 text-sm text-slate-400">{t("Loading…")}</div>;

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t("vehicles.title")}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t("Import your charger's sessions and see how much charging costs you")}</p>
        </div>
        <button onClick={() => setShowNew((s) => !s)} className={ghostCls}>+ {t("New vehicle")}</button>
      </div>

      {/* New vehicle */}
      {(showNew || vehicles.length === 0) && (
        <form onSubmit={createVehicle} className={`${cardCls} p-5 space-y-4`}>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {vehicles.length === 0 ? t("Add your first vehicle") : t("New vehicle")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="veh-name" className="block text-xs font-medium text-slate-500 mb-1">{t("Name")}</label>
              <input id="veh-name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} required
                placeholder={t("e.g. Tesla Model 3")} className={`${inputCls} w-full`} />
            </div>
            <div>
              <label htmlFor="veh-price" className="block text-xs font-medium text-slate-500 mb-1">{t("Price per kWh (€)")}</label>
              <input id="veh-price" inputMode="decimal" value={newPrice} onChange={(e) => setNewPrice(e.target.value)}
                placeholder="0.18" className={`${inputCls} w-full`} />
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
          : "border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400"}`}>
          {notice.text}
        </div>
      )}

      {active && (
        <>
          {/* Vehicle tabs */}
          {vehicles.length > 1 && (
            <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-1 w-fit max-w-full overflow-x-auto">
              {vehicles.map((v) => (
                <button key={v.id} onClick={() => setActiveId(v.id)}
                  className={`px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${v.id === activeId ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"}`}>
                  🚗 {v.name}
                </button>
              ))}
            </div>
          )}

          {/* Price + import */}
          <div className={`${cardCls} p-5 flex flex-col lg:flex-row gap-5 lg:items-end`}>
            <div className="flex-1">
              <label htmlFor="kwh-price" className="block text-xs font-medium text-slate-500 mb-1">
                {t("Price per kWh (€) for {name}", { name: active.name })}
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                <input id="kwh-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") void savePrice(); }} className={`${inputCls} w-32`} />
                <button onClick={savePrice} disabled={savingPrice || price === String(active.kwhPrice)} className={btnCls}>
                  {savingPrice ? t("Saving…") : t("Save")}
                </button>
                {priceMsg && <span className="text-xs text-slate-500">{priceMsg}</span>}
              </div>
              <p className="text-xs text-slate-400 mt-1">{t("Costs below are calculated with this price.")}</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={() => fileRef.current?.click()} disabled={parsing || importing} className={btnCls}>
                {parsing ? t("Reading file…") : `📥 ${t("Import charger file (.xlsx)")}`}
              </button>
              <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
            </div>
          </div>

          {/* Import preview */}
          {preview && (
            <div className={`${cardCls} p-5 space-y-3 border-emerald-300 dark:border-emerald-800`}>
              <div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("Import preview")} · <span className="font-normal text-slate-500">{preview.fileName}</span></p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {preview.source}{preview.deviceId ? ` · ${t("Device")} ${preview.deviceId}` : ""}{preview.owner ? ` · ${preview.owner}` : ""}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Stat label={t("Sessions")} value={String(preview.sessions.length)} />
                <Stat label={t("Period")} value={`${new Date(preview.sessions[0].startAt).toLocaleDateString(intlLocale())} – ${new Date(preview.sessions[preview.sessions.length - 1].startAt).toLocaleDateString(intlLocale())}`} />
                <Stat label={t("Energy")} value={kwh(previewKwh)} />
                <Stat label={t("Estimated cost")} value={eur(previewKwh * unitPrice)} accent />
              </div>
              {(preview.skippedEmpty > 0 || preview.skippedInvalid > 0) && (
                <p className="text-xs text-slate-500">
                  {t("Ignored: {empty} sessions with 0 kWh (cancelled or still charging), {invalid} unreadable rows.", { empty: preview.skippedEmpty, invalid: preview.skippedInvalid })}
                </p>
              )}
              <p className="text-xs text-slate-400">{t("Times in the file are UTC{offset}; they are shown in your local time.", { offset: preview.utcOffsetMin >= 0 ? `+${preview.utcOffsetMin / 60}` : String(preview.utcOffsetMin / 60) })}</p>
              <div className="flex gap-2">
                <button onClick={confirmImport} disabled={importing} className={btnCls}>
                  {importing ? t("Importing…") : t("Import {n} sessions into {name}", { n: preview.sessions.length, name: active.name })}
                </button>
                <button onClick={() => setPreview(null)} className={ghostCls}>{t("Cancel")}</button>
              </div>
            </div>
          )}

          {/* Totals */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label={t("Sessions")} value={String(active.sessions)} />
            <Stat label={t("Energy")} value={kwh(active.totalKwh)} />
            <Stat label={t("Charging time")} value={hm(active.totalMinutes)} />
            <Stat label={t("Total cost")} value={eur(active.totalKwh * unitPrice)} accent />
          </div>

          {/* Post a month as an expense */}
          {postMonth && (() => {
            const m = months.find(([k]) => k === postMonth)?.[1];
            const amount = Math.round((m?.kwh ?? 0) * unitPrice * 100) / 100;
            return (
              <div className={`${cardCls} p-5 space-y-4 border-emerald-300 dark:border-emerald-800`}>
                <div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    {t(posted[postMonth] ? "Update expense for {month}" : "Add {month} as an expense", { month: monthLabel(postMonth) })}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {t("{kwh} × {price}/kWh = {amount}", { kwh: kwh(m?.kwh ?? 0), price: eur(unitPrice), amount: eur(amount) })}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="post-cat" className="block text-xs font-medium text-slate-500 mb-1">{t("Category")}</label>
                    <select id="post-cat" value={postCategory} onChange={(e) => setPostCategory(e.target.value)} className={`${inputCls} w-full`}>
                      <option value={NEW_CATEGORY}>+ {t("New category:")} {t("EV charging")}</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="post-wallet" className="block text-xs font-medium text-slate-500 mb-1">{t("Account")}</label>
                    <select id="post-wallet" value={postWallet} onChange={(e) => setPostWallet(e.target.value)} className={`${inputCls} w-full`}>
                      {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="post-date" className="block text-xs font-medium text-slate-500 mb-1">{t("Date")}</label>
                    <input id="post-date" type="date" value={postDate} onChange={(e) => setPostDate(e.target.value)}
                      min={toDateInput(monthBounds(postMonth).from)}
                      max={toDateInput(new Date(monthBounds(postMonth).to.getTime() - 86400_000))}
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

          {/* By month */}
          {months.length > 0 && (
            <div className={`${cardCls} overflow-hidden`}>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-4 py-3 border-b border-slate-100 dark:border-slate-800">{t("By month")}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-2 text-left font-semibold">{t("Month")}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t("Sessions")}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t("Energy")}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t("Charging time")}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t("Cost")}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t("Expense")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map(([k, m]) => (
                      <tr key={k} className="border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                        <td className="px-4 py-2.5 capitalize">{monthLabel(k)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{m.sessions}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{kwh(m.kwh)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{hm(m.minutes)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{eur(m.kwh * unitPrice)}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {posted[k] ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="text-xs text-emerald-600 dark:text-emerald-400" title={t("Already in your transactions")}>✓ {eur(posted[k].amount)}</span>
                              {Math.abs(posted[k].amount - Math.round(m.kwh * unitPrice * 100) / 100) >= 0.01 && (
                                <button onClick={() => openPost(k)} className="text-xs text-amber-600 hover:underline">{t("Update")}</button>
                              )}
                              <button onClick={() => removePosted(k)} title={t("Delete")} aria-label={t("Delete")} className="text-xs text-slate-400 hover:text-red-500">✕</button>
                            </span>
                          ) : (
                            <button onClick={() => openPost(k)} disabled={!(unitPrice > 0)}
                              title={unitPrice > 0 ? undefined : t("Set the price per kWh first.")}
                              className="text-xs font-medium text-emerald-600 hover:underline disabled:text-slate-400 disabled:no-underline">
                              + {t("Add as expense")}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sessions */}
          <div className={`${cardCls} overflow-hidden`}>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-4 py-3 border-b border-slate-100 dark:border-slate-800">{t("Charging sessions")}</p>
            {loadingSessions ? (
              <p className="px-4 py-8 text-sm text-slate-400 text-center">{t("Loading…")}</p>
            ) : sessions.length === 0 ? (
              <p className="px-4 py-10 text-sm text-slate-400 text-center">{t("No charging sessions yet — import your charger's .xlsx export.")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wider">
                    <tr>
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
                      <tr key={s.id} className="group border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                        <td className="px-4 py-2.5 whitespace-nowrap">{dateTime(s.startAt)}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{s.endAt ? dateTime(s.endAt) : "—"}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{hm(s.durationMin)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{kwh(s.energyKwh)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-medium">{eur(s.energyKwh * unitPrice)}</td>
                        <td className="px-2 py-2.5 text-right">
                          <button onClick={() => deleteSession(s.id)} title={t("Delete")} aria-label={t("Delete")}
                            className="p-1 text-slate-400 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity">✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button onClick={deleteVehicle} className="text-xs text-red-500 hover:underline">{t("Delete vehicle")}</button>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3">
      <p className="text-xs text-slate-500 uppercase tracking-wide font-medium mb-0.5">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${accent ? "text-emerald-600 dark:text-emerald-400" : "text-slate-800 dark:text-slate-100"}`}>{value}</p>
    </div>
  );
}
