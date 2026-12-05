"use client";

import { useCallback, useEffect, useState } from "react";
import type { ShoppingInput, ShoppingItem } from "@/lib/shopping";

/** Loads and edits the shopping list (shared by the desktop page and the mobile screen). */
export function useShoppingList() {
  const [items, setItems] = useState<ShoppingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/shopping");
    if (res.ok) setItems(await res.json());
    else setError("Could not load the list.");
  }, []);

  useEffect(() => { void load(); }, [load]);

  /** Returns the API error message, or null on success. */
  async function add(input: ShoppingInput): Promise<string | null> {
    const res = await fetch("/api/shopping", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return (data as { error?: string }).error ?? "Unknown error";
    setItems((xs) => [data as ShoppingItem, ...(xs ?? [])]);
    return null;
  }

  async function update(id: string, input: ShoppingInput): Promise<string | null> {
    // Optimistic for the "bought" tick so it feels instant
    const prev = items;
    if (input.bought !== undefined)
      setItems((xs) => xs?.map((x) => (x.id === id ? { ...x, bought: input.bought!, boughtAt: input.bought ? new Date().toISOString() : null } : x)) ?? xs);
    const res = await fetch(`/api/shopping/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setItems(prev); return (data as { error?: string }).error ?? "Unknown error"; }
    setItems((xs) => xs?.map((x) => (x.id === id ? (data as ShoppingItem) : x)) ?? xs);
    return null;
  }

  async function remove(id: string) {
    setItems((xs) => xs?.filter((x) => x.id !== id) ?? xs);
    const res = await fetch(`/api/shopping/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) await load();
  }

  async function clearBought() {
    setItems((xs) => xs?.filter((x) => !x.bought) ?? xs);
    const res = await fetch("/api/shopping?bought=1", { method: "DELETE" });
    if (!res.ok) await load();
  }

  const pending = (items ?? []).filter((x) => !x.bought);
  const bought = (items ?? []).filter((x) => x.bought);
  return { items, pending, bought, error, add, update, remove, clearBought, reload: load };
}
