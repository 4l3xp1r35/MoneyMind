"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { IconButton } from "@/components/vehicles/shared";
import { useShoppingList, useShoppingLists } from "@/components/shopping/useShoppingList";
import { LIST_ICONS, itemTotal, parseQuickItem, storeName, type ShoppingInput, type ShoppingItem, type ShoppingList } from "@/lib/shopping";
import { formatMoney } from "@/lib/money";

import { confirmDialog, noticeDialog } from "@/components/ConfirmDialog";
import InlineName from "@/components/shopping/InlineName";
import Icon from "@/components/Icon";
import LoadError from "@/components/ui/LoadError";
import VoiceListPanel, { MicIcon, VoiceAddButton } from "@/components/shopping/VoiceListPanel";
import type { VoiceItem } from "@/lib/voiceList";
const eur = (n: number) => formatMoney(n);
const inputCls = "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";
const cardCls = "bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm";

/** The open list lives in the address (?list=…) so a refresh or a shared link keeps it. */
function listFromUrl() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("list");
}

/** Edit form for an item's details (name, link, price, quantity, notes, list). */
function ItemForm({ initial, lists, onSubmit, onCancel }: {
  initial: ShoppingItem; lists: ShoppingList[];
  onSubmit: (input: ShoppingInput) => Promise<string | null>; onCancel: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial.name);
  const [url, setUrl] = useState(initial.url ?? "");
  const [price, setPrice] = useState(initial.price != null ? String(initial.price) : "");
  const [qty, setQty] = useState(String(initial.quantity));
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [listId, setListId] = useState(initial.listId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = initial.id;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const err = await onSubmit({
        name, url: url.trim() || null, price: price.trim() ? Number(price.replace(",", ".")) : null,
        quantity: Math.max(1, Number(qty) || 1), notes: notes.trim() || null, listId,
      });
      if (err) setError(t(err));
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-[2fr_3fr] gap-3">
        <div>
          <label htmlFor={`sh-name-${id}`} className={labelCls}>{t("Item")}</label>
          <input id={`sh-name-${id}`} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} autoFocus />
        </div>
        <div>
          <label htmlFor={`sh-url-${id}`} className={labelCls}>{t("Store or cart link (optional)")}</label>
          <input id={`sh-url-${id}`} type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2048} value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…" className={inputCls} />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-[8rem_6rem_1fr_12rem] gap-3">
        <div>
          <label htmlFor={`sh-price-${id}`} className={labelCls}>{t("Price (€, optional)")}</label>
          <input id={`sh-price-${id}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="49,99" className={inputCls} />
        </div>
        <div>
          <label htmlFor={`sh-qty-${id}`} className={labelCls}>{t("Quantity")}</label>
          <input id={`sh-qty-${id}`} type="number" min={1} max={999} value={qty} onChange={(e) => setQty(e.target.value)} className={inputCls} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor={`sh-notes-${id}`} className={labelCls}>{t("Notes (optional)")}</label>
          <textarea id={`sh-notes-${id}`} maxLength={500} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Size, colour, model… one per line")}
            className={`${inputCls} resize-y leading-snug`} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor={`sh-list-${id}`} className={labelCls}>{t("List")}</label>
          <select id={`sh-list-${id}`} value={listId} onChange={(e) => setListId(e.target.value)} className={inputCls}>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.icon} {l.name}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving || !name.trim()} className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">
          {saving ? t("Saving…") : t("Save")}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>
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

/** Name + icon of a new list (also used to rename one). */
function ListNameForm({ initial, submitLabel, onSubmit, onCancel, big }: {
  initial?: { name: string; icon: string }; submitLabel: string; big?: boolean;
  onSubmit: (name: string, icon: string) => Promise<string | null>; onCancel?: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial?.name ?? "");
  const [icon, setIcon] = useState(initial?.icon ?? LIST_ICONS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true); setError(null);
    try {
      const err = await onSubmit(name.trim(), icon);
      if (err) setError(t(err)); else if (!initial) setName("");
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {LIST_ICONS.map((ic) => (
          <button key={ic} type="button" onClick={() => setIcon(ic)} aria-label={ic} aria-pressed={icon === ic}
            className={`w-9 h-9 rounded-lg text-lg ${icon === ic ? "bg-emerald-100 dark:bg-emerald-900/50 ring-2 ring-emerald-500" : "hover:bg-slate-100 dark:hover:bg-slate-800"}`}>{ic}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus={!!initial || big}
          aria-label={t("List name")} placeholder={t("e.g. Continente, New house, Christmas presents")} className={`${inputCls} ${big ? "text-base py-2.5" : ""}`} />
        <button type="submit" disabled={saving || !name.trim()} className="shrink-0 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">
          {submitLabel}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="shrink-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>}
      </div>
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </form>
  );
}

/** One list opened: quick add on top, items to buy, bought ones folded at the bottom. */
function ListDetail({ list, lists, onRename, onDelete, onItemsChanged }: {
  list: ShoppingList; lists: ShoppingList[];
  onRename: (name: string, icon: string) => Promise<string | null>; onDelete: () => void; onItemsChanged: () => void;
}) {
  const { t } = useI18n();
  const { items, pending, bought, error, add, update, remove, clearBought } = useShoppingList(list.id, onItemsChanged);
  const [editing, setEditing] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [showBought, setShowBought] = useState(false);
  const [draft, setDraft] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const quickRef = useRef<HTMLInputElement>(null);

  async function addSpoken(spoken: VoiceItem[]) {
    setAddError(null);
    for (const it of spoken) {
      const err = await add(it);
      if (err) { setAddError(t(err)); return; }
    }
  }

  useEffect(() => { setEditing(null); setRenaming(false); setDraft(""); setAddError(null); quickRef.current?.focus(); }, [list.id]);

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const { name, quantity } = parseQuickItem(draft);
    if (!name) return;
    setDraft(""); setAddError(null);
    const err = await add({ name, quantity });
    if (err) { setAddError(t(err)); setDraft(draft); }
    quickRef.current?.focus();
  }

  const pendingTotal = pending.reduce((s, i) => s + itemTotal(i), 0);
  const withoutPrice = pending.filter((i) => i.price === null).length;

  function row(i: ShoppingItem) {
    if (editing === i.id) return (
      <li key={i.id} className="px-4 py-4 bg-slate-50 dark:bg-slate-800/40">
        <ItemForm initial={i} lists={lists} onCancel={() => setEditing(null)}
          onSubmit={async (input) => { const err = await update(i.id, input); if (!err) setEditing(null); return err; }} />
      </li>
    );
    return (
      <li key={i.id} className="group flex items-start gap-3 px-4 py-3">
        <input type="checkbox" checked={i.bought} onChange={(e) => void update(i.id, { bought: e.target.checked })}
          aria-label={i.bought ? t("Mark as not bought") : t("Mark as bought")}
          className="mt-1 w-5 h-5 rounded accent-emerald-500 cursor-pointer shrink-0" />
        <div className="flex-1 min-w-0">
          {/* Click the name to rename it right here; ✎ opens price, link and notes */}
          <InlineName value={i.name} disabled={i.bought} label={t("Rename “{name}”", { name: i.name })}
            className={`text-sm font-semibold ${i.bought ? "line-through text-slate-500" : "text-slate-800 dark:text-slate-100"}`}
            inputClassName="text-sm font-semibold text-slate-800 dark:text-slate-100"
            onSave={async (name) => { const err = await update(i.id, { name }); return err ? t(err) : null; }}>
            {i.quantity > 1 && <span className="ml-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">×{i.quantity}</span>}
          </InlineName>
          {i.notes && <button type="button" onClick={() => !i.bought && setEditing(i.id)} disabled={i.bought} className="block text-left text-xs text-slate-600 dark:text-slate-400 mt-0.5 whitespace-pre-line break-words">{i.notes}</button>}
        </div>
        {i.url && <div className="shrink-0"><StoreLink url={i.url} /></div>}
        <div className="text-right shrink-0 min-w-[4.5rem]">
          {i.price !== null ? (
            <>
              <p className={`text-sm font-semibold tabular-nums ${i.bought ? "text-slate-500" : "text-slate-800 dark:text-slate-100"}`}>{eur(itemTotal(i))}</p>
              {i.quantity > 1 && <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{i.quantity} × {eur(i.price)}</p>}
            </>
          ) : !i.bought && (
            <button type="button" onClick={() => setEditing(i.id)} className="text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-600">+ {t("price")}</button>
          )}
        </div>
        <div className="flex shrink-0 -my-1">
          {!i.bought && <IconButton kind="edit" label={t("Edit")} onClick={() => setEditing(i.id)} />}
          <IconButton kind="delete" label={t("Delete")} onClick={() => void remove(i.id)} />
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-4 min-w-0">
      <div className={`${cardCls} p-5`}>
        {renaming ? (
          <ListNameForm initial={list} submitLabel={t("Save")} onCancel={() => setRenaming(false)}
            onSubmit={async (name, icon) => { const err = await onRename(name, icon); if (!err) setRenaming(false); return err; }} />
        ) : (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2 min-w-0">
                <span aria-hidden>{list.icon}</span>
                <InlineName value={list.name} maxLength={60} label={t("Rename list")} className="text-xl font-semibold" inputClassName="text-xl font-semibold text-slate-800 dark:text-slate-100"
                  onSave={async (name) => { const err = await onRename(name, list.icon); return err ? t(err) : null; }} />
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {t("{n} to buy", { n: pending.length })}
                {pendingTotal > 0 && <> · {t("Estimated")}: <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{eur(pendingTotal)}</span></>}
                {pendingTotal > 0 && withoutPrice > 0 && <span className="text-xs text-slate-500 dark:text-slate-400"> · {t("{n} without price", { n: withoutPrice })}</span>}
              </p>
            </div>
            <div className="flex shrink-0">
              <IconButton kind="edit" label={t("Rename list")} onClick={() => setRenaming(true)} />
              <IconButton kind="delete" label={t("Delete list")} onClick={onDelete} />
            </div>
          </div>
        )}

        <form onSubmit={quickAdd} className="mt-4 flex gap-2">
          <input ref={quickRef} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={130}
            aria-label={t("Add an item")} placeholder={t("Type an item and press Enter…")}
            className={`${inputCls} text-base py-2.5`} />
          <VoiceAddButton onItems={(xs) => void addSpoken(xs)} onStatus={setVoiceStatus}
            className="shrink-0 w-11 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40" />
          <button type="submit" disabled={!draft.trim()} className="shrink-0 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">
            + {t("Add")}
          </button>
        </form>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{t("Tip: “Milk x2” adds two. Click a name to rename it, ✎ for price, link or notes.")}</p>
        {voiceStatus && <p className="text-sm text-slate-700 dark:text-slate-200 mt-1" aria-live="polite">🎤 {voiceStatus}</p>}
        {addError && <p className="text-sm text-red-700 dark:text-red-400 mt-1">{addError}</p>}
      </div>

      {error && <p className="text-sm text-red-700 dark:text-red-400">{t(error)}</p>}

      <div className={`${cardCls} overflow-hidden`}>
        {items === null ? (
          <p className="px-4 py-10 text-sm text-slate-500 dark:text-slate-400 text-center">{t("Loading…")}</p>
        ) : pending.length === 0 ? (
          <p className="px-4 py-10 text-sm text-slate-500 dark:text-slate-400 text-center">
            {bought.length > 0 ? `🎉 ${t("Everything bought!")}` : t("The list is empty. Type the first item above.")}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{pending.map(row)}</ul>
        )}
      </div>

      {bought.length > 0 && (
        <div className={`${cardCls} overflow-hidden`}>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <button onClick={() => setShowBought((v) => !v)} className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              {showBought ? "▾" : "▸"} {t("Bought")} <span className="text-slate-500 dark:text-slate-400 font-normal">({bought.length})</span>
            </button>
            <button onClick={async () => { if ((await confirmDialog(t("Remove the {n} bought items from the list?", { n: bought.length })))) void clearBought(); }}
              className="text-sm text-red-700 dark:text-red-400 hover:underline">{t("Clear bought")}</button>
          </div>
          {showBought && <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">{bought.map(row)}</ul>}
        </div>
      )}
    </div>
  );
}

export default function ListsPage() {
  const { t } = useI18n();
  const { lists, failed, create, createWithItems, rename, remove, removeMany, reload } = useShoppingLists();
  const [voice, setVoice] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  function toggle(id: string) {
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function stopSelecting() { setSelecting(false); setPicked(new Set()); }

  async function deletePicked() {
    const chosen = (lists ?? []).filter((l) => picked.has(l.id));
    if (!chosen.length) return;
    const items = chosen.reduce((n, l) => n + l.total, 0);
    const msg = chosen.length === 1
      ? (items ? t("Delete the list “{name}” and its {n} items?", { name: chosen[0].name, n: items }) : t("Delete the list “{name}”?", { name: chosen[0].name }))
      : items ? t("Delete {n} lists and their {items} items?", { n: chosen.length, items }) : t("Delete {n} lists?", { n: chosen.length });
    if (!(await confirmDialog(msg))) return;
    setDeleting(true);
    try {
      if (currentId && picked.has(currentId)) setCurrentId(null);
      const failed = await removeMany(chosen.map((l) => l.id));
      if (failed) void noticeDialog(t("{n} lists could not be deleted.", { n: failed }));
      stopSelecting();
    } finally { setDeleting(false); }
  }

  // Open the list from the address, else the most recent one
  useEffect(() => {
    if (!lists) return;
    setCurrentId((cur) => {
      const wanted = cur ?? listFromUrl();
      return wanted && lists.some((l) => l.id === wanted) ? wanted : lists[0]?.id ?? null;
    });
  }, [lists]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (currentId) url.searchParams.set("list", currentId); else url.searchParams.delete("list");
    window.history.replaceState(null, "", url);
  }, [currentId]);

  const current = lists?.find((l) => l.id === currentId) ?? null;

  async function createList(name: string, icon: string) {
    const res = await create(name, icon);
    if (typeof res === "string") return res;
    setCurrentId(res.id);
    setCreating(false);
    return null;
  }

  async function createByVoice(name: string, icon: string, items: { name: string; quantity: number }[]) {
    const res = await createWithItems(name, icon, items);
    if (typeof res === "string") return res;
    setCurrentId(res.id);
    setVoice(false);
    if (res.merged) void noticeDialog(t("You already had the list “{name}” — the items were added to it.", { name: res.name }));
    return null;
  }

  const voiceBtn = (
    <button onClick={() => { setVoice(true); setCreating(false); }}
      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-left">
      <MicIcon size={16} /> {t("Create by voice")}
    </button>
  );

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("nav.shopping")}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t("Create a list (a store, a project, presents…) and then just type what goes in it.")}</p>
      </div>

      {voice && (
        <div className={`${cardCls} p-5 max-w-2xl`}>
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 mb-3">{t("New list by voice")}</h2>
          <VoiceListPanel inputCls={inputCls} onCreate={createByVoice} onCancel={() => setVoice(false)} />
        </div>
      )}

      {lists === null && failed ? (
        <LoadError title={t("Couldn't load your lists")} onRetry={() => void reload()} />
      ) : lists === null ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p>
      ) : lists.length === 0 ? (
        <div className={`${cardCls} p-8 max-w-xl mx-auto text-center space-y-4`}>
          <div>
            <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{t("Create your first list")}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("Give it a name — then you add the items one by one.")}</p>
          </div>
          <div className="text-left"><ListNameForm big submitLabel={t("Create list")} onSubmit={createList} /></div>
          {!voice && <div className="w-fit mx-auto">{voiceBtn}</div>}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[17rem_minmax(0,1fr)] gap-6 items-start">
          <aside className={`${cardCls} p-2 md:sticky md:top-6`}>
            <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
              {selecting ? (
                <>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t("{n} selected", { n: picked.size })}</span>
                  <span className="flex items-center gap-3 text-xs">
                    <button onClick={() => setPicked(picked.size === lists.length ? new Set() : new Set(lists.map((l) => l.id)))} className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline">
                      {picked.size === lists.length ? t("None") : t("Select all")}
                    </button>
                    <button onClick={stopSelecting} className="font-medium text-slate-500 dark:text-slate-400 hover:underline">{t("Cancel")}</button>
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t("Lists")}</span>
                  <button onClick={() => setSelecting(true)} className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline">{t("Select")}</button>
                </>
              )}
            </div>
            <ul className="space-y-0.5">
              {lists.map((l) => (
                <li key={l.id}>
                  <button onClick={() => (selecting ? toggle(l.id) : setCurrentId(l.id))} aria-current={!selecting && l.id === currentId}
                    aria-pressed={selecting ? picked.has(l.id) : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      selecting ? (picked.has(l.id) ? "bg-red-50 dark:bg-red-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-800/60")
                        : l.id === currentId ? "bg-emerald-50 dark:bg-emerald-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
                    {selecting && (
                      <span aria-hidden className={`w-5 h-5 shrink-0 rounded border-2 flex items-center justify-center ${picked.has(l.id) ? "bg-red-600 border-red-600" : "border-slate-300 dark:border-slate-600"}`}>
                        {picked.has(l.id) && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
                      </span>
                    )}
                    <span className="text-xl">{l.icon}</span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-sm font-semibold truncate ${l.id === currentId ? "text-emerald-700 dark:text-emerald-300" : "text-slate-700 dark:text-slate-200"}`}>{l.name}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {l.pending > 0 ? t("{n} to buy", { n: l.pending }) : l.total > 0 ? `✓ ${t("All bought")}` : t("Empty")}
                        {l.estimate > 0 && ` · ${eur(l.estimate)}`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="border-t border-slate-100 dark:border-slate-800 mt-2 pt-2 px-1">
              {selecting ? (
                <button onClick={() => void deletePicked()} disabled={!picked.size || deleting}
                  className="w-full px-3 py-2.5 rounded-lg text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 text-left">
                  <Icon name="trash" className="mr-1.5 -mt-0.5" />{deleting ? t("Deleting…") : t("Delete {n} lists", { n: picked.size })}
                </button>
              ) : creating ? (
                <div className="p-1"><ListNameForm submitLabel={t("Create")} onSubmit={createList} onCancel={() => setCreating(false)} initial={undefined} big /></div>
              ) : (
                <>
                  <button onClick={() => setCreating(true)} className="w-full px-3 py-2.5 rounded-lg text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-left">
                    + {t("New list")}
                  </button>
                  {!voice && voiceBtn}
                </>
              )}
            </div>
          </aside>

          {current && (
            <ListDetail
              key={current.id}
              list={current}
              lists={lists}
              onItemsChanged={() => void reload()}
              onRename={(name, icon) => rename(current.id, { name, icon })}
              onDelete={async () => {
                const msg = current.total > 0
                  ? t("Delete the list “{name}” and its {n} items?", { name: current.name, n: current.total })
                  : t("Delete the list “{name}”?", { name: current.name });
                if ((await confirmDialog(msg))) { setCurrentId(null); void remove(current.id); }
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
