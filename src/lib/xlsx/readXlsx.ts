/**
 * Minimal, defensive .xlsx reader for the browser — no third-party dependency.
 *
 * An .xlsx file is a ZIP archive of XML files. We only extract the three parts needed to read
 * the first worksheet, and guard against hostile files:
 *  - size caps on the upload, on every entry (declared AND actual bytes while inflating → zip bombs),
 *    on the number of entries, rows and columns;
 *  - encrypted / ZIP64 / unknown-compression archives are rejected;
 *  - XML containing a DOCTYPE/ENTITY is rejected (no entity-expansion tricks), and it's parsed with
 *    the browser's DOMParser, which never loads external resources;
 *  - cell values are returned as plain strings/numbers — nothing is evaluated (formulas are ignored,
 *    only their cached values are read).
 */

export type Cell = string | number | null;
export type Grid = Cell[][];

export const XLSX_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  maxEntries: 2000,
  maxEntryBytes: 20 * 1024 * 1024, // uncompressed size of any single XML part
  maxRows: 20_000,
  maxCols: 64,
  maxCellChars: 1000,
} as const;

export class XlsxError extends Error {}

// ── ZIP ───────────────────────────────────────────────────────────────────────

interface ZipEntry { name: string; method: number; compSize: number; size: number; localOffset: number; flags: number }

function readEntries(buf: Uint8Array): Map<string, ZipEntry> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // End of central directory: last 22 bytes + up to 64 KB of comment
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new XlsxError("not a zip");

  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new XlsxError("zip64 not supported");
  if (count > XLSX_LIMITS.maxEntries) throw new XlsxError("too many entries");
  if (cdOffset + cdSize > buf.length) throw new XlsxError("corrupt zip");

  const entries = new Map<string, ZipEntry>();
  let p = cdOffset;
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || dv.getUint32(p, true) !== 0x02014b50) throw new XlsxError("corrupt zip");
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = decoder.decode(buf.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { name, method, compSize, size, localOffset, flags });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new XlsxError("browser not supported");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    // The declared size can lie: count real output and stop a zip bomb early
    if (total > limit) { await reader.cancel(); throw new XlsxError("entry too large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

async function extract(buf: Uint8Array, entry: ZipEntry): Promise<string> {
  if (entry.flags & 0x1) throw new XlsxError("encrypted file");
  if (entry.size > XLSX_LIMITS.maxEntryBytes || entry.compSize > buf.length) throw new XlsxError("entry too large");
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const lp = entry.localOffset;
  if (lp + 30 > buf.length || dv.getUint32(lp, true) !== 0x04034b50) throw new XlsxError("corrupt zip");
  const start = lp + 30 + dv.getUint16(lp + 26, true) + dv.getUint16(lp + 28, true);
  const end = start + entry.compSize;
  if (end > buf.length) throw new XlsxError("corrupt zip");
  const raw = buf.subarray(start, end);

  let bytes: Uint8Array;
  if (entry.method === 0) bytes = raw;
  else if (entry.method === 8) bytes = await inflateRaw(raw, XLSX_LIMITS.maxEntryBytes);
  else throw new XlsxError("unsupported compression");
  if (bytes.length > XLSX_LIMITS.maxEntryBytes) throw new XlsxError("entry too large");
  return new TextDecoder("utf-8").decode(bytes);
}

// ── XML ───────────────────────────────────────────────────────────────────────

function parseXml(text: string): Document {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new XlsxError("unexpected DTD in xlsx");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new XlsxError("invalid xml");
  return doc;
}

/** Elements by local name, ignoring namespace prefixes. */
const byName = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS("*", name));

/** "AB12" → column index 27 (0-based). */
function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const clip = (s: string) => s.slice(0, XLSX_LIMITS.maxCellChars);

/** Reads the first worksheet of an .xlsx file into a grid of strings/numbers. */
export async function readXlsxGrid(file: File): Promise<Grid> {
  if (file.size > XLSX_LIMITS.maxFileBytes) throw new XlsxError("file too large");
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new XlsxError("not an xlsx file"); // "PK"

  const entries = readEntries(buf);

  // Resolve the first sheet through the workbook relationships (fallback: sheet1.xml)
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = entries.get("xl/workbook.xml");
  const rels = entries.get("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const first = byName(parseXml(await extract(buf, wb)), "sheet")[0];
    const rid = first?.getAttribute("r:id") ?? first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rel = byName(parseXml(await extract(buf, rels)), "Relationship").find((r) => r.getAttribute("Id") === rid);
    const target = rel?.getAttribute("Target");
    // Only accept targets inside xl/ (no "../" escapes)
    if (target && !target.includes("..")) {
      const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
      if (entries.has(path)) sheetPath = path;
    }
  }
  const sheetEntry = entries.get(sheetPath);
  if (!sheetEntry) throw new XlsxError("no worksheet");

  const shared: string[] = [];
  const sst = entries.get("xl/sharedStrings.xml");
  if (sst) {
    for (const si of byName(parseXml(await extract(buf, sst)), "si")) {
      shared.push(clip(byName(si, "t").map((t) => t.textContent ?? "").join("")));
    }
  }

  const grid: Grid = [];
  const rows = byName(parseXml(await extract(buf, sheetEntry)), "row");
  if (rows.length > XLSX_LIMITS.maxRows) throw new XlsxError("too many rows");
  rows.forEach((row, ri) => {
    const r = Number(row.getAttribute("r") ?? ri + 1) - 1;
    if (!Number.isInteger(r) || r < 0 || r >= XLSX_LIMITS.maxRows) return;
    const out: Cell[] = grid[r] ?? [];
    let next = 0;
    for (const c of byName(row, "c")) {
      const ref = c.getAttribute("r");
      const ci = ref ? colIndex(ref) : next;
      next = ci + 1;
      if (ci < 0 || ci >= XLSX_LIMITS.maxCols) continue;
      const type = c.getAttribute("t");
      const v = byName(c, "v")[0]?.textContent ?? null;
      let val: Cell = null;
      if (type === "s") val = v !== null ? shared[Number(v)] ?? null : null;
      else if (type === "inlineStr") val = clip(byName(c, "t").map((t) => t.textContent ?? "").join(""));
      else if (type === "str" || type === "e" || type === "d") val = v !== null ? clip(v) : null;
      else if (type === "b") val = v === "1" ? "TRUE" : "FALSE";
      else if (v !== null) { const n = Number(v); val = Number.isFinite(n) ? n : clip(v); }
      out[ci] = typeof val === "string" ? val.trim() : val;
    }
    grid[r] = out;
  });
  // Fill holes so callers can index safely
  for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = [];
  return grid;
}
