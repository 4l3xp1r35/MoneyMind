/**
 * Remembers which client-generated ids already created a transaction, so a phone that resends an
 * entry (after a timeout or from its offline queue) gets the same transaction back instead of a duplicate.
 *
 * In-memory and per server process: enough for one container, and the window that matters (a resend
 * within minutes or hours of the first try) is far shorter than the time between deploys.
 */
const TTL_MS = 48 * 60 * 60 * 1000;
const MAX_ENTRIES = 20_000;
const seen = new Map<string, { txId: string; at: number }>();

const key = (userId: string, clientId: string) => `${userId}:${clientId}`;

/** A client id is a short opaque token (the phone sends a UUID). */
export function isClientId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v);
}

/** Creates still running, so a resend that arrives meanwhile waits for the first instead of racing it. */
const inflight = new Map<string, Promise<string | null>>();

/** The transaction a still-running create for this id will produce, or undefined if none is running. */
export function waitForInflight(userId: string, clientId: string): Promise<string | null> | undefined {
  return inflight.get(key(userId, clientId));
}

/** Marks a create as running; call the returned function with the new id (or null on failure). */
export function markInflight(userId: string, clientId: string): (txId: string | null) => void {
  let settle!: (v: string | null) => void;
  const k = key(userId, clientId);
  inflight.set(k, new Promise((res) => { settle = res; }));
  return (txId) => {
    inflight.delete(k);
    if (txId) rememberClientId(userId, clientId, txId);
    settle(txId);
  };
}

export function lookupClientId(userId: string, clientId: string): string | null {
  const hit = seen.get(key(userId, clientId));
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) { seen.delete(key(userId, clientId)); return null; }
  return hit.txId;
}

export function rememberClientId(userId: string, clientId: string, txId: string) {
  if (seen.size >= MAX_ENTRIES) {
    // Map keeps insertion order: drop the oldest tenth
    let n = Math.ceil(MAX_ENTRIES / 10);
    for (const k of seen.keys()) { seen.delete(k); if (--n <= 0) break; }
  }
  seen.set(key(userId, clientId), { txId, at: Date.now() });
}
