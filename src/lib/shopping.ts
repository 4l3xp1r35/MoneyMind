/**
 * Shopping list: shared types, validation (server) and display helpers (client).
 */

export interface ShoppingItem {
  id: string;
  name: string;
  url: string | null;
  price: number | null;   // estimated unit price (EUR)
  quantity: number;
  notes: string | null;
  /** Store or list it belongs to */
  store: string | null;
  bought: boolean;
  boughtAt: string | null;
  createdAt: string;
}

export interface ShoppingInput {
  name?: string;
  url?: string | null;
  price?: number | null;
  quantity?: number;
  notes?: string | null;
  store?: string | null;
  bought?: boolean;
}

const MAX_NAME = 120;
const MAX_NOTES = 500;
const MAX_URL = 2048;

/** Only http(s) links are stored — `javascript:` and friends would run code when clicked. */
export function cleanUrl(raw: unknown): string | null | "invalid" {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return "invalid";
  let v = raw.trim();
  if (!v) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v}`; // "amazon.es/..." → https://amazon.es/...
  if (v.length > MAX_URL) return "invalid";
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "invalid";
    if (!u.hostname.includes(".")) return "invalid";
    return u.toString();
  } catch {
    return "invalid";
  }
}

/** Validates a create (all = true) or partial update body. Returns an error message or the clean data. */
export function validateShopping(body: unknown, all: boolean): ShoppingInput | string {
  if (!body || typeof body !== "object") return "Invalid body";
  const b = body as Record<string, unknown>;
  const out: ShoppingInput = {};

  if (all || b.name !== undefined) {
    if (typeof b.name !== "string" || !b.name.trim()) return "Name is required";
    out.name = b.name.trim().slice(0, MAX_NAME);
  }
  if (b.url !== undefined) {
    const url = cleanUrl(b.url);
    if (url === "invalid") return "Invalid link — use a web address (https://…)";
    out.url = url;
  }
  if (b.price !== undefined) {
    if (b.price === null || b.price === "") out.price = null;
    else {
      const n = typeof b.price === "number" ? b.price : Number(String(b.price).replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return "Invalid price";
      out.price = Math.round(n * 100) / 100;
    }
  }
  if (b.quantity !== undefined) {
    const q = Number(b.quantity);
    if (!Number.isInteger(q) || q < 1 || q > 999) return "Quantity must be between 1 and 999";
    out.quantity = q;
  }
  if (b.notes !== undefined) {
    if (b.notes !== null && typeof b.notes !== "string") return "Invalid notes";
    out.notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, MAX_NOTES) : null;
  }
  if (b.store !== undefined) {
    if (b.store !== null && typeof b.store !== "string") return "Invalid store";
    out.store = typeof b.store === "string" && b.store.trim() ? b.store.trim().slice(0, 60) : null;
  }
  if (b.bought !== undefined) {
    if (typeof b.bought !== "boolean") return "Invalid bought flag";
    out.bought = b.bought;
  }
  return out;
}

/** "www.amazon.es/cart?..." → "amazon.es" for a compact link label. */
export function storeName(url: string): string {
  try { return new URL(url).hostname.replace(/^www\d?\./, ""); } catch { return url; }
}

export const itemTotal = (i: Pick<ShoppingItem, "price" | "quantity">) => (i.price ?? 0) * i.quantity;

/** Database row → API JSON (Decimal → number, dates → ISO). */
export function shoppingToJson(r: {
  id: string; name: string; url: string | null; price: unknown; quantity: number; notes: string | null;
  store: string | null; bought: boolean; boughtAt: Date | null; createdAt: Date;
}): ShoppingItem {
  return {
    id: r.id, name: r.name, url: r.url, price: r.price === null || r.price === undefined ? null : Number(r.price), quantity: r.quantity,
    notes: r.notes, store: r.store, bought: r.bought, boughtAt: r.boughtAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString(),
  };
}
