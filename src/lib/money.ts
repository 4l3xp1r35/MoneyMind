import { intlLocale } from "@/lib/i18n/dictionaries";

/** The app's currency. Wallets have no currency of their own; everything is EUR. */
export const CURRENCY = "EUR";

type Sign = "auto" | "always" | "never";

/**
 * Formats an amount for the active language: "1 234,56 €" in Portuguese, "€1,234.56" in English.
 * `sign: "always"` prefixes + or − (a real minus sign, not a hyphen); "never" prints the absolute value.
 * Cents are always shown: amounts are never rounded for display.
 */
export function formatMoney(n: number, { sign = "auto", currency = CURRENCY }: { sign?: Sign; currency?: string } = {}): string {
  const body = new Intl.NumberFormat(intlLocale(), { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(Math.abs(n));
  if (sign === "never") return body;
  if (n < 0) return `−${body}`;
  return sign === "always" ? `+${body}` : body;
}

/** Short form for chart axes only ("1,2 mil €" / "€1.2K"): a visual scale, never a figure to read. */
export function formatMoneyCompact(n: number): string {
  return new Intl.NumberFormat(intlLocale(), { style: "currency", currency: CURRENCY, notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** True when the active language writes the currency symbol after the number ("12,50 €"). */
export function currencyAfterAmount(): boolean {
  const parts = new Intl.NumberFormat(intlLocale(), { style: "currency", currency: CURRENCY }).formatToParts(1);
  return parts.findIndex((p) => p.type === "currency") > parts.findIndex((p) => p.type === "integer");
}

/** The active language's decimal separator ("," in Portuguese, "." in English). */
export function decimalSeparator(): string {
  return new Intl.NumberFormat(intlLocale()).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
}

/** An amount as typed into a field: "12,50" in Portuguese, "12.50" in English, no grouping. */
export function amountToInput(n: number): string {
  return n.toFixed(2).replace(".", decimalSeparator());
}

export type ParsedAmount = { ok: true; value: number } | { ok: false; reason: "empty" | "invalid" | "decimals" | "zero" };

/**
 * Reads a typed amount whatever keyboard produced it: "12,50", "12.50", "1.234,56", "1,234.56", "€ 12".
 * A lone comma or dot is the decimal mark; with both, the last one is. More than 2 decimals is rejected
 * rather than silently rounded.
 */
export function parseAmount(raw: string): ParsedAmount {
  const s = raw.replace(/[\s  €]/g, "");
  if (!s) return { ok: false, reason: "empty" };
  if (!/^\d[\d.,]*$/.test(s) && !/^[.,]\d+$/.test(s)) return { ok: false, reason: "invalid" };

  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  let normalised: string;
  if (lastComma >= 0 && lastDot >= 0) {
    const dec = lastComma > lastDot ? "," : ".";
    const group = dec === "," ? "." : ",";
    normalised = s.split(group).join("").replace(dec, ".");
  } else {
    const mark = lastComma >= 0 ? "," : ".";
    const count = s.split(mark).length - 1;
    // "1.234.567" → grouping only; "12,5" / "12.50" → decimal
    normalised = count > 1 ? s.split(mark).join("") : s.replace(mark, ".");
  }
  if (!/^\d*(\.\d*)?$/.test(normalised) || normalised === ".") return { ok: false, reason: "invalid" };
  const decimals = normalised.split(".")[1] ?? "";
  if (decimals.length > 2) return { ok: false, reason: "decimals" };
  const value = Number(normalised);
  if (!Number.isFinite(value)) return { ok: false, reason: "invalid" };
  if (value <= 0) return { ok: false, reason: "zero" };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

/** Today (or `d`) as YYYY-MM-DD in the user's own time zone, not UTC. */
export function localDateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Parses a YYYY-MM-DD key as a local calendar day (new Date("2026-12-07") would be UTC midnight). */
export function dateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
