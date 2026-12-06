/**
 * Charging prices over time. A vehicle has a list of tariffs, each valid from a date on:
 * a single price per kWh, or a dual one ("bi-horário": cheaper off-peak hours).
 * A session is costed with the tariff in force on the day it started — unless the user
 * typed what was actually paid (`cost`, e.g. at a public station), which always wins.
 *
 * Pure functions: used by the API (expenses, totals) and the pages (estimates).
 */

export interface Tariff {
  id?: string;
  /** First day it applies, "YYYY-MM-DD" (local) */
  validFrom: string;
  /** Single price, or the peak ("fora de vazio") price when dual */
  price: number;
  dual: boolean;
  offPeakPrice: number | null;
  /** Off-peak window in minutes from midnight, e.g. 22:00 → 1320, 08:00 → 480 */
  offPeakStart: number | null;
  offPeakEnd: number | null;
}

export interface CostableSession { startAt: string | Date; durationMin: number; energyKwh: number; cost?: number | null }

/** Time zone used for "which day" and "which hour" (the app is used in Portugal). */
export const TARIFF_TIME_ZONE = process.env.NEXT_PUBLIC_APP_TIME_ZONE || "Europe/Lisbon";

export const DEFAULT_OFF_PEAK = { start: 22 * 60, end: 8 * 60 };

const parts = (d: Date) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TARIFF_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) };
};

/** Local day ("YYYY-MM-DD") of a moment. */
export const localDay = (d: Date) => parts(d).day;

/** The tariff in force on a day (tariffs in any order). */
export function tariffOn(day: string, tariffs: Tariff[]): Tariff | null {
  let best: Tariff | null = null;
  for (const t of tariffs) if (t.validFrom <= day && (!best || t.validFrom > best.validFrom)) best = t;
  return best;
}

const inWindow = (m: number, start: number, end: number) => (start <= end ? m >= start && m < end : m >= start || m < end);

/**
 * Share of a session that falls in the off-peak window (0–1), assuming steady power.
 * Sessions without a duration count by their start time.
 */
export function offPeakShare(startAt: Date, durationMin: number, start: number, end: number): number {
  const first = parts(startAt).minute;
  if (!(durationMin > 0)) return inWindow(first, start, end) ? 1 : 0;
  const step = durationMin > 600 ? 10 : 5;
  let inside = 0, total = 0;
  for (let t = 0; t < durationMin; t += step) {
    const len = Math.min(step, durationMin - t);
    if (inWindow((first + t + len / 2) % 1440, start, end)) inside += len;
    total += len;
  }
  return total ? inside / total : 0;
}

/** Effective price per kWh of a session under a tariff. */
export function sessionPrice(s: CostableSession, tariff: Tariff): number {
  if (!tariff.dual || tariff.offPeakPrice === null) return tariff.price;
  const share = offPeakShare(new Date(s.startAt), s.durationMin, tariff.offPeakStart ?? DEFAULT_OFF_PEAK.start, tariff.offPeakEnd ?? DEFAULT_OFF_PEAK.end);
  return share * tariff.offPeakPrice + (1 - share) * tariff.price;
}

/** Cost of one session in EUR (rounded to cents): the amount paid if known, else kWh × tariff. */
export function sessionCost(s: CostableSession, tariffs: Tariff[]): number {
  if (s.cost !== null && s.cost !== undefined) return Math.round(s.cost * 100) / 100;
  const tariff = tariffOn(localDay(new Date(s.startAt)), tariffs);
  return tariff ? Math.round(s.energyKwh * sessionPrice(s, tariff) * 100) / 100 : 0;
}

/** "22:00" ↔ 1320 */
export const minutesToHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const hmToMinutes = (v: string): number | null => {
  const m = v.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};

/** Database row → Tariff (Decimal → number). */
export function tariffFromRow(r: { id: string; validFrom: string; price: unknown; dual: boolean; offPeakPrice: unknown; offPeakStart: number | null; offPeakEnd: number | null }): Tariff {
  return {
    id: r.id, validFrom: r.validFrom, price: Number(r.price), dual: r.dual,
    offPeakPrice: r.offPeakPrice === null || r.offPeakPrice === undefined ? null : Number(r.offPeakPrice),
    offPeakStart: r.offPeakStart, offPeakEnd: r.offPeakEnd,
  };
}
