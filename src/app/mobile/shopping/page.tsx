"use client";

import { haptic } from "@/lib/haptics";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import MobileNav, { MOBILE_NAV_PADDING, barPrimary, barDanger, barSecondary } from "@/components/mobile/MobileNav";
import Sheet, { sheetInputCls, sheetLabelCls } from "@/components/mobile/Sheet";
import VoiceListPanel, { MicIcon, VoiceAddButton } from "@/components/shopping/VoiceListPanel";
import type { VoiceItem } from "@/lib/voiceList";
import { useShoppingList, useShoppingLists } from "@/components/shopping/useShoppingList";
import { LIST_ICONS, itemTotal, parseQuickItem, storeName, type ShoppingInput, type ShoppingItem, type ShoppingList } from "@/lib/shopping";
import { formatMoney } from "@/lib/money";

import { confirmDialog, noticeDialog } from "@/components/ConfirmDialog";
import InlineName from "@/components/shopping/InlineName";
import Icon from "@/components/Icon";
import LoadError from "@/components/ui/LoadError";
const eur = (n: number) => formatMoney(n);

const listFromUrl = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("list"));

/** New list, or rename / delete one (list given). */
function ListSheet({ list, onClose, onSave, onDelete }: {
  list: ShoppingList | null; onClose: () => void;
  onSave: (name: string, icon: string) => Promise<string | null>; onDelete?: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(list?.name ?? "");
  const [icon, setIcon] = useState(list?.icon ?? LIST_ICONS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try { const err = await onSave(name.trim(), icon); if (err) setError(t(err)); }
    finally { setSaving(false); }
  }

  return (
    <Sheet onClose={onClose} title={list ? t("Edit list") : `📝 ${t("New list")}`}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="m-list-name" className={sheetLabelCls}>{t("List name")}</label>
          <input id="m-list-name" required maxLength={60} autoFocus={!list} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={t("e.g. Continente, New house, Christmas presents")} className={`${sheetInputCls} text-lg`} />
        </div>
        <div>
          <span className={sheetLabelCls}>{t("Icon")}</span>
          <div className="grid grid-cols-6 gap-2">
            {LIST_ICONS.map((ic) => (
              <button key={ic} type="button" onClick={() => setIcon(ic)} aria-label={ic} aria-pressed={icon === ic}
                className={`h-11 rounded-xl text-xl ${icon === ic ? "bg-emerald-500/20 ring-2 ring-emerald-500" : "bg-slate-200/60 dark:bg-slate-800 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>{ic}</button>
            ))}
          </div>
        </div>
        {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !name.trim()} className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : list ? t("Save") : t("Create list")}
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className="w-full py-3 rounded-2xl text-red-700 dark:text-red-400 text-base font-semibold active:bg-red-50 dark:active:bg-red-950/40">{t("Delete list")}</button>
        )}
      </form>
    </Sheet>
  );
}

/** Details of an item: name, link, price, quantity, notes, and which list it is in. */
function ItemSheet({ item, lists, onClose, onSave, onDelete }: {
  item: ShoppingItem; lists: ShoppingList[]; onClose: () => void;
  onSave: (input: ShoppingInput) => Promise<string | null>; onDelete: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(item.name);
  const [url, setUrl] = useState(item.url ?? "");
  const [price, setPrice] = useState(item.price != null ? String(item.price).replace(".", ",") : "");
  const [qty, setQty] = useState(item.quantity);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [listId, setListId] = useState(item.listId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const err = await onSave({
        name, url: url.trim() || null, price: price.trim() ? Number(price.replace(",", ".")) : null, quantity: qty, notes: notes.trim() || null, listId,
      });
      if (err) setError(t(err)); else onClose();
    } finally { setSaving(false); }
  }

  async function paste() {
    try { const v = await navigator.clipboard.readText(); if (v) setUrl(v.trim()); } catch { /* clipboard blocked */ }
  }

  return (
    <Sheet onClose={onClose} title={t("Edit item")}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label htmlFor="m-sh-name" className={sheetLabelCls}>{t("Item")}</label>
          <input id="m-sh-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={`${sheetInputCls} text-lg`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="m-sh-price" className={sheetLabelCls}>{t("Price (€, optional)")}</label>
            <input id="m-sh-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="49,99" className={`${sheetInputCls} tabular-nums`} />
          </div>
          <div>
            <span className={sheetLabelCls}>{t("Quantity")}</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={t("Less")} className="w-12 h-11 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-xl font-semibold text-slate-800 dark:text-slate-200 active:bg-slate-300/70 dark:active:bg-slate-700">−</button>
              <span className="flex-1 text-center text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(999, q + 1))} aria-label={t("More")} className="w-12 h-11 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-xl font-semibold text-slate-800 dark:text-slate-200 active:bg-slate-300/70 dark:active:bg-slate-700">+</button>
            </div>
          </div>
        </div>
        <div>
          <label htmlFor="m-sh-url" className={sheetLabelCls}>{t("Store or cart link (optional)")}</label>
          <div className="flex gap-2">
            <input id="m-sh-url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2048} value={url}
              onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={sheetInputCls} />
            <button type="button" onClick={() => void paste()} className="shrink-0 px-4 rounded-xl bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-base font-semibold active:bg-slate-300/70 dark:active:bg-slate-700">{t("Paste")}</button>
          </div>
        </div>
        <div>
          <label htmlFor="m-sh-notes" className={sheetLabelCls}>{t("Notes (optional)")}</label>
          {/* One note per line ("tomorrow rice / then chicken / lemon") */}
          <textarea id="m-sh-notes" maxLength={500} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Size, colour, model… one per line")}
            className={`${sheetInputCls} min-h-24 resize-y leading-snug`} />
        </div>
        {lists.length > 1 && (
          <div>
            <span className={sheetLabelCls}>{t("List")}</span>
            <div className="flex gap-2 overflow-x-auto -mx-4 px-4 no-scrollbar">
              {lists.map((l) => (
                <button key={l.id} type="button" onClick={() => setListId(l.id)}
                  className={`shrink-0 h-11 px-4 rounded-xl text-sm font-semibold ${listId === l.id ? "bg-emerald-700 text-white" : "bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>{l.icon} {l.name}</button>
              ))}
            </div>
          </div>
        )}
        {error && <p className="text-base text-center text-red-700 dark:text-red-400">{error}</p>}
        <button type="submit" disabled={saving || !name.trim()} className="w-full py-3 rounded-2xl bg-emerald-700 text-white font-semibold text-lg active:bg-emerald-800 disabled:opacity-50">
          {saving ? t("Saving…") : t("Save")}
        </button>
        <button type="button" onClick={onDelete} className="w-full py-3 rounded-2xl text-red-700 dark:text-red-400 text-base font-semibold active:bg-red-50 dark:active:bg-red-950/40">{t("Delete from list")}</button>
      </form>
    </Sheet>
  );
}

/** One list opened: items to buy, bought ones folded, quick add pinned at the bottom. */
function ListScreen({ list, lists, onBack, onEdit, onRename, onItemsChanged }: {
  list: ShoppingList; lists: ShoppingList[]; onBack: () => void; onEdit: () => void;
  onRename: (name: string) => Promise<string | null>; onItemsChanged: () => void;
}) {
  const { t } = useI18n();
  const { items, pending, bought, add, update, remove, clearBought } = useShoppingList(list.id, onItemsChanged);
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [showBought, setShowBought] = useState(false);
  const [draft, setDraft] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const total = pending.reduce((s, i) => s + itemTotal(i), 0);

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const { name, quantity } = parseQuickItem(draft);
    if (!name) return;
    setDraft(""); setAddError(null);
    inputRef.current?.focus(); // keep the keyboard open for the next item
    const err = await add({ name, quantity });
    if (err) { setAddError(t(err)); setDraft(draft); }
  }

  async function addSpoken(spoken: VoiceItem[]) {
    setAddError(null);
    haptic("tap");
    for (const it of spoken) {
      const err = await add(it);
      if (err) { setAddError(t(err)); return; }
    }
  }

  function row(i: ShoppingItem) {
    return (
      <div key={i.id} className="flex items-center gap-3 bg-white dark:bg-slate-900 rounded-2xl pl-2 pr-4 py-2 min-h-[4.5rem]">
        <button onClick={() => { if (!i.bought) haptic("tap"); void update(i.id, { bought: !i.bought }); }} aria-label={i.bought ? t("Mark as not bought") : t("Mark as bought")}
          className="w-12 h-11 shrink-0 flex items-center justify-center rounded-xl active:bg-slate-200/60 dark:active:bg-slate-800">
          <span className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-colors duration-150 ${i.bought ? "bg-emerald-700 border-emerald-700" : "border-slate-400 dark:border-slate-500"}`}>
            {i.bought && <svg className="mm-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
          </span>
        </button>
        <div className="flex-1 min-w-0 py-1">
          {/* Tap the name to rename it here; the ✎ button opens price, link and notes */}
          <InlineName value={i.name} disabled={i.bought} label={t("Rename “{name}”", { name: i.name })}
            className={`py-1 text-base font-semibold ${i.bought ? "line-through text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-100"}`}
            inputClassName="text-base font-semibold text-slate-900 dark:text-slate-100"
            onSave={async (name) => { const err = await update(i.id, { name }); return err ? t(err) : null; }}>
            {i.quantity > 1 && <span className="ml-1.5 text-sm text-slate-500 dark:text-slate-400">×{i.quantity}</span>}
          </InlineName>
          {(i.notes || i.price !== null) && (
            <button onClick={() => setEditing(i)} className="block w-full text-left">
              {i.notes && <span className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line line-clamp-4 break-words">{i.notes}</span>}
              {i.price !== null && <span className={`block text-sm font-semibold tabular-nums ${i.bought ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-300"}`}>{eur(itemTotal(i))}</span>}
            </button>
          )}
        </div>
        {i.url && (
          <a href={i.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("Open store link")}
            className="shrink-0 flex flex-col items-center justify-center gap-0.5 w-20 min-h-12 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 active:bg-indigo-100 dark:active:bg-indigo-900/60">
            <span aria-hidden className="text-lg leading-none">🛒</span>
            <span className="text-xs font-semibold max-w-full truncate px-1">{storeName(i.url).split(".")[0]}</span>
          </a>
        )}
        <button onClick={() => setEditing(i)} aria-label={t("Edit item")} title={t("Edit item")}
          className="shrink-0 w-10 h-11 -mr-2 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 active:bg-slate-200/60 dark:active:bg-slate-800">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col" style={{ paddingBottom: MOBILE_NAV_PADDING }}>
      <div className="px-4 pb-4" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}>
        <div className="flex items-center justify-between gap-2 mb-4">
          <button onClick={onBack} className="h-11 -ml-2 px-2 rounded-xl text-base font-semibold text-emerald-700 dark:text-emerald-400 active:bg-slate-200/60 dark:active:bg-slate-800">‹ {t("nav.shopping")}</button>
          <button onClick={onEdit} aria-label={t("Edit list")} className="w-11 h-11 rounded-xl text-xl text-slate-500 dark:text-slate-400 active:bg-slate-200/60 dark:active:bg-slate-800">⋯</button>
        </div>
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 min-w-0 flex items-center gap-2">
            <span aria-hidden>{list.icon}</span>
            <InlineName value={list.name} maxLength={60} label={t("Rename list")} className="text-xl font-semibold" inputClassName="text-lg font-semibold text-slate-900 dark:text-slate-100"
              onSave={async (name) => { const err = await onRename(name); return err ? t(err) : null; }} />
          </h1>
          {total > 0 && (
            <p className="text-right shrink-0">
              <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Estimated")}</span>
              <span className="block text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{eur(total)}</span>
            </p>
          )}
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t("{n} to buy", { n: pending.length })}</p>
      </div>

      <div className="flex-1 px-4 pt-4 space-y-2">
        {items === null ? (
          Array.from({ length: 3 }).map((_, k) => <div key={k} className="h-[4.5rem] rounded-2xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />)
        ) : pending.length === 0 && bought.length === 0 ? (
          <div className="text-center py-14">
            <p className="text-base text-slate-500 dark:text-slate-400">{t("The list is empty")}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t("Type the items in the box below — one after another.")}</p>
          </div>
        ) : (
          <>
            {pending.map(row)}
            {pending.length === 0 && <p className="text-center text-base text-slate-500 dark:text-slate-400 py-6">🎉 {t("Everything bought!")}</p>}
            {bought.length > 0 && (
              <div className="pt-4">
                <div className="flex items-center justify-between px-1 mb-2">
                  <button onClick={() => setShowBought((v) => !v)} aria-expanded={showBought} className="h-11 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-400">
                    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                      className={`transition-transform duration-150 motion-reduce:transition-none ${showBought ? "rotate-90" : ""}`}><polyline points="9 6 15 12 9 18" /></svg>
                    {t("Bought")} ({bought.length})
                  </button>
                  {showBought && (
                    <button onClick={async () => { if ((await confirmDialog(t("Remove the {n} bought items from the list?", { n: bought.length })))) void clearBought(); }}
                      className="h-11 px-3 text-sm font-semibold text-red-700 dark:text-red-400">{t("Clear bought")}</button>
                  )}
                </div>
                {showBought && <div className="mm-reveal space-y-2">{bought.map(row)}</div>}
              </div>
            )}
          </>
        )}
      </div>

      <MobileNav>
        <form onSubmit={quickAdd} className="flex-1 flex gap-2">
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={130} enterKeyHint="enter"
            aria-label={t("Add an item")} placeholder={t("Add an item…")}
            className="flex-1 min-w-0 h-12 px-4 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-lg placeholder-slate-500 dark:placeholder-slate-400 outline-none focus:ring-2 focus:ring-emerald-500" />
          {!draft.trim() && <VoiceAddButton onItems={(xs) => void addSpoken(xs)} onStatus={setVoiceStatus}
            className={`${barSecondary} flex-none w-14 px-0 text-emerald-700 dark:text-emerald-400`} />}
          <button type="submit" disabled={!draft.trim()} aria-label={t("Add")}
            className={`${barPrimary} flex-none w-14 px-0`}><svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></button>
        </form>
      </MobileNav>
      {voiceStatus && !addError && <p aria-live="polite" className="fixed left-4 right-4 z-40 text-center text-base text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 rounded-xl py-2 shadow" style={{ bottom: MOBILE_NAV_PADDING }}>🎤 {voiceStatus}</p>}
      {addError && <p className="fixed left-4 right-4 z-40 text-center text-base text-red-700 dark:text-red-400 bg-white dark:bg-slate-900 rounded-xl py-2" style={{ bottom: MOBILE_NAV_PADDING }}>{addError}</p>}

      {editing && (
        <ItemSheet
          key={editing.id}
          item={editing}
          lists={lists}
          onClose={() => setEditing(null)}
          onSave={(input) => update(editing.id, input)}
          onDelete={() => { void remove(editing.id); setEditing(null); }}
        />
      )}
    </div>
  );
}

export default function MobileListsPage() {
  const { t } = useI18n();
  const { lists, failed, create, createWithItems, rename, remove, removeMany, reload } = useShoppingLists();
  const [voice, setVoice] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "new" | ShoppingList>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  function toggle(id: string) {
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function stopSelecting() { setSelecting(false); setPicked(new Set()); }

  // Press and hold a list: selection starts with that list already picked (the usual phone gesture)
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean; x: number; y: number }>({ timer: null, fired: false, x: 0, y: 0 });
  function holdStart(id: string, e: React.PointerEvent) {
    hold.current.fired = false;
    hold.current.x = e.clientX; hold.current.y = e.clientY;
    if (hold.current.timer) clearTimeout(hold.current.timer);
    hold.current.timer = setTimeout(() => {
      hold.current.fired = true;
      setSelecting(true);
      setPicked((p) => new Set(p).add(id));
      haptic("tap");
    }, 450);
  }
  function holdCancel() { if (hold.current.timer) { clearTimeout(hold.current.timer); hold.current.timer = null; } }
  function holdMove(e: React.PointerEvent) {
    // Scrolling the grid is not a hold
    if (Math.abs(e.clientX - hold.current.x) > 10 || Math.abs(e.clientY - hold.current.y) > 10) holdCancel();
  }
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
      const failed = await removeMany(chosen.map((l) => l.id));
      if (failed) void noticeDialog(t("{n} lists could not be deleted.", { n: failed }));
      stopSelecting();
    } finally { setDeleting(false); }
  }

  // ?list=… opens a list; the phone's back button returns to the overview
  useEffect(() => {
    setOpenId(listFromUrl());
    const onPop = () => setOpenId(listFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function open(id: string) {
    window.history.pushState({ mmOpened: true }, "", `?list=${encodeURIComponent(id)}`);
    setOpenId(id);
  }
  function back() {
    // Opened from the overview → Back; reached through the navigation bar → there is no overview behind it
    if (window.history.state?.mmOpened) { window.history.back(); return; }
    window.history.replaceState(null, "", window.location.pathname);
    setOpenId(null);
  }

  const current = lists?.find((l) => l.id === openId) ?? null;
  const voiceEl = voice && (
    <Sheet onClose={() => setVoice(false)} title={`🎤 ${t("New list by voice")}`}>
      <VoiceListPanel mobile inputCls={`${sheetInputCls} text-lg`}
        onCreate={async (name, icon, items) => {
          const res = await createWithItems(name, icon, items);
          if (typeof res === "string") return res;
          setVoice(false); open(res.id);
          if (res.merged) void noticeDialog(t("You already had the list “{name}” — the items were added to it.", { name: res.name }));
          return null;
        }} />
    </Sheet>
  );
  const sheetEl = sheet && (
    <ListSheet
      key={sheet === "new" ? "new" : sheet.id}
      list={sheet === "new" ? null : sheet}
      onClose={() => setSheet(null)}
      onSave={async (name, icon) => {
        if (sheet === "new") {
          const res = await create(name, icon);
          if (typeof res === "string") return res;
          setSheet(null); open(res.id);
          return null;
        }
        const err = await rename(sheet.id, { name, icon });
        if (!err) setSheet(null);
        return err;
      }}
      onDelete={sheet === "new" ? undefined : async () => {
        const msg = sheet.total > 0
          ? t("Delete the list “{name}” and its {n} items?", { name: sheet.name, n: sheet.total })
          : t("Delete the list “{name}”?", { name: sheet.name });
        if (!(await confirmDialog(msg))) return;
        void remove(sheet.id); setSheet(null); back();
      }}
    />
  );

  if (current && lists) return (
    <>
      <ListScreen key={current.id} list={current} lists={lists} onBack={back} onEdit={() => setSheet(current)}
        onRename={(name) => rename(current.id, { name })} onItemsChanged={() => void reload()} />
      {sheetEl}
    </>
  );

  const pendingAll = (lists ?? []).reduce((s, l) => s + l.pending, 0);

  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col" style={{ paddingBottom: MOBILE_NAV_PADDING }}>
      <div className="px-4 pb-4" style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}>
        <div className="flex items-center gap-2">
          <h1 className="flex-1 text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{selecting ? t("{n} selected", { n: picked.size }) : t("nav.shopping")}</h1>
          {lists && lists.length > 0 && (selecting ? (
            <>
              <button onClick={() => setPicked(picked.size === lists.length ? new Set() : new Set(lists.map((l) => l.id)))}
                className="h-11 px-3 rounded-xl text-sm font-semibold text-emerald-700 dark:text-emerald-400 active:bg-slate-200/60 dark:active:bg-slate-800">
                {picked.size === lists.length ? t("None") : t("All")}
              </button>
              <button onClick={stopSelecting} className="h-11 px-3 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 active:bg-slate-200/60 dark:active:bg-slate-800">{t("Cancel")}</button>
            </>
          ) : (
            <button onClick={() => setSelecting(true)} className="h-11 px-3 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 active:bg-slate-200/60 dark:active:bg-slate-800">{t("Select")}</button>
          ))}
        </div>
        {lists && lists.length > 0 && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
            {t(lists.length === 1 ? "{n} list" : "{n} lists", { n: lists.length })} · {t("{n} to buy", { n: pendingAll })}
          </p>
        )}
      </div>

      <div className="flex-1 px-4 pt-4">
        {lists === null && failed ? (
          <LoadError title={t("Couldn't load your lists")} onRetry={() => void reload()} />
        ) : lists === null ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, k) => <div key={k} className="h-16 rounded-xl bg-slate-200/60 dark:bg-slate-800 animate-pulse" />)}</div>
        ) : lists.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-lg text-slate-700 dark:text-slate-300 font-semibold">{t("Create your first list")}</p>
            <p className="text-base text-slate-500 dark:text-slate-400 mt-1">{t("Give it a name — then you add the items one by one.")}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {lists.map((l) => (
              <button key={l.id}
                onClick={() => {
                  // The tap that ends a hold already picked the list
                  if (hold.current.fired) { hold.current.fired = false; return; }
                  if (selecting) toggle(l.id); else open(l.id);
                }}
                onPointerDown={(e) => holdStart(l.id, e)} onPointerMove={holdMove} onPointerUp={holdCancel} onPointerLeave={holdCancel} onPointerCancel={holdCancel}
                onContextMenu={(e) => e.preventDefault()}
                aria-pressed={selecting ? picked.has(l.id) : undefined}
                className={`flex items-center gap-3 py-3 px-2 -mx-2 rounded-xl text-left active:bg-slate-200/60 dark:active:bg-slate-800 min-h-16 select-none [-webkit-touch-callout:none] ${selecting && picked.has(l.id) ? "bg-red-50 dark:bg-red-950/30" : ""}`} style={{ width: "calc(100% + 1rem)" }}>
                {selecting && (
                  <span aria-hidden className={`order-last shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center ${picked.has(l.id) ? "bg-red-600 border-red-600" : "border-slate-300 dark:border-slate-600"}`}>
                    {picked.has(l.id) && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
                  </span>
                )}
                <span className="text-2xl leading-none w-8 text-center shrink-0" aria-hidden>{l.icon}</span>
                <span className="flex-1 min-w-0">
                  <span className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">{l.name}</span>
                  <span className="block text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                    {l.pending > 0 ? t("{n} to buy", { n: l.pending }) : l.total > 0 ? `✓ ${t("All bought")}` : t("Empty")}
                  </span>
                </span>
                {l.estimate > 0 && <span className="shrink-0 text-base text-slate-900 dark:text-slate-100 font-semibold tabular-nums">{eur(l.estimate)}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <MobileNav>
        {selecting ? (
          <button onClick={() => void deletePicked()} disabled={!picked.size || deleting}
            className={barDanger}>
            <Icon name="trash" />{deleting ? t("Deleting…") : t("Delete {n} lists", { n: picked.size })}
          </button>
        ) : (
          <>
            <button onClick={() => setSheet("new")} className={barPrimary}>
              + {t("New list")}
            </button>
            <button onClick={() => setVoice(true)} aria-label={t("Create by voice")} title={t("Create by voice")}
              className={`${barSecondary} flex-none w-14 px-0 text-emerald-700 dark:text-emerald-400`}><MicIcon /></button>
          </>
        )}
      </MobileNav>
      {sheetEl}
      {voiceEl}
    </div>
  );
}
