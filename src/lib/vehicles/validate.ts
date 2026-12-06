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
  /** What was paid (EUR), when known — overrides the tariff */
  cost: number | null;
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
      cost: typeof o.cost === "number" && Number.isFinite(o.cost) && o.cost >= 0 && o.cost <= 10_000 ? Math.round(o.cost * 100) / 100 : null,
    });
  }
  return { sessions, rejected };
}

export { cleanId };

// ── vehicle type, refuels, odometer ───────────────────────────────────────────

export const ENERGIES = ["ELECTRIC", "GASOLINE", "DIESEL", "LPG", "HYBRID"] as const;
export type Energy = (typeof ENERGIES)[number];
export const parseEnergy = (v: unknown): Energy | null =>
  typeof v === "string" && (ENERGIES as readonly string[]).includes(v) ? (v as Energy) : null;

/** ISO date/time between 2000 and (almost) now. Accepts "YYYY-MM-DD" too. */
export function parseDate(v: unknown): Date | null {
  if (typeof v !== "string" || v.length > 40) return null;
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(v)) return null;
  const d = new Date(v.length === 10 ? `${v}T12:00:00Z` : v);
  const t = d.getTime();
  return Number.isFinite(t) && t >= Date.UTC(2000, 0, 1) && t <= Date.now() + 2 * 86400_000 ? d : null;
}

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN);

export interface ValidFuel { date: Date; liters: number; totalCost: number; odometerKm: number | null; station: string | null }

/** Returns the refuel or an error message key. */
export function validateFuel(o: Record<string, unknown> | null): ValidFuel | string {
  if (!o) return "Invalid request";
  const date = parseDate(o.date);
  const liters = num(o.liters);
  const total = num(o.totalCost);
  if (!date) return "Invalid date";
  if (!(liters > 0 && liters <= 500)) return "Liters must be between 0 and 500";
  if (!(total > 0 && total <= 5000)) return "Total cost must be between 0 and 5000 €";
  const perLiter = total / liters;
  if (perLiter < 0.1 || perLiter > 20) return "Price per liter looks wrong — check liters and total";
  let odometerKm: number | null = null;
  if (o.odometerKm !== undefined && o.odometerKm !== null && o.odometerKm !== "") {
    const km = num(o.odometerKm);
    if (!Number.isInteger(km) || km < 0 || km > 3_000_000) return "Invalid odometer";
    odometerKm = km;
  }
  const station = typeof o.station === "string"
    ? o.station.replace(/[^\p{L}\p{N} .,'&()/-]/gu, "").trim().slice(0, 80) || null
    : null;
  return { date, liters: Math.round(liters * 1000) / 1000, totalCost: Math.round(total * 100) / 100, odometerKm, station };
}

export function parseKm(v: unknown): number | null {
  const n = num(v);
  return Number.isInteger(n) && n >= 0 && n <= 3_000_000 ? n : null;
}

export interface FuelPatch { liters?: number; odometerKm?: number | null; station?: string | null }

/** Fields that can be filled in later (e.g. on a refuel linked from a transaction). */
export function validateFuelPatch(o: Record<string, unknown> | null, totalCost: number): FuelPatch | string {
  if (!o) return "Invalid request";
  const out: FuelPatch = {};
  if (o.liters !== undefined) {
    const l = num(o.liters);
    if (!(l > 0 && l <= 500)) return "Liters must be between 0 and 500";
    const perLiter = totalCost / l;
    if (perLiter < 0.1 || perLiter > 20) return "Price per liter looks wrong — check liters and total";
    out.liters = Math.round(l * 1000) / 1000;
  }
  if (o.odometerKm !== undefined) {
    if (o.odometerKm === null || o.odometerKm === "") out.odometerKm = null;
    else {
      const km = parseKm(o.odometerKm);
      if (km === null) return "Invalid odometer";
      out.odometerKm = km;
    }
  }
  if (o.station !== undefined) {
    out.station = typeof o.station === "string" ? o.station.replace(/[^\p{L}\p{N} .,'&()/-]/gu, "").trim().slice(0, 80) || null : null;
  }
  return Object.keys(out).length ? out : "Nothing to update";
}
