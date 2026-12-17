"use client";

import { useCallback, useEffect, useState } from "react";
import type { ShoppingInput, ShoppingItem, ShoppingList } from "@/lib/shopping";

const json = { "Content-Type": "application/json" };
const errOf = (data: unknown) => (data as { error?: string }).error ?? "Unknown error";

/** The user's lists (shared by the desktop page and the mobile screen). */
export function useShoppingLists() {
  const [lists, setLists] = useState<ShoppingList[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/shopping/lists");
      if (!res.ok) throw new Error(String(res.status));
      setLists(await res.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** Returns the new list, or an error message. */
  async function create(name: string, icon?: string): Promise<ShoppingList | string> {
    const res = await fetch("/api/shopping/lists", { method: "POST", headers: json, body: JSON.stringify({ name, icon }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return errOf(data);
    setLists((xs) => [data as ShoppingList, ...(xs ?? [])]);
    return data as ShoppingList;
  }

  /** New list with its items in one go (voice). A list with that name already there gets the items instead. */
  async function createWithItems(name: string, icon: string, items: { name: string; quantity: number }[]): Promise<(ShoppingList & { merged?: boolean }) | string> {
    const res = await fetch("/api/shopping/lists", { method: "POST", headers: json, body: JSON.stringify({ name, icon, items }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return errOf(data);
    await load();
    return data as ShoppingList & { merged?: boolean };
  }

  async function rename(id: string, input: { name?: string; icon?: string }): Promise<string | null> {
    const res = await fetch(`/api/shopping/lists/${encodeURIComponent(id)}`, { method: "PATCH", headers: json, body: JSON.stringify(input) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return errOf(data);
    setLists((xs) => xs?.map((l) => (l.id === id ? { ...l, ...(data as Partial<ShoppingList>) } : l)) ?? xs);
    return null;
  }

  async function remove(id: string) {
    setLists((xs) => xs?.filter((l) => l.id !== id) ?? xs);
    const res = await fetch(`/api/shopping/lists/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) await load();
  }

  /** Deletes several lists (each request is checked server-side). Returns how many failed. */
  async function removeMany(ids: string[]): Promise<number> {
    const set = new Set(ids);
    setLists((xs) => xs?.filter((l) => !set.has(l.id)) ?? xs);
    const results = await Promise.all(ids.map((id) => fetch(`/api/shopping/lists/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => r.ok).catch(() => false)));
    const failed = results.filter((ok) => !ok).length;
    if (failed) await load();
    return failed;
  }

  return { lists, failed, create, createWithItems, rename, remove, removeMany, reload: load };
}

/** Items of one list. `onChange` runs after every change, so list counters can refresh. */
export function useShoppingList(listId: string | null, onChange?: () => void) {
  const [items, setItems] = useState<ShoppingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!listId) { setItems(null); return; }
    const res = await fetch(`/api/shopping?listId=${encodeURIComponent(listId)}`);
    if (res.ok) { setItems(await res.json()); setError(null); }
    else setError("Could not load the list.");
  }, [listId]);

  useEffect(() => { setItems(null); void load(); }, [load]);

  /** Returns the API error message, or null on success. */
  async function add(input: ShoppingInput): Promise<string | null> {
    if (!listId) return "Choose a list";
    const res = await fetch("/api/shopping", { method: "POST", headers: json, body: JSON.stringify({ ...input, listId }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return errOf(data);
    setItems((xs) => [data as ShoppingItem, ...(xs ?? [])]);
    onChange?.();
    return null;
  }

  async function update(id: string, input: ShoppingInput): Promise<string | null> {
    // Optimistic for the "bought" tick so it feels instant
    const prev = items;
    if (input.bought !== undefined)
      setItems((xs) => xs?.map((x) => (x.id === id ? { ...x, bought: input.bought!, boughtAt: input.bought ? new Date().toISOString() : null } : x)) ?? xs);
    const res = await fetch(`/api/shopping/${encodeURIComponent(id)}`, { method: "PATCH", headers: json, body: JSON.stringify(input) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setItems(prev); return errOf(data); }
    const row = data as ShoppingItem;
    // Moved to another list → it leaves this one
    setItems((xs) => (row.listId !== listId ? xs?.filter((x) => x.id !== id) : xs?.map((x) => (x.id === id ? row : x))) ?? xs);
    onChange?.();
    return null;
  }

  async function remove(id: string) {
    setItems((xs) => xs?.filter((x) => x.id !== id) ?? xs);
    const res = await fetch(`/api/shopping/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) await load();
    onChange?.();
  }

  async function clearBought() {
    if (!listId) return;
    setItems((xs) => xs?.filter((x) => !x.bought) ?? xs);
    const res = await fetch(`/api/shopping?bought=1&listId=${encodeURIComponent(listId)}`, { method: "DELETE" });
    if (!res.ok) await load();
    onChange?.();
  }

  const pending = (items ?? []).filter((x) => !x.bought);
  const bought = (items ?? []).filter((x) => x.bought);
  return { items, pending, bought, error, add, update, remove, clearBought, reload: load };
}
