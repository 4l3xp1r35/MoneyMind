/**
 * Best-effort reader for the text of fuel invoices/receipts in PDF (Galp, BP, Repsol, Prio, …).
 * Used when no AI reader is configured. Every value is a suggestion the user reviews before saving.
 */

export interface FuelInvoice {
  date: string | null;          // YYYY-MM-DD
  liters: number | null;
  totalCost: number | null;     // EUR, VAT included
  pricePerLiter: number | null; // EUR/L
  fuelType: string | null;
  station: string | null;
}

// "GASOL95", "GASOLEO" and "COMBUSTIVEIS" are how pump receipts abbreviate and spell these
const FUEL_WORDS = /gas[oó]l|diesel|gpl\b|auto ?g[aá]s|combust[ií]ve(?:l|is)\b|adblue|sem chumbo|s\/chumbo|evologic|hi-?energy|ultimate|efitec|optimum|\bG-?95\b|\b95\b octanas|unleaded/i;

/** OCR on thermal receipts reads O as 0 inside words ("GAS0LE0"): fix it for word matching only. */
function wordsOnly(text: string): string {
  return text.replace(/(?<=[A-Za-zÀ-ÿ])0|0(?=[A-Za-zÀ-ÿ])/g, "O");
}

/** A readable fuel name from receipt wording ("GASOLEO" → "Gasóleo", "GASOL95" → "Gasolina 95"). */
function fuelTypeOf(words: string): string | null {
  const petrol = words.match(/gasol(?:ina)?\s*\D?\s*\d*?(95|98|100)\b|sem chumbo\s*(95|98)/i);
  if (petrol) return `Gasolina ${petrol[1] ?? petrol[2]}`;
  if (/gas[oó]leo|diesel/i.test(words)) return "Gasóleo";
  if (/gasolina|sem chumbo|unleaded/i.test(words)) return "Gasolina";
  if (/gpl|auto ?g[aá]s/i.test(words)) return "GPL";
  if (/adblue/i.test(words)) return "AdBlue";
  return null;
}

/**
 * The article line of a pump receipt: "19.71 041386 02 GASOLEO 2.029 40.00" (litres, code, article,
 * price/L, value). No units are printed, so it is recognised by its arithmetic: three decimal numbers
 * where litres × price ≈ value. Lines that name a fuel are tried first.
 */
function articleLine(text: string, words: string): { liters: number; price: number; value: number } | null {
  const raw = text.split("\n"), named = words.split("\n");
  const order = raw.map((_, i) => i).sort((a, b) => Number(FUEL_WORDS.test(named[b] ?? "")) - Number(FUEL_WORDS.test(named[a] ?? "")));
  for (const i of order) {
    const nums = [...raw[i].matchAll(/(?<![\d.,])\d{1,4}[.,]\d{2,3}(?![\d.,])/g)].map((m) => parseLocaleNumber(m[0])).filter((n): n is number => n !== null);
    for (let a = 0; a < nums.length; a++) for (let b = 0; b < nums.length; b++) for (let c = 0; c < nums.length; c++) {
      if (a === b || b === c || a === c) continue;
      const [liters, price, value] = [nums[a], nums[b], nums[c]];
      if (liters < 0.5 || liters > 500 || price < 0.3 || price > 5 || value < 0.5 || value > 5000) continue;
      if (Math.abs(liters * price - value) <= Math.max(0.02, value * 0.01)) return { liters, price, value };
    }
  }
  return null;
}
const STATIONS = ["Galp", "BP", "Repsol", "Prio", "Cepsa", "Moeve", "Shell", "Q8", "Alves Bandeira", "Intermarché", "Intermarche", "Leclerc", "Jumbo", "Auchan", "Continente", "Pingo Doce", "Petroprix", "Plenergy", "OZ Energia", "Tfuel"];

/** "1.234,56" / "1,689" / "35.52" / "1 234,56" → number */
export function parseLocaleNumber(s: string): number | null {
  let v = s.replace(/[\s€]/g, "");
  const lastComma = v.lastIndexOf(","), lastDot = v.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // the right-most separator is the decimal one
    v = lastComma > lastDot ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, "");
  } else if (lastComma > -1) v = v.replace(",", ".");
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const NUM = String.raw`\d{1,4}(?:[.\s]\d{3})*(?:[.,]\d{1,3})`;

function firstMatch(text: string, res: RegExp[], min: number, max: number): number | null {
  for (const re of res) {
    for (const m of text.matchAll(re)) {
      const n = parseLocaleNumber(m[1]);
      if (n !== null && n > min && n <= max) return n;
    }
  }
  return null;
}

function parseDate(text: string): string | null {
  const now = Date.now() + 86_400_000;
  const candidates: string[] = [];
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) candidates.push(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.matchAll(/\b(\d{2})[-/.](\d{2})[-/.](\d{4})\b/g)) candidates.push(`${m[3]}-${m[2]}-${m[1]}`);
  for (const c of candidates) {
    const t = Date.parse(c);
    const [y, mo, d] = c.split("-").map(Number);
    if (!isNaN(t) && t <= now && y >= 2000 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return c;
  }
  return null;
}

/** Returns null when the text doesn't look like a fuel invoice at all. */
export function parseFuelInvoiceText(raw: string): FuelInvoice | null {
  const text = raw.replace(/ /g, " ").replace(/[ \t]+/g, " ");
  const words = wordsOnly(text);
  if (!FUEL_WORDS.test(words)) return null;

  let liters = firstMatch(text, [
    new RegExp(String.raw`(${NUM})\s*(?:L|Lt|Lts|Ltr|Litros?)\b(?!\s*\/)`, "gi"),
    new RegExp(String.raw`(?:Litros?|Quantidade|Qtd\.?|Volume)\s*[:\-]?\s*(${NUM})`, "gi"),
  ], 0.5, 500);

  let pricePerLiter = firstMatch(text, [
    new RegExp(String.raw`(\d[.,]\d{2,4})\s*(?:€|EUR)?\s*\/\s*(?:L|Lt|Litro)\b`, "gi"),
    new RegExp(String.raw`(?:Pre[cç]o\s*(?:\/\s*L|unit[aá]rio|por litro|unit\.?)|P\.\s*Unit\.?)\s*[:\-]?\s*(?:€\s*)?(\d[.,]\d{2,4})`, "gi"),
  ], 0.3, 5);

  // Pump receipts: litres and price only appear as columns of the article line
  const article = articleLine(text, words);
  if (article) {
    liters ??= article.liters;
    pricePerLiter ??= article.price;
  }

  // Prefer explicit totals; take the largest plausible one (sub-totals before VAT are smaller).
  // "TOTAL A PAGAR: EUR 40.00" puts the currency after the colon.
  const totals: number[] = [];
  for (const m of text.matchAll(new RegExp(String.raw`Total(?:\s*(?:a\s*pagar|documento|geral|c\/\s*IVA|com\s*IVA|EUR|€))*\s*[:\-]?\s*(?:(?:€|EUR)\s*)?(${NUM})`, "gi"))) {
    const n = parseLocaleNumber(m[1]);
    if (n !== null && n > 0 && n <= 5000) totals.push(n);
  }
  let totalCost = totals.length ? Math.max(...totals) : article?.value ?? null;

  // Fill the third value from the other two
  if (totalCost === null && liters !== null && pricePerLiter !== null) totalCost = Math.round(liters * pricePerLiter * 100) / 100;
  if (liters === null && totalCost !== null && pricePerLiter !== null) liters = Math.round((totalCost / pricePerLiter) * 100) / 100;
  if (pricePerLiter === null && liters !== null && totalCost !== null) pricePerLiter = Math.round((totalCost / liters) * 1000) / 1000;

  if (liters === null && totalCost === null) return null;

  // Short names need word boundaries ("BP"); longer ones may come glued to other words from OCR ("GALPENERGIA")
  const station = STATIONS.find((s) => new RegExp(s.length <= 3 ? String.raw`\b${s}\b` : s, "i").test(words)) ?? null;
  const fuelType = fuelTypeOf(words);

  return { date: parseDate(text), liters, totalCost, pricePerLiter, fuelType, station };
}

/** `{ ids: string[] }` from a request body — at most `max` non-empty strings. */
export function parseIds(body: unknown, max = 5000): string[] | null {
  const ids = (body as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > max) return null;
  const clean = [...new Set(ids.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64))];
  return clean.length ? clean : null;
}
