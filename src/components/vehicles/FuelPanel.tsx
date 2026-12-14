"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { categoryFits } from "@/lib/categories";
import { useI18n } from "@/components/I18nProvider";
import { readReceiptFile } from "@/lib/vehicles/receiptOcr";
import {
  btnCls, BulkBar, bulkDelete, cardCls, checkboxCls, dateInputToIso, dateOnly, eur, ghostCls, IconButton, inputCls, labelCls, liters, num,
  toDateInput, useSelection,
  type Category, type FuelEntry, type Vehicle, type Wallet,
 ActionCard, ListTitle } from "./shared";

import { confirmDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
const FUEL_CATEGORY_RE = /combust|fuel|gas[oó]l|gasolin|diesel|gpl|lpg|ve[ií]cul|vehic|carro|auto|transport/i;
const NEW_CATEGORY = "__new__";
interface Candidate { id: string; amount: number; date: string; description: string | null; wallet: string | null }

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
  const pdfRef = useRef<HTMLInputElement>(null);
  const [ocrPct, setOcrPct] = useState<number | null>(null); // photo OCR progress (0..100)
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

  // link refuels that already exist in Transactions
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkCat, setLinkCat] = useState("");
  const [linkFrom, setLinkFrom] = useState("");
  const [linkTo, setLinkTo] = useState("");
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [linking, setLinking] = useState(false);

  // fill in liters/km of an existing refuel (by hand or from the receipt photo)
  const completePhotoRef = useRef<HTMLInputElement>(null);
  const completePdfRef = useRef<HTMLInputElement>(null);
  const [completing, setCompleting] = useState<FuelEntry | null>(null);
  const [cLit, setCLit] = useState("");
  const [cOdo, setCOdo] = useState("");
  const [cStation, setCStation] = useState("");
  const [cScanning, setCScanning] = useState(false);
  const [cSaving, setCSaving] = useState(false);
  const [cFromReceipt, setCFromReceipt] = useState(false); // liters filled from a receipt, awaiting confirmation
  const [cMsg, setCMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // bulk delete
  const sel = useSelection(useMemo(() => entries.map((e) => e.id), [entries]));
  const [bulkBusy, setBulkBusy] = useState(false);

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
    if (pdfRef.current) pdfRef.current.value = "";
    if (!file) return;
    if (!open) { reset(); setOpen(true); }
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
        let cat = categoryId;
        if (cat === NEW_CATEGORY) {
          const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: t("Fuel"), direction: "EXPENSE" }) });
          const c = await res.json().catch(() => null);
          if (res.ok && c?.id) { cat = c.id; onCategoryCreated(c); }
          else {
            const all: Category[] = await fetch("/api/category").then((r) => r.json()).catch(() => []);
            const found = all.find((x) => categoryFits(x, "EXPENSE") && x.name.toLowerCase() === t("Fuel").toLowerCase());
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

  // ── link from Transactions ──
  async function loadCandidates(cat = linkCat, from = linkFrom, to = linkTo) {
    if (!cat) { setCandidates([]); return; }
    setCandidates(null);
    const q = new URLSearchParams({ categoryId: cat, ...(from ? { from } : {}), ...(to ? { to } : {}) });
    const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel/link?${q}`);
    const list: Candidate[] = res.ok ? await res.json() : [];
    setCandidates(list);
    setPicked(new Set(list.map((c) => c.id)));
  }

  function openLink() {
    const guess = categories.find((c) => FUEL_CATEGORY_RE.test(c.name))?.id ?? categories[0]?.id ?? "";
    setLinkCat(guess); setLinkFrom(""); setLinkTo(""); setMsg(null); setLinkOpen(true); setOpen(false);
    void loadCandidates(guess, "", "");
  }

  async function linkSelected() {
    if (!picked.size) return;
    setLinking(true); setMsg(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel/link`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionIds: [...picked] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setLinkOpen(false);
      setMsg({ ok: true, text: t("{n} refuels imported from Transactions. Add the liters (or a receipt photo) to each one to get consumption and price per liter.", { n: data.linked }) });
      await onChanged();
    } finally { setLinking(false); }
  }

  // ── complete a refuel ──
  function openComplete(entry: FuelEntry) {
    setCompleting(entry); setCLit(entry.liters !== null ? String(entry.liters) : ""); setCOdo(entry.odometerKm !== null ? String(entry.odometerKm) : "");
    setCStation(entry.station ?? ""); setCMsg(null); setCFromReceipt(false);
  }

  async function scanForEntry(file: File | undefined) {
    if (completePhotoRef.current) completePhotoRef.current.value = "";
    if (completePdfRef.current) completePdfRef.current.value = "";
    if (!file || !completing) return;
    setCScanning(true); setCMsg(null); setOcrPct(null);
    try {
      const result = await readReceiptFile(file, (p) => setOcrPct(Math.round(p * 100)));
      if (!result.ok) { setCMsg({ ok: false, text: t(result.error) }); return; }
      const data = result.data;
      if (data.liters) { setCLit(String(data.liters)); setCFromReceipt(true); }
      if (data.station && !cStation) setCStation(data.station);
      // The receipt should match the transaction it completes
      const mismatch = data.totalCost !== null && Math.abs(data.totalCost - completing.totalCost) > Math.max(0.05, completing.totalCost * 0.01);
      setCMsg(mismatch
        ? { ok: false, text: t("The receipt total ({receipt}) doesn't match this refuel ({entry}). Is it the right receipt?", { receipt: eur(data.totalCost ?? 0), entry: eur(completing.totalCost) }) }
        : data.liters ? { ok: true, text: t("Read from the receipt — check the values before saving.") } : { ok: false, text: t("Read from the receipt — please fill in: {list}.", { list: t("liters") }) });
    } finally { setCScanning(false); setOcrPct(null); }
  }

  async function saveComplete(e: React.FormEvent) {
    e.preventDefault();
    if (!completing) return;
    setCSaving(true); setCMsg(null);
    try {
      const res = await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel?entryId=${encodeURIComponent(completing.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liters: cLit, odometerKm: cOdo.trim() ? Number(cOdo.replace(/\D/g, "")) : null, station: cStation }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setCMsg({ ok: false, text: t(data.error ?? "Unknown error") }); return; }
      setCompleting(null);
      await onChanged();
    } finally { setCSaving(false); }
  }

  async function remove(entry: FuelEntry) {
    const q = entry.source === "transaction"
      ? t("Remove this refuel from the vehicle? The transaction stays in Transactions.")
      : entry.transactionId ? t("Delete this refuel and its expense transaction?") : t("Delete this refuel?");
    if (!(await confirmDialog(q))) return;
    await fetch(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel?entryId=${encodeURIComponent(entry.id)}`, { method: "DELETE" });
    await onChanged();
  }

  async function removeMany(target: string[] | "all") {
    const list = target === "all" ? entries : entries.filter((e) => target.includes(e.id));
    const withOwnExpense = list.filter((e) => e.transactionId && e.source !== "transaction").length;
    const q = withOwnExpense
      ? t("Delete {n} refuels? {m} expense transactions created with them are deleted too; refuels linked from Transactions keep their transaction.", { n: list.length, m: withOwnExpense })
      : t("Delete {n} refuels? Linked transactions stay in Transactions.", { n: list.length });
    if (!(await confirmDialog(q))) return;
    setBulkBusy(true); setMsg(null);
    try {
      const err = await bulkDelete(`/api/vehicles/${encodeURIComponent(vehicle.id)}/fuel`, target);
      setMsg(err ? { ok: false, text: t(err) } : { ok: true, text: t("{n} refuels deleted.", { n: list.length }) });
      sel.clear();
      await onChanged();
    } finally { setBulkBusy(false); }
  }

  const odoLow = lastKm !== null && odo.trim() !== "" && Number(odo.replace(/\D/g, "")) < lastKm;

  return (
    <div className="space-y-3">
      <ActionCard icon="⛽" title={t("Refuels")} description={t("Type it in, import the PDF invoice or take a photo of the receipt — values are filled in for you to check.")}>
          <button onClick={() => photoRef.current?.click()} disabled={scanning} className={btnCls}>
            {scanning ? (ocrPct !== null ? t("Reading receipt… {p}%", { p: ocrPct }) : t("Reading receipt…")) : <><Icon name="camera" className="mr-1.5 -mt-0.5" />{t("Scan receipt")}</>}
          </button>
          <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void scan(e.target.files?.[0])} />
          <button onClick={() => pdfRef.current?.click()} disabled={scanning} className={ghostCls}>📄 {t("Import invoice (PDF)")}</button>
          <input ref={pdfRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void scan(e.target.files?.[0])} />
          <button onClick={openLink} className={ghostCls}>🔗 {t("Import from Transactions")}</button>
          <button onClick={openForm} className={ghostCls}>+ {t("Add refuel")}</button>
      </ActionCard>

      {msg && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${msg.ok
          ? "border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400"
          : "border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400"}`}>{msg.text}</div>
      )}

      {linkOpen && (
        <div className={`${cardCls} p-5 space-y-4 border-emerald-300 dark:border-emerald-800`}>
          <div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("Import refuels from Transactions")}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("Expenses you already have are linked to this vehicle — they are not duplicated or changed. Then add the liters by hand or with the receipt photo.")}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="link-cat" className={labelCls}>{t("Category")}</label>
              <select id="link-cat" value={linkCat} onChange={(e) => { setLinkCat(e.target.value); void loadCandidates(e.target.value); }} className={`${inputCls} w-full`}>
                {categories.length === 0 && <option value="">—</option>}
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="link-from" className={labelCls}>{t("From")}</label>
              <input id="link-from" type="date" value={linkFrom} onChange={(e) => { setLinkFrom(e.target.value); void loadCandidates(linkCat, e.target.value, linkTo); }} className={`${inputCls} w-full`} />
            </div>
            <div>
              <label htmlFor="link-to" className={labelCls}>{t("To")}</label>
              <input id="link-to" type="date" value={linkTo} onChange={(e) => { setLinkTo(e.target.value); void loadCandidates(linkCat, linkFrom, e.target.value); }} className={`${inputCls} w-full`} />
            </div>
          </div>

          {candidates === null ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p>
          ) : candidates.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("No expenses to import in this category (already linked ones are hidden).")}</p>
          ) : (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 max-h-72 overflow-y-auto">
              <div className="flex items-center justify-between px-3 py-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900">
                <span>{t("{n} of {total} selected", { n: picked.size, total: candidates.length })}</span>
                <span className="flex gap-3">
                  <button type="button" onClick={() => setPicked(new Set(candidates.map((c) => c.id)))} className="text-emerald-700 dark:text-emerald-400 hover:underline">{t("Select all")}</button>
                  <button type="button" onClick={() => setPicked(new Set())} className="hover:underline">{t("None")}</button>
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {candidates.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <input type="checkbox" checked={picked.has(c.id)} className="rounded text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500"
                        onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n; })} />
                      <span className="w-24 shrink-0 text-slate-500 dark:text-slate-400">{dateOnly(c.date)}</span>
                      <span className="flex-1 min-w-0 truncate text-slate-700 dark:text-slate-200">{c.description || "—"}{c.wallet && <span className="text-slate-500 dark:text-slate-400"> · {c.wallet}</span>}</span>
                      <span className="tabular-nums font-medium text-slate-700 dark:text-slate-200">{eur(c.amount)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex gap-2">
            <button onClick={linkSelected} disabled={linking || picked.size === 0} className={btnCls}>
              {linking ? t("Importing…") : t("Import {n} refuels", { n: picked.size })}
            </button>
            <button onClick={() => setLinkOpen(false)} className={ghostCls}>{t("Cancel")}</button>
          </div>
        </div>
      )}

      {open && (
        <form onSubmit={save} className={`${cardCls} p-5 space-y-4 border-emerald-300 dark:border-emerald-800`}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="fuel-date" className={labelCls}>{t("Date")}</label>
              <input id="fuel-date" type="date" required value={date} max={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-full ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
            </div>
            <div>
              <label htmlFor="fuel-l" className={labelCls}>{t("Liters")}</label>
              <input id="fuel-l" inputMode="decimal" required value={lit} onChange={(e) => setLit(e.target.value)} placeholder="42,5" className={`${inputCls} w-full ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
            </div>
            <div>
              <label htmlFor="fuel-total" className={labelCls}>{t("Total paid (€)")}</label>
              <input id="fuel-total" inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} placeholder="71,80" className={`${inputCls} w-full ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
              {perLiter !== null && <p className={`text-xs mt-1 ${perLiter < 0.5 || perLiter > 4 ? "text-amber-600" : "text-slate-500 dark:text-slate-400"}`}>{eur(perLiter)}/L</p>}
            </div>
            <div>
              <label htmlFor="fuel-odo" className={labelCls}>{t("Odometer (km)")} <span className="font-normal text-slate-500 dark:text-slate-400">{t("(optional)")}</span></label>
              <input id="fuel-odo" inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value)} placeholder={lastKm !== null ? String(lastKm) : "125000"} className={`${inputCls} w-full`} />
              {odoLow && <p className="text-xs mt-1 text-amber-600">{t("Lower than the last reading ({km}).", { km: num(lastKm!, 0) })}</p>}
            </div>
            <div className="col-span-2">
              <label htmlFor="fuel-station" className={labelCls}>{t("Station")} <span className="font-normal text-slate-500 dark:text-slate-400">{t("(optional)")}</span></label>
              <input id="fuel-station" value={station} maxLength={80} onChange={(e) => setStation(e.target.value)} placeholder="Galp, BP, Repsol…" className={`${inputCls} w-full ${fromReceipt ? "ring-2 ring-amber-400" : ""}`} />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={addExpense} onChange={(e) => setAddExpense(e.target.checked)} className="rounded text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500" />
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
            <button type="submit" disabled={saving || scanning} className={btnCls}>{saving ? t("Saving…") : fromReceipt ? `✓ ${t("Confirm and save")}` : t("Save refuel")}</button>
            <button type="button" onClick={() => setOpen(false)} className={ghostCls}>{t("Cancel")}</button>
          </div>
        </form>
      )}

      <div className={`${cardCls} overflow-hidden`}>
        <ListTitle>{t("Refuels")}</ListTitle>
        <BulkBar t={t} total={entries.length} selectedCount={sel.selected.size} busy={bulkBusy}
          onDeleteSelected={() => void removeMany([...sel.selected])} onDeleteAll={() => void removeMany("all")} onClear={sel.clear} />
        {entries.length === 0 ? (
          <p className="px-4 py-10 text-sm text-slate-500 dark:text-slate-400 text-center">{t("No refuels yet.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="m-cards w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="pl-4 pr-1 py-2 w-8">
                    <input type="checkbox" className={checkboxCls} aria-label={t("Select all")} checked={sel.allSelected}
                      ref={(el) => { if (el) el.indeterminate = sel.someSelected; }} onChange={sel.toggleAll} />
                  </th>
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
                  <Fragment key={f.id}>
                  <tr className={`border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300 ${sel.selected.has(f.id) ? "bg-emerald-50/60 dark:bg-emerald-950/20" : ""}`}>
                    <td className="m-select pl-4 pr-1 py-1">
                      <input type="checkbox" className={checkboxCls} aria-label={t("Select")} checked={sel.selected.has(f.id)} onChange={() => sel.toggle(f.id)} />
                    </td>
                    <td className="m-title px-4 py-2.5 whitespace-nowrap">
                      {dateOnly(f.date)}
                      {f.source === "receipt" && <span title={t("Read from a receipt")} className="ml-1 text-slate-500 dark:text-slate-400"><Icon name="camera" size={13} className="-mt-0.5" /></span>}
                      {f.source === "transaction" && <span title={t("Linked from Transactions")} className="ml-1">🔗</span>}
                    </td>
                    <td data-label={t("Total")} className="m-only px-4 py-2.5 text-right tabular-nums font-semibold">
                      {eur(f.totalCost)}{f.transactionId && <span title={t("Already in your transactions")} className="ml-1 text-emerald-700 dark:text-emerald-400">✓</span>}
                    </td>
                    <td className="m-full px-4 py-2.5 text-slate-500 dark:text-slate-400 max-w-48 truncate" title={f.description ?? undefined}>{f.station ?? f.description ?? "—"}</td>
                    <td data-label={t("Liters")} className="px-4 py-2.5 text-right tabular-nums">
                      {f.liters !== null ? liters(f.liters) : (
                        <button onClick={() => openComplete(f)} className="text-xs font-medium text-amber-600 hover:underline">{t("Add liters")}</button>
                      )}
                    </td>
                    <td data-label="€/L" className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">{f.liters ? eur(f.totalCost / f.liters) : "—"}</td>
                    <td className="m-hide px-4 py-2.5 text-right tabular-nums font-medium">
                      {eur(f.totalCost)}{f.transactionId && <span title={t("Already in your transactions")} className="ml-1 text-emerald-700 dark:text-emerald-400">✓</span>}
                    </td>
                    <td data-label="km" className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">{f.odometerKm !== null ? num(f.odometerKm, 0) : "—"}</td>
                    <td className="m-actions px-2 py-1 text-right whitespace-nowrap">
                      <IconButton kind="edit" label={t("Edit")} onClick={() => openComplete(f)} />
                      <IconButton kind="delete" label={t("Delete")} onClick={() => void remove(f)} />
                    </td>
                  </tr>
                  {completing?.id === f.id && (
                    <tr className="bg-slate-50 dark:bg-slate-800/40">
                      <td colSpan={8} className="px-4 py-3">
                        <form onSubmit={saveComplete} className="space-y-3">
                          <p className="text-xs text-slate-500 dark:text-slate-400">{t("Refuel of {date} · {amount}", { date: dateOnly(f.date), amount: eur(f.totalCost) })}</p>
                          <div className="flex items-end gap-2 flex-wrap">
                            <div>
                              <label htmlFor="c-lit" className={labelCls}>{t("Liters")}</label>
                              <input id="c-lit" inputMode="decimal" required autoFocus value={cLit} onChange={(e) => setCLit(e.target.value)} placeholder="42,5" className={`${inputCls} w-28 ${cFromReceipt ? "ring-2 ring-amber-400" : ""}`} />
                            </div>
                            <div>
                              <label htmlFor="c-odo" className={labelCls}>{t("Odometer (km)")}</label>
                              <input id="c-odo" inputMode="numeric" value={cOdo} onChange={(e) => setCOdo(e.target.value)} placeholder={lastKm !== null ? String(lastKm) : ""} className={`${inputCls} w-32`} />
                            </div>
                            <div>
                              <label htmlFor="c-station" className={labelCls}>{t("Station")}</label>
                              <input id="c-station" value={cStation} maxLength={80} onChange={(e) => setCStation(e.target.value)} className={`${inputCls} w-40`} />
                            </div>
                            {Number(cLit.replace(",", ".")) > 0 && <span className="text-xs text-slate-500 dark:text-slate-400 pb-2.5">{eur(f.totalCost / Number(cLit.replace(",", ".")))}/L</span>}
                          </div>
                          {cMsg && <p className={`text-xs ${cMsg.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-600"}`}>{cMsg.text}</p>}
                          <div className="flex gap-2 flex-wrap">
                            <button type="submit" disabled={cSaving || cScanning} className={btnCls}>{cSaving ? t("Saving…") : cFromReceipt ? `✓ ${t("Confirm and save")}` : t("Save")}</button>
                            <button type="button" onClick={() => completePhotoRef.current?.click()} disabled={cScanning} className={ghostCls}>
                              {cScanning ? (ocrPct !== null ? t("Reading receipt… {p}%", { p: ocrPct }) : t("Reading receipt…")) : <><Icon name="camera" className="mr-1.5 -mt-0.5" />{t("Receipt photo")}</>}
                            </button>
                            <input ref={completePhotoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void scanForEntry(e.target.files?.[0])} />
                            <button type="button" onClick={() => completePdfRef.current?.click()} disabled={cScanning} className={ghostCls}>📄 {t("Invoice (PDF)")}</button>
                            <input ref={completePdfRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void scanForEntry(e.target.files?.[0])} />
                            <button type="button" onClick={() => setCompleting(null)} className={ghostCls}>{t("Cancel")}</button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
