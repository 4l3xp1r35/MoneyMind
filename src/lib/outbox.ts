/**
 * New transactions captured on the phone while offline. They are kept in this device's storage
 * and sent when the connection returns (see components/mobile/OutboxSync).
 *
 * Each entry carries a client id that the server remembers, so resending one that did reach the
 * server (a timeout on a weak signal) returns the same transaction instead of a duplicate.
 */

export interface OutboxPayload {
  amount: number;
  direction: "INCOME" | "EXPENSE";
  categoryId: string;
  description: string | null;
  occurredAt: string; // YYYY-MM-DD
  walletId?: string;
  /** Idempotency key: the same entry sent twice is created once */
  clientId?: string;
}

export interface OutboxEntry {
  id: string;
  createdAt: number;
  payload: OutboxPayload;
  /** For display while waiting */
  categoryName: string;
  /** Set when the server refused it for good (e.g. the category was deleted meanwhile) */
  error?: string;
  /** The signed-in user who made it: never sent under someone else's session */
  owner?: string;
}

const KEY = "mm.outbox";
export const OUTBOX_EVENT = "outboxchange";

function readAll(): OutboxEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

/** This user's waiting entries (entries from before owners were recorded count as anyone's). */
export function readOutbox(owner?: string): OutboxEntry[] {
  const all = readAll();
  return owner ? all.filter((e) => !e.owner || e.owner === owner) : all;
}

function write(list: OutboxEntry[]): boolean {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch { return false; }
  window.dispatchEvent(new CustomEvent(OUTBOX_EVENT));
  return true;
}

/** Returns false when this device can't store it (private mode, storage full). */
export function newClientId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function addToOutbox(payload: OutboxPayload, categoryName: string, owner?: string): boolean {
  const list = readAll();
  // The same entry queued twice (double tap) is kept once
  if (payload.clientId && list.some((e) => e.payload.clientId === payload.clientId)) return true;
  return write([...list, { id: newClientId(), createdAt: Date.now(), payload: { ...payload, clientId: payload.clientId ?? newClientId() }, categoryName, owner }]);
}

export function removeFromOutbox(id: string) {
  write(readAll().filter((e) => e.id !== id));
}

/** Clears a refusal so the entry is tried again on the next send. */
/** On sign-out: drop this device's cached app data (pages, accounts/categories, a half-typed entry). */
export async function clearDeviceData() {
  try { localStorage.removeItem("mm.mobile.meta"); sessionStorage.removeItem("mm.txDraft"); } catch { /* storage unavailable */ }
  try {
    if ("caches" in window) for (const k of await caches.keys()) if (k.startsWith("mm-")) await caches.delete(k);
  } catch { /* caches unavailable */ }
}

export function retryOutboxEntry(id: string) {
  write(readAll().map((e) => (e.id === id ? { ...e, error: undefined } : e)));
}

function markFailed(id: string, error: string) {
  write(readAll().map((e) => (e.id === id ? { ...e, error } : e)));
}

let flushing = false;

/**
 * Sends waiting entries in the order they were made. Stops at the first connection, session or
 * server problem (to retry later); an entry the server refuses for good is kept and marked.
 * Returns how many were sent.
 */
export async function flushOutbox(messages: { refused: string }, owner?: string): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  const run = async () => {
    for (const entry of readOutbox(owner)) {
      if (entry.error) continue;
      let res: Response;
      try {
        res = await fetch("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...entry.payload, clientId: entry.payload.clientId ?? entry.id }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch { break; } // still no (usable) connection
      if (res.ok) { removeFromOutbox(entry.id); sent++; continue; }
      if (res.status === 400 || res.status === 404) { markFailed(entry.id, messages.refused); continue; }
      break; // 401 / 429 / 5xx: try again later
    }
  };
  try {
    // One tab at a time, so two open tabs can't send the same entry twice
    if (navigator.locks) await navigator.locks.request("mm-outbox", run);
    else await run();
  } finally {
    flushing = false;
  }
  return sent;
}
