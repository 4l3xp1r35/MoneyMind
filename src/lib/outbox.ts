/**
 * New transactions captured on the phone while offline. They are kept in this device's storage
 * and sent when the connection returns (see components/mobile/OutboxSync).
 *
 * Only entries saved while the browser reported no connection go here: the request never left the
 * phone, so sending it later cannot create a duplicate.
 */

export interface OutboxPayload {
  amount: number;
  direction: "INCOME" | "EXPENSE";
  categoryId: string;
  description: string | null;
  occurredAt: string; // YYYY-MM-DD
  walletId?: string;
}

export interface OutboxEntry {
  id: string;
  createdAt: number;
  payload: OutboxPayload;
  /** For display while waiting */
  categoryName: string;
  /** Set when the server refused it for good (e.g. the category was deleted meanwhile) */
  error?: string;
}

const KEY = "mm.outbox";
export const OUTBOX_EVENT = "outboxchange";

export function readOutbox(): OutboxEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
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
export function addToOutbox(payload: OutboxPayload, categoryName: string): boolean {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return write([...readOutbox(), { id, createdAt: Date.now(), payload, categoryName }]);
}

export function removeFromOutbox(id: string) {
  write(readOutbox().filter((e) => e.id !== id));
}

/** Clears a refusal so the entry is tried again on the next send. */
export function retryOutboxEntry(id: string) {
  write(readOutbox().map((e) => (e.id === id ? { ...e, error: undefined } : e)));
}

function markFailed(id: string, error: string) {
  write(readOutbox().map((e) => (e.id === id ? { ...e, error } : e)));
}

let flushing = false;

/**
 * Sends waiting entries in the order they were made. Stops at the first connection, session or
 * server problem (to retry later); an entry the server refuses for good is kept and marked.
 * Returns how many were sent.
 */
export async function flushOutbox(messages: { refused: string }): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  const run = async () => {
    for (const entry of readOutbox()) {
      if (entry.error) continue;
      let res: Response;
      try {
        res = await fetch("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry.payload),
        });
      } catch { break; } // still no connection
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
