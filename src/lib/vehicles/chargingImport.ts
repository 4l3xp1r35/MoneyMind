import type { Cell, Grid } from "@/lib/xlsx/readXlsx";

/** One charging session ready to send to the API (dates as ISO strings in UTC). */
export interface ParsedSession {
  startAt: string;
  endAt: string | null;
  durationMin: number;
  energyKwh: number;
  cardNo: string | null;
}

export interface ChargingExport {
  source: string;          // e.g. "VDL POWER"
  deviceId: string | null;
  owner: string | null;    // account / installation name in the header
  utcOffsetMin: number;    // offset of the times in the file, from "(UTC+0)"
  sessions: ParsedSession[];
  skippedEmpty: number;    // sessions with 0 kWh (aborted / still running)
  skippedInvalid: number;  // rows we couldn't read
}

export class ChargingImportError extends Error {}

const str = (c: Cell | undefined) => (c === null || c === undefined ? "" : String(c).trim());

/** "(UTC+0)", "(UTC+01:00)", "(UTC-3)" → offset in minutes. */
function parseUtcOffset(header: string): number {
  const m = header.match(/UTC\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i);
  if (!m) return 0;
  const mins = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === "-" ? -mins : mins;
}

/** Excel serial (days since 1899-12-30) or "2026/11/29 22:44" / "2026-11-29 22:44:05" in the file's offset → Date (UTC). */
function parseDateTime(c: Cell | undefined, offsetMin: number): Date | null {
  if (typeof c === "number") {
    if (c < 20000 || c > 80000) return null; // 1954–2119: anything else isn't a plausible date
    return new Date(Math.round((c - 25569) * 86400_000) - offsetMin * 60_000);
  }
  const m = str(c).match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? "0"].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const local = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  if (local.getUTCDate() !== d || local.getUTCFullYear() < 2000 || local.getUTCFullYear() > 2100) return null; // e.g. 31 Feb
  return new Date(local.getTime() - offsetMin * 60_000);
}

/** "8hour53minute", "1day2hours", "1h 5m", "02:15" or a number of minutes → minutes. */
function parseDuration(c: Cell | undefined): number | null {
  if (typeof c === "number") return c >= 0 && c < 100_000 ? Math.round(c) : null;
  const s = str(c).toLowerCase();
  if (!s) return null;
  const hm = s.match(/^(\d{1,3}):(\d{2})(?::\d{2})?$/);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  let total = 0, found = false;
  for (const m of s.matchAll(/(\d{1,5})\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/g)) {
    const n = Number(m[1]), u = m[2];
    found = true;
    if (u.startsWith("d")) total += n * 1440;
    else if (u.startsWith("h")) total += n * 60;
    else if (u.startsWith("m")) total += n;
    // seconds are ignored
  }
  return found ? total : null;
}

function parseEnergy(c: Cell | undefined): number | null {
  const n = typeof c === "number" ? c : Number(str(c).replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 1000) / 1000 : null;
}

/** Value next to a label anywhere above the table, e.g. "Device ID" | "9b03…". */
function labelValue(grid: Grid, upTo: number, label: RegExp): string | null {
  for (let r = 0; r < upTo; r++) {
    const row = grid[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      if (label.test(str(row[c]))) {
        const v = str(row[c + 1]);
        if (v) return v;
      }
    }
  }
  return null;
}

/**
 * Reads a charger export laid out like VDL POWER's:
 *   header rows (brand, owner, Device ID, Export time) then a table with
 *   Start time(UTC+0) | End time(UTC+0) | Charging time | Charge energy(kWh) | Card No
 * Columns are found by their titles, so the order and position don't matter.
 */
export function parseChargingExport(grid: Grid): ChargingExport {
  const headerRow = grid.findIndex((row) =>
    row.some((c) => /start\s*time|in[ií]cio/i.test(str(c))) && row.some((c) => /energy|kwh|energia/i.test(str(c))));
  if (headerRow < 0) throw new ChargingImportError("header not found");

  const header = grid[headerRow].map(str);
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const cStart = col(/start\s*time|in[ií]cio/i);
  const cEnd = col(/end\s*time|fim/i);
  const cDur = col(/charging\s*time|duration|dura[cç][aã]o/i);
  const cKwh = col(/energy|kwh|energia/i);
  const cCard = col(/card/i);
  const offset = parseUtcOffset(header[cStart] ?? "");

  const sessions: ParsedSession[] = [];
  let skippedEmpty = 0, skippedInvalid = 0;
  const seen = new Set<string>();

  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    if (row.every((c) => str(c) === "")) continue;

    const start = parseDateTime(row[cStart], offset);
    const energy = parseEnergy(row[cKwh]);
    if (!start || energy === null) { skippedInvalid++; continue; }
    if (energy === 0) { skippedEmpty++; continue; }

    const end = cEnd >= 0 ? parseDateTime(row[cEnd], offset) : null;
    const validEnd = end && end.getTime() >= start.getTime() ? end : null;
    let duration = cDur >= 0 ? parseDuration(row[cDur]) : null;
    if (duration === null && validEnd) duration = Math.round((validEnd.getTime() - start.getTime()) / 60_000);

    const key = start.toISOString();
    if (seen.has(key)) continue; // same session twice in one file
    seen.add(key);

    const card = cCard >= 0 ? str(row[cCard]).slice(0, 64) : "";
    sessions.push({
      startAt: key,
      endAt: validEnd ? validEnd.toISOString() : null,
      durationMin: Math.max(0, Math.min(duration ?? 0, 10_080)),
      energyKwh: energy,
      cardNo: card || null,
    });
  }

  const brand = str(grid[0]?.find((c) => str(c) !== "" && !/device\s*id/i.test(str(c))));
  return {
    source: (brand || "Charger").slice(0, 40),
    deviceId: labelValue(grid, headerRow, /device\s*id/i)?.slice(0, 64) ?? null,
    owner: str(grid[1]?.find((c) => str(c) !== "" && !/export\s*time/i.test(str(c)))) || null,
    utcOffsetMin: offset,
    sessions: sessions.sort((a, b) => a.startAt.localeCompare(b.startAt)),
    skippedEmpty,
    skippedInvalid,
  };
}
