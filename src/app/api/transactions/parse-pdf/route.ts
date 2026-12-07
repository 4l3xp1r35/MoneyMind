import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";

// ── Upload limits (a folder import sends one request per statement) ──
const MAX_FILE_SIZE = 3 * 1024 * 1024;                      // 3 MB decoded (base64 stays under Vercel's 4.5 MB body limit)
const MAX_BASE64_LENGTH = Math.ceil(MAX_FILE_SIZE / 3) * 4; // exact base64 length of a 3 MB file
const MAX_BODY_BYTES = MAX_BASE64_LENGTH + 4096;            // + room for the JSON wrapper and file name
const MAX_PAGES = 100;                                      // bank statements are short; huge page counts are abuse
const MAX_TEXT_LENGTH = 2_000_000;                          // characters of extracted text we're willing to scan
const MAX_LINE_LENGTH = 1_000;                              // longer lines aren't statement rows (and could slow the regexes)
const PARSE_TIMEOUT_MS = 20_000;
const RATE_LIMIT = { count: 60, windowMs: 10 * 60_000 };    // PDFs per user per 10 minutes
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

// DD-MM-YYYY (10 chars exactly)
const DATE10_RE = /^(\d{2})-(\d{2})-(\d{4})/;

function parseDate10(s: string): string | null {
  const m = s.match(DATE10_RE);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

// Parse a Portuguese amount string like "-35,63" or "1.065,84" → number
function parsePortugueseAmount(s: string): number {
  // Remove thousand separators (period), replace decimal comma with dot
  const clean = s.replace(/\./g, "").replace(",", ".");
  return parseFloat(clean);
}

interface ParsedRow {
  date: string;
  amount: number;
  description: string;
  /** Set when the statement lets us tell debits from credits (e.g. via the running balance). */
  direction?: "INCOME" | "EXPENSE";
  /** Movement between the user's own accounts (e.g. currency exchange) — imported unselected by default. */
  internal?: boolean;
  /** Statement section the row belongs to, for statements covering several accounts (e.g. "Conta Pessoal (USD)"). */
  account?: string;
  /** Both legs of the same internal movement share this id, so they can be imported as one transfer. */
  pairId?: string;
}

/** Runs every known statement layout and keeps the one that finds the most transactions. */
function extractRows(text: string): ParsedRow[] {
  const candidates = [extractRowsDashDates(text), extractRowsActivoBank(text), extractRowsRevolut(text)];
  return candidates.reduce((best, rows) => (rows.length > best.length ? rows : best), [] as ParsedRow[]);
}

// ── Layout: ActivoBank / Millennium BCP "Extrato Combinado" ───────────────────
// Period header:  EXTRATO DE 2026/11/02 A 2026/11/30
// Movement lines: 11.05 11.05 TRF. P/O Fulano 700.00 700.00
//                 (MM.DD launch date, MM.DD value date, description, amount, running balance)
// Debit vs credit sit in separate columns that collapse in the extracted text, so the
// direction is inferred from how the running balance moves.

const AB_PERIOD_RE = /EXTRATO DE (\d{4})\/(\d{2})\/\d{2} A (\d{4})\/(\d{2})\/\d{2}/;
const AB_NUM = String.raw`-?\d{1,3}(?:[ ,]?\d{3})*\.\d{2}-?`;
const AB_LINE_RE = new RegExp(String.raw`^(\d{2})\.(\d{2})\s+\d{2}\.\d{2}\s+(.+?)\s+(${AB_NUM})\s+(${AB_NUM})$`);
const AB_OPENING_RE = new RegExp(String.raw`^SALDO INICIAL\s+(${AB_NUM})$`);

function parseDotAmount(s: string): number {
  const negative = s.startsWith("-") || s.endsWith("-");
  const n = parseFloat(s.replace(/[-\s,]/g, ""));
  return negative ? -n : n;
}

function extractRowsActivoBank(text: string): ParsedRow[] {
  const period = text.match(AB_PERIOD_RE);
  if (!period) return [];
  const startYear = Number(period[1]), startMonth = Number(period[2]);
  const endYear   = Number(period[3]);

  const rows: ParsedRow[] = [];
  let balance: number | null = null;

  for (const raw of text.split("\n")) {
    const line = raw.trim();

    // Each account section in a combined statement starts with its own opening balance
    const opening = line.match(AB_OPENING_RE);
    if (opening) { balance = parseDotAmount(opening[1]); continue; }

    const m = line.match(AB_LINE_RE);
    if (!m) continue;

    const month = Number(m[1]), day = Number(m[2]);
    // Statements spanning a year boundary (e.g. Dec→Jan): months before the start month belong to the end year
    const year = month >= startMonth ? startYear : endYear;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (isNaN(date.getTime()) || date.getUTCMonth() !== month - 1) continue;

    const amount     = Math.abs(parseDotAmount(m[4]));
    const newBalance = parseDotAmount(m[5]);
    if (!amount) continue;

    let direction: ParsedRow["direction"];
    if (balance !== null) {
      const delta = Math.round((newBalance - balance) * 100) / 100;
      if (Math.abs(delta - amount) < 0.005) direction = "INCOME";
      else if (Math.abs(delta + amount) < 0.005) direction = "EXPENSE";
    }
    // No usable balance: an explicit minus sign still marks a debit
    if (!direction && parseDotAmount(m[4]) < 0) direction = "EXPENSE";
    balance = newBalance;

    rows.push({
      date: date.toISOString(),
      amount,
      description: m[3].replace(/\s{2,}/g, " ").trim().slice(0, 300),
      direction,
    });
  }

  return rows;
}

// ── Layout: Revolut "Extrato personalizado" (PT) ──────────────────────────────
// Movement lines: 7 de jan. de 2026 Amazon Comerciante -235,06€ 7,69€ 0,00€ 0,00€ 0,00€
//   (date, description, Revolut category, signed amount, balance, taxes, fees)
// Long descriptions wrap onto the following lines, before the category and amounts.
// Non-EUR accounts show the EUR value followed by the original currency: -17,05€ -20,00$ …
// We take the EUR value, and the sign gives the direction ("-" = expense).

const RV_MONTHS: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};
const RV_DATE_RE = /^(\d{1,2}) de ([a-zç]{3})\. de (\d{4})\b/i;
const RV_ROW_RE  = /^(\d{1,2}) de ([a-zç]{3})\. de (\d{4})\s+(.+?)\s+(-?\d{1,3}(?:\.\d{3})*,\d{2})€\s+(?:-?[\d.]+,\d{2}\S\s+)?-?\d{1,3}(?:\.\d{3})*,\d{2}€/i;
const RV_ACCOUNT_RE = /^Conta\s.+\([A-Z]{3}\)$/;  // section heading, e.g. "Conta Pessoal (EUR)"
const RV_CATEGORIES = /\s+(Comerciante|Carregar|Câmbio|Outros|Transferências?|Reembolso|Levantamento|Juros|Taxas?|Investimentos?|Cashback|Poupança|Recompensas?)$/i;

function extractRowsRevolut(text: string): ParsedRow[] {
  if (!/Revolut/i.test(text)) return [];

  // Rebuild one record per movement: a record starts at a date line; wrapped lines join it
  const records: { text: string; account?: string }[] = [];
  let current: string | null = null;
  let account: string | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (RV_ACCOUNT_RE.test(line)) {
      if (current) records.push({ text: current, account });
      current = null;
      account = line;
    } else if (RV_DATE_RE.test(line)) {
      if (current) records.push({ text: current, account });
      current = line;
    } else if (/^Total\b/.test(line)) {
      if (current) records.push({ text: current, account });
      current = null;
    } else if (current !== null) {
      current += " " + line;
    }
  }
  if (current) records.push({ text: current, account });

  const rows: ParsedRow[] = [];
  for (const { text: rec, account } of records) {
    // Page header "1 de jan. de 2026 - 4 de dez. de 2026" is a period, not a movement
    if (/^\d{1,2} de [a-zç]{3}\. de \d{4}\s+-\s+\d/i.test(rec)) continue;
    const m = rec.match(RV_ROW_RE);
    if (!m) continue;

    const month = RV_MONTHS[m[2].toLowerCase()];
    if (!month) continue;
    const day = Number(m[1]), year = Number(m[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (isNaN(date.getTime()) || date.getUTCDate() !== day) continue;

    const signed = parsePortugueseAmount(m[5]);
    if (!signed) continue;

    const description = m[4].replace(RV_CATEGORIES, "").replace(/\s{2,}/g, " ").trim();

    rows.push({
      date: date.toISOString(),
      amount: Math.abs(signed),
      description: description.slice(0, 300),
      direction: signed < 0 ? "EXPENSE" : "INCOME",
      internal: /^Conversão cambial/i.test(description),
      account,
    });
  }

  pairInternalMoves(rows);
  return rows;
}

/**
 * Links the two legs of each currency exchange: same day, same description, opposite
 * directions, different accounts. Amounts differ slightly (exchange spread), so each
 * outgoing leg takes the closest incoming one.
 */
function pairInternalMoves(rows: ParsedRow[]) {
  let n = 0;
  const open = rows.filter((r) => r.internal && r.account && r.direction);
  for (const out of open) {
    if (out.direction !== "EXPENSE" || out.pairId) continue;
    let best: ParsedRow | undefined;
    for (const inc of open) {
      if (inc.pairId || inc.direction !== "INCOME" || inc.account === out.account) continue;
      if (inc.date !== out.date || inc.description !== out.description) continue;
      if (!best || Math.abs(inc.amount - out.amount) < Math.abs(best.amount - out.amount)) best = inc;
    }
    if (best) out.pairId = best.pairId = `pair-${++n}`;
  }

  // A currency exchange is described only by its two currencies, from → to ("EUR->USD"):
  // the bank's own wording ("Conversão cambial…") adds nothing and hides which way it went.
  const currencyOf = (account?: string) => account?.match(/\(([A-Z]{3})\)\s*$/)?.[1];
  const byPair = new Map<string, ParsedRow[]>();
  for (const r of rows) if (r.pairId) byPair.set(r.pairId, [...(byPair.get(r.pairId) ?? []), r]);
  for (const legs of byPair.values()) {
    const from = currencyOf(legs.find((l) => l.direction === "EXPENSE")?.account);
    const to = currencyOf(legs.find((l) => l.direction === "INCOME")?.account);
    if (from && to && from !== to) for (const l of legs) l.description = `${from}->${to}`;
  }
  // A leg whose other side isn't in this statement: its own currency plus the other one named in the text
  for (const r of rows) {
    if (!r.internal || r.pairId) continue;
    const own = currencyOf(r.account);
    const other = [...r.description.matchAll(/\b([A-Z]{3})\b/g)].map((m) => m[1]).find((c) => c !== own);
    if (own && other) r.description = r.direction === "EXPENSE" ? `${own}->${other}` : `${other}->${own}`;
  }
}

// ── Layout: DD-MM-YYYY dates with Portuguese amounts (1.234,56) ────────────────

function extractRowsDashDates(text: string): ParsedRow[] {
  const rows: ParsedRow[] = [];

  // Collapse multi-line entries: join lines that don't start with a date onto the previous line
  const rawLines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const lines: string[] = [];
  for (const line of rawLines) {
    if (DATE10_RE.test(line) || lines.length === 0) {
      lines.push(line);
    } else {
      // continuation of previous line
      lines[lines.length - 1] += " " + line;
    }
  }

  // Amount pattern: optional sign, digits with optional thousands separator, comma + 2 decimals
  const AMOUNT_RE = /(-?\d{1,3}(?:\.\d{3})*,\d{2})/g;

  for (const line of lines) {
    // Must start with DD-MM-YYYY
    if (!DATE10_RE.test(line)) continue;

    const isoDate = parseDate10(line);
    if (!isoDate) continue;

    // Skip the first date (mov date) and possibly second date (value date, also 10 chars + separator)
    let rest = line.slice(10).trimStart(); // skip first date
    if (DATE10_RE.test(rest)) rest = rest.slice(10).trimStart(); // skip second date if present

    // Find all amounts on the line
    const amounts = [...rest.matchAll(AMOUNT_RE)].map((m) => m[1]);
    if (amounts.length < 2) continue; // need at least amount + balance

    // Second-to-last = transaction amount, last = running balance
    const amountStr = amounts[amounts.length - 2];
    const amount = parsePortugueseAmount(amountStr);
    if (isNaN(amount) || amount === 0) continue;

    // Description = everything between dates and the first amount
    const firstAmountIdx = rest.indexOf(amounts[0]);
    const rawDesc = rest
      .slice(0, firstAmountIdx)
      .replace(/[|·•\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();

    rows.push({
      date: isoDate,
      amount: Math.abs(amount),
      description: rawDesc.slice(0, 300),
      // Signed statement: "-35,63" is a debit, an unsigned amount is a credit
      direction: amount < 0 ? "EXPENSE" : "INCOME",
    });
  }

  return rows;
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Throttle per user: a folder import is many requests, but it shouldn't become a way to hammer the parser
  const limited = rateLimit(`parse-pdf:${session.user.id}`, RATE_LIMIT.count, RATE_LIMIT.windowMs);
  if (!limited.ok) {
    return NextResponse.json(
      { error: `Demasiados PDFs num curto espaço de tempo. Tenta novamente daqui a ${limited.retryAfterSec} s.` },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } },
    );
  }

  // Refuse oversized bodies before reading them into memory
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES)
    return NextResponse.json({ error: "File too large. Maximum size is 3 MB" }, { status: 413 });

  try {
    // The client sends the PDF as base64 inside JSON. Multipart uploads were
    // arriving with corrupted binary on Vercel ("bad XRef entry"), while
    // base64 text survives any re-encoding along the way.
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) // content-length can be missing or wrong (chunked uploads)
      return NextResponse.json({ error: "File too large. Maximum size is 3 MB" }, { status: 413 });

    let body: { name?: unknown; data?: unknown } | null = null;
    try { body = JSON.parse(raw); } catch { /* handled below */ }
    if (!body || typeof body !== "object" || typeof body.data !== "string" || !body.data)
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });

    // The name is only used for this check — it is never logged, stored or used as a path
    if (body.name !== undefined && (typeof body.name !== "string" || body.name.length > 255 || !body.name.toLowerCase().endsWith(".pdf")))
      return NextResponse.json({ error: "Only PDF files are allowed" }, { status: 400 });

    if (body.data.length > MAX_BASE64_LENGTH)
      return NextResponse.json({ error: "File too large. Maximum size is 3 MB" }, { status: 413 });
    // Buffer.from silently skips invalid characters, so validate the encoding explicitly
    if (body.data.length % 4 !== 0 || !BASE64_RE.test(body.data))
      return NextResponse.json({ error: "O ficheiro não é um PDF válido." }, { status: 400 });

    const buffer = Buffer.from(body.data, "base64");
    if (buffer.length > MAX_FILE_SIZE)
      return NextResponse.json({ error: "File too large. Maximum size is 3 MB" }, { status: 413 });

    // Verify PDF magic bytes (%PDF-)
    if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-")
      return NextResponse.json({ error: "O ficheiro não é um PDF válido." }, { status: 400 });

    let data: { text: string; numpages: number };
    try {
      // unpdf ships a serverless build of modern pdf.js. pdf-parse bundled
      // pdf.js from 2017 and failed with random parse errors on Vercel.
      const { extractText, getDocumentProxy } = await import("unpdf");
      // isEvalSupported is still honoured by pdf.js 5 at runtime but no longer in its typings
      const pdfOptions = {
        isEvalSupported: false,     // never compile code from PDF content (defence against CVE-2024-4367-style bugs)
        disableFontFace: true,      // text extraction doesn't need fonts loaded
        useSystemFonts: false,
        stopAtErrors: false,
      } as Parameters<typeof getDocumentProxy>[1];
      const pdf = await withTimeout(getDocumentProxy(new Uint8Array(buffer), pdfOptions), PARSE_TIMEOUT_MS);
      try {
        if (pdf.numPages > MAX_PAGES) {
          return NextResponse.json({ error: `O PDF tem demasiadas páginas (máx. ${MAX_PAGES}).` }, { status: 413 });
        }
        const { totalPages, text } = await withTimeout(extractText(pdf, { mergePages: true }), PARSE_TIMEOUT_MS);
        data = { text, numpages: totalPages };
      } finally {
        // Free the parsed document (and its worker resources) even on errors/timeouts
        void (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => {});
      }
    } catch (err) {
      console.error("PDF text extraction failed:", err instanceof Error ? err.message : err);
      return NextResponse.json(
        { error: "Não foi possível ler o PDF. O ficheiro pode estar protegido por palavra-passe ou corrompido." },
        { status: 422 }
      );
    }

    if (!data.text || data.text.trim().length < 20) {
      return NextResponse.json(
        { error: "O PDF não contém texto extraível. Pode ser um documento digitalizado (imagem). Tenta exportar o extrato diretamente do banco em formato PDF ou CSV." },
        { status: 422 }
      );
    }

    // Cap the work the statement regexes can be made to do by a crafted PDF
    const safeText = data.text
      .slice(0, MAX_TEXT_LENGTH)
      .split("\n")
      .filter((l) => l.length <= MAX_LINE_LENGTH)
      .join("\n");
    const rows = extractRows(safeText);

    if (rows.length === 0) {
      return NextResponse.json(
        {
          error: "Não foram encontradas transações neste PDF. O formato deste extrato ainda não é suportado. Tenta exportar o extrato em CSV.",
          pageCount: data.numpages,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({ rows, pageCount: data.numpages });
  } catch (err) {
    console.error("PDF parse error:", err);
    return NextResponse.json({ error: "Erro interno ao processar o PDF. Tenta novamente." }, { status: 500 });
  }
}
