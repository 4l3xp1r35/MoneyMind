"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { IconButton } from "@/components/vehicles/shared";
import { useShoppingList } from "@/components/shopping/useShoppingList";
import { itemTotal, storeName, type ShoppingInput, type ShoppingItem } from "@/lib/shopping";

const eur = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR" }).format(n);
const inputCls = "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
const labelCls = "block text-xs font-medium text-slate-500 mb-1";
const cardCls = "bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm";

/** Add / edit form. `onSubmit` returns an error message or null. */
function ItemForm({ initial, submitLabel, onSubmit, onCancel, stores = [], defaultStore = "" }: {
  initial?: ShoppingItem; submitLabel: string; stores?: string[]; defaultStore?: string;
  onSubmit: (input: ShoppingInput) => Promise<string | null>; onCancel?: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial?.name ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [price, setPrice] = useState(initial?.price != null ? String(initial.price) : "");
  const [qty, setQty] = useState(String(initial?.quantity ?? 1));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [store, setStore] = useState(initial?.store ?? defaultStore);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const err = await onSubmit({
        name, url: url.trim() || null, price: price.trim() ? Number(price.replace(",", ".")) : null,
        quantity: Math.max(1, Number(qty) || 1), notes: notes.trim() || null, store: store.trim() || null,
      });
      if (err) { setError(t(err)); return; }
      // Keep the store: several items in a row usually go to the same one
      if (!initial) { setName(""); setUrl(""); setPrice(""); setQty("1"); setNotes(""); }
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-[2fr_3fr] gap-3">
        <div>
          <label htmlFor={`sh-name-${initial?.id ?? "new"}`} className={labelCls}>{t("What do you want to buy?")}</label>
          <input id={`sh-name-${initial?.id ?? "new"}`} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={t("e.g. Running shoes")} className={inputCls} autoFocus={!!initial} />
        </div>
        <div>
          <label htmlFor={`sh-url-${initial?.id ?? "new"}`} className={labelCls}>{t("Store or cart link (optional)")}</label>
          <input id={`sh-url-${initial?.id ?? "new"}`} type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2048} value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…" className={inputCls} />
        </div>
      </div>
      <div>
        <label htmlFor={`sh-store-${initial?.id ?? "new"}`} className={labelCls}>{t("Store or list (optional)")}</label>
        <input id={`sh-store-${initial?.id ?? "new"}`} list="shopping-stores" maxLength={60} value={store} onChange={(e) => setStore(e.target.value)}
          placeholder={t("e.g. Continente, IKEA, New house")} className={inputCls} />
        <datalist id="shopping-stores">{stores.map((st) => <option key={st} value={st} />)}</datalist>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-[8rem_6rem_1fr] gap-3">
        <div>
          <label htmlFor={`sh-price-${initial?.id ?? "new"}`} className={labelCls}>{t("Price (€, optional)")}</label>
          <input id={`sh-price-${initial?.id ?? "new"}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="49,99" className={inputCls} />
        </div>
        <div>
          <label htmlFor={`sh-qty-${initial?.id ?? "new"}`} className={labelCls}>{t("Quantity")}</label>
          <input id={`sh-qty-${initial?.id ?? "new"}`} type="number" min={1} max={999} value={qty} onChange={(e) => setQty(e.target.value)} className={inputCls} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor={`sh-notes-${initial?.id ?? "new"}`} className={labelCls}>{t("Notes (optional)")}</label>
          <input id={`sh-notes-${initial?.id ?? "new"}`} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Size, colour, model…")} className={inputCls} />
        </div>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || !name.trim()} className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white disabled:opacity-50">
          {saving ? t("Saving…") : submitLabel}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>}
      </div>
    </form>
  );
}

function StoreLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow"
      className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50">
      🛒 <span className="truncate">{storeName(url)}</span> <span aria-hidden>↗</span>
    </a>
  );
}

export default function ShoppingPage() {
  const { t } = useI18n();
  const { items, pending, bought, error, add, update, remove, clearBought } = useShoppingList();
  const [editing, setEditing] = useState<string | null>(null);
  const [showBought, setShowBought] = useState(false);
  const [storeFilter, setStoreFilter] = useState<string | null>(null); // null = all, "" = without store

  const stores = [...new Set((items ?? []).map((i) => i.store).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b));
  const inFilter = (i: ShoppingItem) => storeFilter === null || (i.store ?? "") === storeFilter;
  const shownPending = pending.filter(inFilter);
  // Group the list by store (items without one last)
  const storeGroups = [...new Set(shownPending.map((i) => i.store ?? ""))]
    .sort((a, b) => Number(a === "") - Number(b === "") || a.localeCompare(b))
    .map((st) => ({ store: st, items: shownPending.filter((i) => (i.store ?? "") === st) }));
  const pendingTotal = shownPending.reduce((s, i) => s + itemTotal(i), 0);
  const withoutPrice = shownPending.filter((i) => i.price === null).length;

  function row(i: ShoppingItem) {
    if (editing === i.id) return (
      <li key={i.id} className="px-4 py-4 bg-slate-50 dark:bg-slate-800/40">
        <ItemForm initial={i} stores={stores} submitLabel={t("Save")} onCancel={() => setEditing(null)}
          onSubmit={async (input) => { const err = await update(i.id, input); if (!err) setEditing(null); return err; }} />
      </li>
    );
    return (
      <li key={i.id} className="flex items-start gap-3 px-4 py-3">
        <input type="checkbox" checked={i.bought} onChange={(e) => void update(i.id, { bought: e.target.checked })}
          aria-label={i.bought ? t("Mark as not bought") : t("Mark as bought")}
          className="mt-1 w-5 h-5 rounded accent-emerald-500 cursor-pointer shrink-0" />
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold ${i.bought ? "line-through text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>
            {i.name}{i.quantity > 1 && <span className="ml-1.5 text-xs font-medium text-slate-400">×{i.quantity}</span>}
          </p>
          {i.notes && <p className="text-xs text-slate-500 mt-0.5">{i.notes}</p>}
          {i.bought && i.store && <p className="text-xs text-slate-400 mt-0.5">🏪 {i.store}</p>}
          {i.url && <div className="mt-1.5"><StoreLink url={i.url} /></div>}
        </div>
        <div className="text-right shrink-0">
          {i.price !== null ? (
            <>
              <p className={`text-sm font-semibold tabular-nums ${i.bought ? "text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>{eur(itemTotal(i))}</p>
              {i.quantity > 1 && <p className="text-xs text-slate-400 tabular-nums">{i.quantity} × {eur(i.price)}</p>}
            </>
          ) : <p className="text-xs text-slate-400">—</p>}
        </div>
        <div className="flex shrink-0 -my-1">
          {!i.bought && <IconButton kind="edit" label={t("Edit")} onClick={() => setEditing(i.id)} />}
          <IconButton kind="delete" label={t("Delete")} onClick={() => { if (confirm(t("Delete \"{name}\" from the list?", { name: i.name }))) void remove(i.id); }} />
        </div>
      </li>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t("nav.shopping")}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t("Things you plan to buy — with the store or cart link, if you have one.")}</p>
      </div>

      <div className={`${cardCls} p-5`}>
        <ItemForm stores={stores} defaultStore={storeFilter ?? ""} submitLabel={`+ ${t("Add to list")}`} onSubmit={add} />
      </div>

      {error && <p className="text-sm text-red-500">{t(error)}</p>}

      {items === null ? (
        <p className="text-sm text-slate-400">{t("Loading…")}</p>
      ) : (
        <>
          <div className={`${cardCls} overflow-hidden`}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("To buy")} <span className="text-slate-400 font-normal">({shownPending.length})</span></p>
              {pendingTotal > 0 && (
                <p className="text-sm text-slate-500">
                  {t("Estimated")}: <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">{eur(pendingTotal)}</span>
                  {withoutPrice > 0 && <span className="text-xs text-slate-400"> · {t("{n} without price", { n: withoutPrice })}</span>}
                </p>
              )}
            </div>
            {stores.length > 0 && (
              <div className="flex gap-1.5 flex-wrap px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                {[{ id: null as string | null, label: t("All") }, ...stores.map((st) => ({ id: st as string | null, label: `🏪 ${st}` })), { id: "", label: t("No store") }].map((f) => {
                  const n = f.id === null ? pending.length : pending.filter((i) => (i.store ?? "") === f.id).length;
                  if (f.id === "" && n === 0) return null;
                  return (
                    <button key={f.id ?? "all"} onClick={() => setStoreFilter(f.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors ${storeFilter === f.id ? "bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100" : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                      {f.label} <span className="opacity-60">{n}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {shownPending.length === 0 ? (
              <p className="px-4 py-10 text-sm text-slate-400 text-center">{t("Nothing on the list. Add the first item above.")}</p>
            ) : storeGroups.length === 1 && !storeGroups[0].store ? (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">{shownPending.map(row)}</ul>
            ) : (
              storeGroups.map((g) => (
                <div key={g.store || "none"}>
                  <div className="flex items-center justify-between px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-y border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{g.store ? `🏪 ${g.store}` : t("No store")}</p>
                    {g.items.some((i) => i.price !== null) && <p className="text-xs text-slate-500 tabular-nums">{eur(g.items.reduce((s, i) => s + itemTotal(i), 0))}</p>}
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">{g.items.map(row)}</ul>
                </div>
              ))
            )}
          </div>

          {bought.length > 0 && (
            <div className={`${cardCls} overflow-hidden`}>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <button onClick={() => setShowBought((v) => !v)} className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {showBought ? "▾" : "▸"} {t("Bought")} <span className="text-slate-400 font-normal">({bought.length})</span>
                </button>
                <button onClick={() => { if (confirm(t("Remove the {n} bought items from the list?", { n: bought.length }))) void clearBought(); }}
                  className="text-sm text-red-500 hover:underline">{t("Clear bought")}</button>
              </div>
              {showBought && <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">{bought.map(row)}</ul>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
