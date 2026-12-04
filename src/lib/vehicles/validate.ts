/** Server-side validation for vehicle / charging input. Never trust what the browser parsed. */

export const MAX_SESSIONS_PER_IMPORT = 5000;
export const MAX_KWH_PRICE = 10; // €/kWh — anything above is a typo

export function parseName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
  return s || null;
}

/** Accepts 0.18, "0.18" or "0,18". Returns null when invalid. */
export function parsePrice(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= MAX_KWH_PRICE ? Math.round(n * 10_000) / 10_000 : null;
}

const MIN_DATE = Date.UTC(2000, 0, 1);
const maxDate = () => Date.now() + 2 * 86400_000; // a little slack for time zones

function parseIso(v: unknown): Date | null {
  if (typeof v !== "string" || v.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(v)) return null;
  const d = new Date(v);
  const t = d.getTime();
  return Number.isFinite(t) && t >= MIN_DATE && t <= maxDate() ? d : null;
}

const cleanId = (v: unknown) =>
  typeof v === "string" && /^[A-Za-z0-9_\-.:]{1,64}$/.test(v) ? v : null;

export interface ValidSession {
  startAt: Date; endAt: Date | null; durationMin: number; energyKwh: number; cardNo: string | null;
}

/** Returns the valid sessions and how many were rejected. */
export function validateSessions(raw: unknown): { sessions: ValidSession[]; rejected: number } | null {
  if (!Array.isArray(raw) || raw.length > MAX_SESSIONS_PER_IMPORT) return null;
  const sessions: ValidSession[] = [];
  let rejected = 0;
  for (const r of raw) {
    if (!r || typeof r !== "object") { rejected++; continue; }
    const o = r as Record<string, unknown>;
    const startAt = parseIso(o.startAt);
    const endAt = o.endAt === null || o.endAt === undefined ? null : parseIso(o.endAt);
    const energy = typeof o.energyKwh === "number" && Number.isFinite(o.energyKwh) ? o.energyKwh : NaN;
    const duration = typeof o.durationMin === "number" && Number.isInteger(o.durationMin) ? o.durationMin : NaN;
    if (!startAt || !(energy > 0 && energy <= 1000) || !(duration >= 0 && duration <= 10_080)) { rejected++; continue; }
    if (o.endAt && (!endAt || endAt < startAt)) { rejected++; continue; }
    sessions.push({
      startAt,
      endAt,
      durationMin: duration,
      energyKwh: Math.round(energy * 1000) / 1000,
      cardNo: o.cardNo === null || o.cardNo === undefined ? null : cleanId(o.cardNo),
    });
  }
  return { sessions, rejected };
}

export { cleanId };
