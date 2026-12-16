/**
 * Budget plans: free-form "wheels" (House: insurance, IMI, water…; Indian dish: rice, peas…).
 * Pure helpers — validation, wheel geometry and the shareable SVG/text — with no app imports,
 * so they run in the browser, in API routes and under `node --test`.
 */

export const PLAN_LIMITS = { name: 80, note: 2000, itemNote: 500, items: 60, plans: 100 } as const;
export const PLAN_PALETTE = ["#86b89d", "#74a9d6", "#cba765", "#cd8e80", "#a59bd9", "#72b5b9", "#c99a6e", "#d093b2", "#b49ad0", "#9d9ea6"];
const MAX_AMOUNT = 1e13;

export interface PlanItemInput { name: string; amount: number | null; note: string | null }
export interface PlanInput { name?: string; note?: string | null; color?: string; items?: PlanItemInput[] }
type Parsed<T> = { ok: true; data: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function optText(v: unknown, max: number, field: string): Parsed<string | null> {
  if (v === undefined || v === null) return { ok: true, data: null };
  if (typeof v !== "string") return { ok: false, error: `Invalid ${field}` };
  const s = v.trim();
  if (s.length > max) return { ok: false, error: `${field} is too long` };
  return { ok: true, data: s || null };
}

function parseItem(v: unknown): Parsed<PlanItemInput> {
  if (!isObj(v)) return { ok: false, error: "Invalid item" };
  const name = typeof v.name === "string" ? v.name.trim() : "";
  if (!name) return { ok: false, error: "Every item needs a name" };
  if (name.length > PLAN_LIMITS.name) return { ok: false, error: "Item name is too long" };
  let amount: number | null = null;
  if (v.amount !== undefined && v.amount !== null && v.amount !== "") {
    const n = typeof v.amount === "number" ? v.amount : typeof v.amount === "string" ? Number(v.amount) : NaN;
    if (!Number.isFinite(n) || n < 0 || n > MAX_AMOUNT) return { ok: false, error: "Invalid amount" };
    amount = Math.round(n * 100) / 100 || null;
  }
  const note = optText(v.note, PLAN_LIMITS.itemNote, "Item note");
  if (!note.ok) return note;
  return { ok: true, data: { name, amount, note: note.data } };
}

/** Validates a create (`partial: false`, name required) or update body. Unknown keys are ignored. */
export function parsePlanInput(body: unknown, { partial }: { partial: boolean }): Parsed<PlanInput> {
  if (!isObj(body)) return { ok: false, error: "Invalid body" };
  const out: PlanInput = {};
  if (body.name !== undefined || !partial) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { ok: false, error: "Name is required" };
    if (name.length > PLAN_LIMITS.name) return { ok: false, error: "Name is too long" };
    out.name = name;
  }
  if (body.note !== undefined) {
    const note = optText(body.note, PLAN_LIMITS.note, "Note");
    if (!note.ok) return note;
    out.note = note.data;
  }
  if (body.color !== undefined) {
    if (typeof body.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(body.color)) return { ok: false, error: "Invalid color" };
    out.color = body.color.toLowerCase();
  }
  if (body.items !== undefined) {
    if (!Array.isArray(body.items)) return { ok: false, error: "Invalid items" };
    if (body.items.length > PLAN_LIMITS.items) return { ok: false, error: `At most ${PLAN_LIMITS.items} items` };
    const items: PlanItemInput[] = [];
    for (const raw of body.items) {
      const it = parseItem(raw);
      if (!it.ok) return it;
      items.push(it.data);
    }
    out.items = items;
  }
  return { ok: true, data: out };
}

// ── Wheel geometry ───────────────────────────────────────────────────────────

export interface WheelItem { name: string; amount: number | null }
export interface WheelSlice { index: number; start: number; end: number; color: string; faded: boolean }
export type WheelMode = "amount" | "equal" | "empty";

/** Item colour: the palette, starting from the plan's own colour. */
export function sliceColor(planColor: string, index: number): string {
  const start = Math.max(0, PLAN_PALETTE.indexOf(planColor.toLowerCase()));
  return PLAN_PALETTE[(start + index) % PLAN_PALETTE.length];
}

/**
 * Angles (radians, 0 = 12 o'clock, clockwise) for each item, leaving `reserve` of the turn
 * free for the "+" slice. Sized by amount when every item has one; otherwise equal slices
 * (items with an amount are then not faded, the others are).
 */
export function wheelSlices(items: WheelItem[], planColor: string, reserve = 0): { mode: WheelMode; slices: WheelSlice[]; total: number } {
  const total = items.reduce((s, i) => s + (i.amount ?? 0), 0);
  if (!items.length) return { mode: "empty", slices: [], total: 0 };
  const byAmount = items.every((i) => (i.amount ?? 0) > 0);
  const span = Math.PI * 2 * (1 - reserve);
  let a = 0;
  const slices = items.map((it, index) => {
    const share = byAmount ? (it.amount as number) / total : 1 / items.length;
    const start = a;
    a += span * share;
    return { index, start, end: a, color: sliceColor(planColor, index), faded: !byAmount && !(it.amount ?? 0) && total > 0 };
  });
  return { mode: byAmount ? "amount" : "equal", slices, total };
}

const pt = (cx: number, cy: number, r: number, a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const;
const n2 = (n: number) => Math.round(n * 100) / 100;

/** SVG path of a donut segment. A (near-)full turn is drawn as two halves so it still renders. */
export function arcPath(cx: number, cy: number, r: number, inner: number, start: number, end: number): string {
  if (end - start >= Math.PI * 2 - 1e-6) {
    const mid = start + Math.PI;
    return arcPath(cx, cy, r, inner, start, mid) + " " + arcPath(cx, cy, r, inner, mid, start + Math.PI * 2);
  }
  const large = end - start > Math.PI ? 1 : 0;
  const [x0, y0] = pt(cx, cy, r, start), [x1, y1] = pt(cx, cy, r, end);
  const [x2, y2] = pt(cx, cy, inner, end), [x3, y3] = pt(cx, cy, inner, start);
  return `M${n2(x0)} ${n2(y0)}A${r} ${r} 0 ${large} 1 ${n2(x1)} ${n2(y1)}L${n2(x2)} ${n2(y2)}A${inner} ${inner} 0 ${large} 0 ${n2(x3)} ${n2(y3)}Z`;
}

/** Point in the middle of a slice, at radius r (for labels / the "+"). */
export function midPoint(cx: number, cy: number, r: number, start: number, end: number) {
  const [x, y] = pt(cx, cy, r, (start + end) / 2);
  return { x: n2(x), y: n2(y) };
}

// ── Sharing ──────────────────────────────────────────────────────────────────

export interface SharePlan { name: string; note: string | null; color: string; items: (WheelItem & { note: string | null })[] }
export interface ShareLabels { total: string; noAmount: string; madeWith: string }

export const escapeXml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] as string);

/** Breaks text into lines of at most `max` characters (by words), capped at `maxLines`. */
export function wrapText(text: string, max: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = word.length > max ? word.slice(0, max - 1) + "…" : word;
      if (line && (line + " " + w).length > max) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
    }
    lines.push(line);
  }
  const trimmed = lines.slice(0, maxLines);
  if (lines.length > maxLines) trimmed[maxLines - 1] = trimmed[maxLines - 1].slice(0, max - 1) + "…";
  return trimmed;
}

/** Plain-text summary, for WhatsApp and the share sheet. */
export function planToText(plan: SharePlan, fmt: (n: number) => string, labels: ShareLabels): string {
  const lines = [`*${plan.name}*`];
  if (plan.note) lines.push("", plan.note);
  lines.push("");
  for (const it of plan.items) {
    lines.push(`• ${it.name}${it.amount ? ` — ${fmt(it.amount)}` : ""}${it.note ? ` (${it.note})` : ""}`);
  }
  const total = plan.items.reduce((s, i) => s + (i.amount ?? 0), 0);
  if (total > 0) lines.push("", `${labels.total}: ${fmt(total)}`);
  return lines.join("\n");
}

/**
 * A self-contained, light, portrait SVG of the plan (wheel + legend + notes), 1080 px wide,
 * for the PNG image and for printing. The height grows with the legend.
 */
export function planToSvg(plan: SharePlan, fmt: (n: number) => string, labels: ShareLabels): string {
  const W = 1080, pad = 72, cx = W / 2, cy = 470, R = 330, inner = 190;
  const { slices, total } = wheelSlices(plan.items, plan.color);
  const font = `font-family="-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"`;
  const noteLines = plan.note ? wrapText(plan.note, 62, 8) : [];
  const rowH = 52;
  let y = cy + R + 90;
  const parts: string[] = [];

  parts.push(`<text x="${pad}" y="96" ${font} font-size="44" font-weight="600" fill="#0f172a">${escapeXml(plan.name.slice(0, 40))}</text>`);
  if (!slices.length) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${(R + inner) / 2}" fill="none" stroke="#cbd5e1" stroke-width="${R - inner}" stroke-dasharray="10 10"/>`);
  }
  for (const s of slices) {
    parts.push(`<path d="${arcPath(cx, cy, R, inner, s.start, s.end)}" fill="${s.color}" fill-opacity="${s.faded ? 0.45 : 1}" stroke="#ffffff" stroke-width="4"/>`);
  }
  // Centre: total (when there are amounts) or the item count
  const centre = total > 0 ? fmt(total) : String(plan.items.length);
  parts.push(`<text x="${cx}" y="${cy - 14}" text-anchor="middle" ${font} font-size="28" fill="#64748b">${escapeXml(total > 0 ? labels.total : "")}</text>`);
  parts.push(`<text x="${cx}" y="${cy + 34}" text-anchor="middle" ${font} font-size="${centre.length > 11 ? 38 : 52}" font-weight="600" fill="#0f172a">${escapeXml(centre)}</text>`);

  plan.items.forEach((it, i) => {
    const color = slices[i]?.color ?? sliceColor(plan.color, i);
    parts.push(`<circle cx="${pad + 12}" cy="${y - 10}" r="12" fill="${color}"/>`);
    parts.push(`<text x="${pad + 40}" y="${y}" ${font} font-size="30" fill="#0f172a">${escapeXml(it.name.slice(0, 44))}</text>`);
    parts.push(`<text x="${W - pad}" y="${y}" text-anchor="end" ${font} font-size="30" font-weight="600" fill="#334155">${escapeXml(it.amount ? fmt(it.amount) : labels.noAmount)}</text>`);
    if (it.note) {
      y += 34;
      parts.push(`<text x="${pad + 40}" y="${y}" ${font} font-size="24" fill="#64748b">${escapeXml(wrapText(it.note, 70, 1)[0])}</text>`);
    }
    y += rowH;
  });

  if (noteLines.length) {
    y += 20;
    parts.push(`<line x1="${pad}" x2="${W - pad}" y1="${y - 30}" y2="${y - 30}" stroke="#e2e8f0" stroke-width="2"/>`);
    for (const line of noteLines) {
      y += 8;
      parts.push(`<text x="${pad}" y="${y}" ${font} font-size="28" fill="#334155">${escapeXml(line)}</text>`);
      y += 34;
    }
  }
  y += 40;
  parts.push(`<text x="${W - pad}" y="${y}" text-anchor="end" ${font} font-size="22" fill="#94a3b8">${escapeXml(labels.madeWith)}</text>`);
  const H = y + 48;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>${parts.join("")}</svg>`;
}
