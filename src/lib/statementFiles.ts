/**
 * Collects bank statements (PDF/CSV) from files or dropped/picked folders, defensively.
 *
 * Folders are walked with hard limits (depth, entries scanned, files kept, total size) so a
 * huge or malicious tree can't freeze the browser. Every file is checked by extension, size
 * and content signature — a renamed executable or HTML file named ".pdf" is rejected before
 * it is ever uploaded. Paths are only used for display (React escapes them) and are never
 * sent to the server.
 */

export const STATEMENT_LIMITS = {
  maxFiles: 50,                    // statements kept per add (folder or selection)
  maxQueue: 100,                   // statements waiting in the import list
  maxDepth: 8,                     // nested folder levels
  maxScanned: 5000,                // entries looked at while walking folders
  maxPdfBytes: 3 * 1024 * 1024,    // same limit as the server
  maxCsvBytes: 5 * 1024 * 1024,
  maxTotalBytes: 150 * 1024 * 1024,
  maxPathLength: 300,
} as const;

export type RejectReason = "unsupported" | "tooLarge" | "invalidContent" | "hidden" | "limit" | "empty";

export interface CollectedFile { file: File; path: string; kind: "pdf" | "csv" }
export interface CollectResult { files: CollectedFile[]; rejected: Record<RejectReason, number>; truncated: boolean }

const emptyRejected = (): Record<RejectReason, number> =>
  ({ unsupported: 0, tooLarge: 0, invalidContent: 0, hidden: 0, limit: 0, empty: 0 });

/** Control/bidi characters can disguise a name (e.g. "statement‮fdp.exe"); strip them for display. */
export function cleanPath(p: string): string {
  const s = p.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, "").replace(/^\/+/, "");
  return s.length > STATEMENT_LIMITS.maxPathLength ? "…" + s.slice(-STATEMENT_LIMITS.maxPathLength) : s;
}

/** OS junk and hidden files (".DS_Store", "._file.pdf", "__MACOSX/", "Thumbs.db"). */
function isHidden(name: string): boolean {
  return name.startsWith(".") || name === "__MACOSX" || name.toLowerCase() === "thumbs.db" || name.toLowerCase() === "desktop.ini";
}

function kindOf(name: string): "pdf" | "csv" | null {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "pdf";
  if (n.endsWith(".csv")) return "csv";
  return null;
}

/** Checks the content matches the extension: "%PDF-" header for PDFs, plain text (no NUL bytes) for CSVs. */
async function hasValidSignature(file: File, kind: "pdf" | "csv"): Promise<boolean> {
  try {
    if (kind === "pdf") {
      // Same rule as the server: the file must start with "%PDF-"
      const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      return String.fromCharCode(...head) === "%PDF-";
    }
    const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
    if (head.includes(0)) return false;                      // binary file renamed to .csv
    new TextDecoder("utf-8", { fatal: false }).decode(head); // must decode as text
    return true;
  } catch {
    return false;
  }
}

// ── folder traversal (drag & drop) ────────────────────────────────────────────

interface FsEntry { isFile: boolean; isDirectory: boolean; name: string; fullPath: string }
interface FsFileEntry extends FsEntry { file(ok: (f: File) => void, err: (e: unknown) => void): void }
interface FsDirEntry extends FsEntry { createReader(): { readEntries(ok: (e: FsEntry[]) => void, err: (e: unknown) => void): void } }

const entryFile = (e: FsFileEntry) => new Promise<File>((ok, err) => e.file(ok, err));

/** readEntries returns results in batches; keep reading until an empty batch (bounded by the scan budget). */
async function readAll(dir: FsDirEntry, budget: { left: number }): Promise<FsEntry[]> {
  const reader = dir.createReader();
  const out: FsEntry[] = [];
  for (;;) {
    const batch = await new Promise<FsEntry[]>((ok, err) => reader.readEntries(ok, err)).catch(() => [] as FsEntry[]);
    if (batch.length === 0 || budget.left <= 0) return out;
    for (const e of batch) {
      if (budget.left-- <= 0) return out;
      out.push(e);
    }
  }
}

/**
 * Must be called synchronously inside the drop handler: the DataTransfer is cleared once the
 * event returns, so entries are grabbed here and walked asynchronously afterwards.
 */
export function entriesFromDrop(dt: DataTransfer): { entries: FsEntry[]; files: File[] } {
  const entries: FsEntry[] = [];
  const items = Array.from(dt.items ?? []);
  for (const item of items) {
    if (item.kind !== "file") continue;
    const getEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry;
    const entry = getEntry ? getEntry.call(item) : null;
    if (entry) entries.push(entry);
  }
  // Browsers without the entries API: fall back to the flat file list
  return { entries, files: entries.length ? [] : Array.from(dt.files ?? []) };
}

/** Walks dropped entries (files and folders, recursively) and validates every statement found. */
export async function collectFromEntries(entries: FsEntry[], alreadyQueued: number): Promise<CollectResult> {
  const candidates: { file: File; path: string }[] = [];
  const rejected = emptyRejected();
  const budget = { left: STATEMENT_LIMITS.maxScanned };
  let truncated = false;

  // Iterative DFS with an explicit depth, so a deeply nested tree can't blow the stack
  const stack: { entry: FsEntry; depth: number }[] = entries.map((entry) => ({ entry, depth: 0 }));
  while (stack.length) {
    const { entry, depth } = stack.pop()!;
    if (isHidden(entry.name)) { rejected.hidden++; continue; }
    if (entry.isDirectory) {
      if (depth >= STATEMENT_LIMITS.maxDepth || budget.left <= 0) { truncated = true; continue; }
      const children = await readAll(entry as FsDirEntry, budget);
      if (budget.left <= 0) truncated = true;
      for (const child of children.reverse()) stack.push({ entry: child, depth: depth + 1 });
    } else if (entry.isFile) {
      if (!kindOf(entry.name)) { rejected.unsupported++; continue; }
      try { candidates.push({ file: await entryFile(entry as FsFileEntry), path: entry.fullPath || entry.name }); }
      catch { rejected.invalidContent++; }
    }
  }

  const res = await validate(candidates, alreadyQueued, rejected);
  return { ...res, truncated: truncated || res.truncated };
}

/** Files from <input type="file"> (multiple or webkitdirectory). */
export async function collectFromFileList(list: FileList | File[], alreadyQueued: number): Promise<CollectResult> {
  const rejected = emptyRejected();
  const candidates: { file: File; path: string }[] = [];
  const all = Array.from(list);
  let truncated = all.length > STATEMENT_LIMITS.maxScanned;
  for (const file of all.slice(0, STATEMENT_LIMITS.maxScanned)) {
    const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = path.split("/");
    if (parts.some(isHidden)) { rejected.hidden++; continue; }
    if (parts.length - 1 > STATEMENT_LIMITS.maxDepth) { truncated = true; continue; }
    if (!kindOf(file.name)) { rejected.unsupported++; continue; }
    candidates.push({ file, path });
  }
  const res = await validate(candidates, alreadyQueued, rejected);
  return { ...res, truncated: truncated || res.truncated };
}

async function validate(
  candidates: { file: File; path: string }[],
  alreadyQueued: number,
  rejected: Record<RejectReason, number>,
): Promise<CollectResult> {
  const files: CollectedFile[] = [];
  const room = Math.max(0, Math.min(STATEMENT_LIMITS.maxFiles, STATEMENT_LIMITS.maxQueue - alreadyQueued));
  let total = 0, truncated = false;

  // Stable order: by path, so "2024/01.pdf" comes before "2024/02.pdf"
  candidates.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));

  for (const { file, path } of candidates) {
    const kind = kindOf(file.name)!;
    if (files.length >= room) { rejected.limit++; truncated = true; continue; }
    if (file.size === 0) { rejected.empty++; continue; }
    const max = kind === "pdf" ? STATEMENT_LIMITS.maxPdfBytes : STATEMENT_LIMITS.maxCsvBytes;
    if (file.size > max) { rejected.tooLarge++; continue; }
    if (total + file.size > STATEMENT_LIMITS.maxTotalBytes) { rejected.limit++; truncated = true; continue; }
    if (!(await hasValidSignature(file, kind))) { rejected.invalidContent++; continue; }
    total += file.size;
    files.push({ file, path: cleanPath(path), kind });
  }
  return { files, rejected, truncated };
}
