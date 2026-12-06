"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import MobileNav, { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";
import Sheet, { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import { useShoppingList } from "@/components/shopping/useShoppingList";
import { itemTotal, storeName, type ShoppingItem } from "@/lib/shopping";

const eur = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR" }).format(n);

/** Add (item = null) or edit an item in a bottom sheet. */
function ItemSheet({ item, onClose, onSave, onDelete, stores, defaultStore }: {
  item: ShoppingItem | null; onClose: () => void; stores: string[]; defaultStore: string;
  onSave: (input: { name: string; url: string | null; price: number | null; quantity: number; notes: string | null; store: string | null }) => Promise<string | null>;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(item?.name ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [price, setPrice] = useState(item?.price != null ? String(item.price).replace(".", ",") : "");
  const [qty, setQty] = useState(item?.quantity ?? 1);
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [store, setStore] = useState(item?.store ?? defaultStore);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const err = await onSave({
        name, url: url.trim() || null, price: price.trim() ? Number(price.replace(",", ".")) : null, quantity: qty, notes: notes.trim() || null, store: store.trim() || null,
      });
      if (err) setError(t(err)); else onClose();
    } finally { setSaving(false); }
  }

  async function paste() {
    try { const v = await navigator.clipboard.readText(); if (v) setUrl(v.trim()); } catch { /* clipboard blocked */ }
  }

  return (
    <Sheet onClose={onClose} title={item ? t("Edit item") : `🛒 ${t("Add to list")}`}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="m-sh-name" className={sheetLabelCls}>{t("What do you want to buy?")}</label>
          <input id="m-sh-name" required maxLength={120} autoFocus={!item} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={t("e.g. Running shoes")} className={`${sheetInputCls} text-lg`} />
        </div>
        <div>
          <label htmlFor="m-sh-store" className={sheetLabelCls}>{t("Store or list (optional)")}</label>
          <input id="m-sh-store" maxLength={60} value={store} onChange={(e) => setStore(e.target.value)} placeholder={t("e.g. Continente, IKEA, New house")} className={sheetInputCls} />
          {stores.length > 0 && (
            <div className="flex gap-2 overflow-x-auto -mx-5 px-5 pt-2 no-scrollbar">
              {stores.map((st) => (
                <button key={st} type="button" onClick={() => setStore(store === st ? "" : st)}
                  className={`shrink-0 h-10 px-4 rounded-xl text-sm font-semibold ${store === st ? "bg-emerald-500 text-white" : "bg-slate-800 text-slate-300 active:bg-slate-700"}`}>🏪 {st}</button>
              ))}
            </div>
          )}
        </div>
        <div>
          <label htmlFor="m-sh-url" className={sheetLabelCls}>{t("Store or cart link (optional)")}</label>
          <div className="flex gap-2">
            <input id="m-sh-url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2048} value={url}
              onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={sheetInputCls} />
            <button type="button" onClick={() => void paste()} className="shrink-0 px-4 rounded-xl bg-slate-800 text-slate-300 text-base font-semibold active:bg-slate-700">{t("Paste")}</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="m-sh-price" className={sheetLabelCls}>{t("Price (€, optional)")}</label>
            <input id="m-sh-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="49,99" className={`${sheetInputCls} tabular-nums`} />
          </div>
          <div>
            <span className={sheetLabelCls}>{t("Quantity")}</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={t("Less")} className="w-12 h-12 rounded-xl bg-slate-800 text-2xl font-bold text-slate-200 active:bg-slate-700">−</button>
              <span className="flex-1 text-center text-xl font-bold tabular-nums text-slate-100">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(999, q + 1))} aria-label={t("More")} className="w-12 h-12 rounded-xl bg-slate-800 text-2xl font-bold text-slate-200 active:bg-slate-700">+</button>
            </div>
          </div>
        </div>
        <div>
          <label htmlFor="m-sh-notes" className={sheetLabelCls}>{t("Notes (optional)")}</label>
          <input id="m-sh-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Size, colour, model…")} className={sheetInputCls} />
        </div>
        {error && <p className="text-base text-center text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !name.trim()} className="w-full py-4 rounded-2xl bg-emerald-500 text-white font-bold text-lg active:bg-emerald-600 disabled:opacity-50">
          {saving ? t("Saving…") : item ? t("Save") : t("Add to list")}
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className="w-full py-3 rounded-2xl text-red-400 text-base font-semibold active:bg-red-950/40">{t("Delete from list")}</button>
        )}
      </form>
    </Sheet>
  );
}

export default function MobileShoppingPage() {
  const { t } = useI18n();
  const { items, pending, bought, add, update, remove, clearBought } = useShoppingList();
  const [sheet, setSheet] = useState<null | "new" | ShoppingItem>(null);
  const [showBought, setShowBought] = useState(false);
  const [storeFilter, setStoreFilter] = useState<string | null>(null); // null = all, "" = without store
  const stores = [...new Set((items ?? []).map((i) => i.store).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));
  const shown = pending.filter((i) => storeFilter === null || (i.store ?? "") === storeFilter);
  const groupsByStore = [...new Set(shown.map((i) => i.store ?? ""))]
    .sort((a, b) => Number(a === "") - Number(b === "") || a.localeCompare(b))
    .map((st) => ({ store: st, items: shown.filter((i) => (i.store ?? "") === st) }));

  const total = pending.filter((i) => storeFilter === null || (i.store ?? "") === storeFilter).reduce((s, i) => s + itemTotal(i), 0);

  function row(i: ShoppingItem) {
    return (
      <div key={i.id} className="flex items-center gap-3 bg-slate-900 rounded-2xl pl-2 pr-4 py-2 min-h-[4.5rem]">
        <button onClick={() => void update(i.id, { bought: !i.bought })} aria-label={i.bought ? t("Mark as not bought") : t("Mark as bought")}
          className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl active:bg-slate-800">
          <span className={`w-7 h-7 rounded-full border-2 flex items-center justify-center ${i.bought ? "bg-emerald-500 border-emerald-500" : "border-slate-500"}`}>
            {i.bought && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
          </span>
        </button>
        <button onClick={() => setSheet(i)} className="flex-1 min-w-0 text-left py-1">
          <p className={`text-base font-semibold truncate ${i.bought ? "line-through text-slate-500" : "text-slate-100"}`}>
            {i.name}{i.quantity > 1 && <span className="ml-1.5 text-sm text-slate-500">×{i.quantity}</span>}
          </p>
          {i.notes && <p className="text-sm text-slate-500 truncate">{i.notes}</p>}
          {i.price !== null && <p className={`text-sm font-semibold tabular-nums ${i.bought ? "text-slate-600" : "text-slate-300"}`}>{eur(itemTotal(i))}</p>}
        </button>
        {i.url && (
          <a href={i.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("Open store link")}
            className="shrink-0 flex flex-col items-center justify-center gap-0.5 w-16 h-14 rounded-xl bg-indigo-950/60 text-indigo-300 active:bg-indigo-900/60">
            <span className="text-xl leading-none">🛒</span>
            <span className="text-[0.6875rem] font-semibold max-w-full truncate px-1">{storeName(i.url).split(".")[0]}</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col" style={{ paddingBottom: MOBILE_NAV_PADDING }}>
      <div className="bg-slate-900 px-5 pb-5" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}>
        <div className="flex items-center gap-2 mb-4">
          <span className="text-2xl">🛒</span>
          <h1 className="font-bold text-lg text-slate-100">{t("nav.shopping")}</h1>
        </div>
        <div className="bg-slate-800 rounded-2xl px-4 py-4">
          <p className="text-sm text-slate-400 mb-1">{t("To buy")}</p>
          <div className="flex items-end justify-between gap-3">
            <p className="text-3xl font-bold tabular-nums text-slate-100">{pending.length} <span className="text-base font-semibold text-slate-400">{t(pending.length === 1 ? "item" : "items")}</span></p>
            {total > 0 && (
              <p className="text-right">
                <span className="block text-xs text-slate-500">{t("Estimated")}</span>
                <span className="block text-xl font-bold tabular-nums text-emerald-400">{eur(total)}</span>
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 px-4 pt-4 space-y-2">
        {items === null ? (
          Array.from({ length: 3 }).map((_, k) => <div key={k} className="h-[4.5rem] rounded-2xl bg-slate-800 animate-pulse" />)
        ) : pending.length === 0 && bought.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-5xl mb-3">🛍️</p>
            <p className="text-base text-slate-400">{t("Your shopping list is empty")}</p>
            <p className="text-sm text-slate-600 mt-1">{t("Tap “Add” below to add the first item.")}</p>
          </div>
        ) : (
          <>
            {stores.length > 0 && (
              <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-2 no-scrollbar">
                {[{ id: null as string | null, label: t("All") }, ...stores.map((st) => ({ id: st as string | null, label: `🏪 ${st}` })), { id: "", label: t("No store") }].map((f) => {
                  const n = f.id === null ? pending.length : pending.filter((i) => (i.store ?? "") === f.id).length;
                  if (f.id === "" && n === 0) return null;
                  return (
                    <button key={f.id ?? "all"} onClick={() => setStoreFilter(f.id)}
                      className={`shrink-0 h-10 px-4 rounded-full text-sm font-semibold ${storeFilter === f.id ? "bg-slate-100 text-slate-900" : "bg-slate-800 text-slate-400 active:bg-slate-700"}`}>
                      {f.label} <span className="opacity-60">{n}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {groupsByStore.length === 1 && !groupsByStore[0].store
              ? shown.map(row)
              : groupsByStore.map((g) => (
                <div key={g.store || "none"} className="space-y-2">
                  <p className="pt-2 px-1 text-sm font-semibold uppercase tracking-wider text-slate-500 flex justify-between">
                    <span>{g.store ? `🏪 ${g.store}` : t("No store")}</span>
                    {g.items.some((i) => i.price !== null) && <span className="tabular-nums">{eur(g.items.reduce((s, i) => s + itemTotal(i), 0))}</span>}
                  </p>
                  {g.items.map(row)}
                </div>
              ))}
            {pending.length === 0 && <p className="text-center text-base text-slate-500 py-6">🎉 {t("Everything bought!")}</p>}
            {bought.length > 0 && (
              <div className="pt-4">
                <div className="flex items-center justify-between px-1 mb-2">
                  <button onClick={() => setShowBought((v) => !v)} className="h-11 text-sm font-semibold uppercase tracking-wider text-slate-500">
                    {showBought ? "▾" : "▸"} {t("Bought")} ({bought.length})
                  </button>
                  {showBought && (
                    <button onClick={() => { if (confirm(t("Remove the {n} bought items from the list?", { n: bought.length }))) void clearBought(); }}
                      className="h-11 px-3 text-sm font-semibold text-red-400">{t("Clear bought")}</button>
                  )}
                </div>
                {showBought && <div className="space-y-2">{bought.map(row)}</div>}
              </div>
            )}
          </>
        )}
      </div>

      <MobileNav>
        <button onClick={() => setSheet("new")} className="flex-1 py-4 rounded-2xl bg-emerald-500 text-white font-bold text-lg active:bg-emerald-600">
          + {t("Add")}
        </button>
      </MobileNav>

      {sheet && (
        <ItemSheet
          stores={stores}
          defaultStore={storeFilter ?? ""}
          item={sheet === "new" ? null : sheet}
          onClose={() => setSheet(null)}
          onSave={(input) => (sheet === "new" ? add(input) : update(sheet.id, input))}
          onDelete={sheet === "new" ? undefined : () => { if (confirm(t("Delete \"{name}\" from the list?", { name: sheet.name }))) { void remove(sheet.id); setSheet(null); } }}
        />
      )}
    </div>
  );
}
