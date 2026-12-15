/**
 * Smart reconciliation of recurring transactions (F01).
 *
 * A recurring transaction is predicted for a day and amount, but the bank books it with some drift:
 * a day later, a few cents more, with its own description ("TRF JOAO 0012345" for "Transferência João").
 * This module scores how likely a real transaction is the predicted one, with a weighted sum of
 * date, amount, description (also against past occurrences), and account. Hard limits come from
 * the user's configurable tolerances. No external dependencies, so it can be tested on its own.
 */

export interface MatchTolerance {
  /** Max days between the predicted and the real date. */
  days: number;
  /** Max amount difference, as a % of the predicted amount… */
  amountPct: number;
  /** …or in currency units, whichever is larger. */
  amountAbs: number;
  /** Score (0–1) from which a single, uncontested match is reconciled without asking. */
  autoThreshold: number;
}

export const DEFAULT_TOLERANCE: MatchTolerance = { days: 3, amountPct: 5, amountAbs: 1, autoThreshold: 0.8 };

/** Below this score a candidate is not shown at all. */
export const MIN_SCORE = 0.5;
/** A runner-up this close to the best makes the match ambiguous. */
const AMBIGUITY_GAP = 0.1;

const WEIGHTS = { date: 0.25, amount: 0.3, description: 0.35, wallet: 0.1 };
const DAY_MS = 86_400_000;

/** Clamps a user-supplied tolerance into sane bounds; unknown/invalid fields fall back to the defaults. */
export function parseTolerance(input: unknown): MatchTolerance {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const num = (v: unknown, def: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
  return {
    days:          Math.round(num(o.days, DEFAULT_TOLERANCE.days, 0, 15)),
    amountPct:     num(o.amountPct, DEFAULT_TOLERANCE.amountPct, 0, 50),
    amountAbs:     num(o.amountAbs, DEFAULT_TOLERANCE.amountAbs, 0, 1000),
    autoThreshold: num(o.autoThreshold, DEFAULT_TOLERANCE.autoThreshold, MIN_SCORE, 1),
  };
}

// ── description similarity ───────────────────────────────────────────────────

/** Words banks add around the counterparty's name that say nothing about who it is. */
const NOISE = new Set([
  "trf", "transf", "transferencia", "transfer", "transferencias", "sepa", "mb", "way", "mbway", "pag", "pagamento",
  "payment", "compra", "purchase", "dd", "debito", "debit", "direto", "credito", "credit", "de", "da", "do", "das", "dos",
  "para", "from", "to", "a", "o", "e", "em", "ref", "nº", "n", "via", "app", "inst", "imediata", "pt", "card", "cartao",
]);

/** Lowercase, no accents, no numbers/references, no bank noise words: what is left is mostly the counterparty. */
export function descriptionTokens(s: string | null | undefined): string[] {
  return (s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !NOISE.has(w));
}

function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

function dice<T>(a: T[], b: T[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const counts = new Map<T, number>();
  for (const x of a) counts.set(x, (counts.get(x) ?? 0) + 1);
  let common = 0;
  for (const x of b) {
    const n = counts.get(x) ?? 0;
    if (n > 0) { common++; counts.set(x, n - 1); }
  }
  return (2 * common) / (a.length + b.length);
}

/**
 * 0–1 similarity between two bank descriptions. Uses the best of: whole-word overlap, one side's words
 * all contained in the other ("joao" ⊂ "joao silva"), and character bigrams (catches "joao" vs "joão s.").
 * Unknown descriptions score a neutral 0.5 so they neither confirm nor rule out a match.
 */
export function descriptionSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const ta = descriptionTokens(a), tb = descriptionTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0.5;
  const sa = new Set(ta), sb = new Set(tb);
  const [small, large] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
  const contained = [...small].every((w) => large.has(w)) ? 0.9 : 0;
  const words = dice([...sa], [...sb]);
  const chars = dice(bigrams(ta.join(" ")), bigrams(tb.join(" ")));
  return Math.max(words, contained, chars);
}

// ── scoring ──────────────────────────────────────────────────────────────────

/** A transaction that really happened (a statement row, or one already in the database). */
export interface ActualTx {
  date: string;              // YYYY-MM-DD
  amount: number;            // positive
  direction?: "INCOME" | "EXPENSE";
  description?: string | null;
  walletId?: string | null;  // null = unknown
}

/** A transaction that was predicted by a recurring template. */
export interface ExpectedTx {
  id: string;
  date: string;              // YYYY-MM-DD
  amount: number;
  direction: "INCOME" | "EXPENSE";
  description?: string | null;
  walletId?: string | null;
  recurrence?: "WEEKLY" | "MONTHLY" | "YEARLY" | null;
  /** Descriptions the bank used for earlier occurrences of the same recurring transaction. */
  history?: (string | null)[];
}

export interface MatchScore {
  score: number;
  dayDiff: number;
  amountDiff: number;
  descriptionSimilarity: number;
}

const dayOf = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00.000Z`);

/** Never let the window reach the neighbouring occurrence: a weekly payment can drift at most 3 days. */
export function dayWindow(tol: MatchTolerance, recurrence?: ExpectedTx["recurrence"]): number {
  const period = recurrence === "WEEKLY" ? 7 : recurrence === "MONTHLY" ? 28 : recurrence === "YEARLY" ? 365 : Infinity;
  return Math.min(tol.days, Math.floor((period - 1) / 2));
}

export const amountAllowance = (expected: number, tol: MatchTolerance) =>
  Math.max(tol.amountAbs, (Math.abs(expected) * tol.amountPct) / 100);

/**
 * How well a real transaction fits a predicted one, or null when it is outside the hard limits
 * (other direction, another known account, too many days apart, amount out of tolerance).
 */
export function scoreMatch(actual: ActualTx, expected: ExpectedTx, tol: MatchTolerance = DEFAULT_TOLERANCE): MatchScore | null {
  if (actual.direction && actual.direction !== expected.direction) return null;
  if (actual.walletId && expected.walletId && actual.walletId !== expected.walletId) return null;

  const window = dayWindow(tol, expected.recurrence);
  const dayDiff = Math.round(Math.abs(dayOf(actual.date) - dayOf(expected.date)) / DAY_MS);
  if (!Number.isFinite(dayDiff) || dayDiff > window) return null;

  const amountDiff = Math.round(Math.abs(actual.amount - expected.amount) * 100) / 100;
  const allowed = amountAllowance(expected.amount, tol);
  if (amountDiff > allowed + 1e-9) return null;

  const dateScore = 1 - dayDiff / (window + 1);
  const amountScore = amountDiff === 0 ? 1 : 1 - 0.5 * (amountDiff / (allowed || 1));
  const desc = Math.max(
    descriptionSimilarity(actual.description, expected.description),
    ...(expected.history ?? []).map((h) => descriptionSimilarity(actual.description, h)),
  );
  const walletScore = actual.walletId && expected.walletId ? 1 : 0.5;

  const score = WEIGHTS.date * dateScore + WEIGHTS.amount * amountScore + WEIGHTS.description * desc + WEIGHTS.wallet * walletScore;
  return { score: Math.round(score * 1000) / 1000, dayDiff, amountDiff, descriptionSimilarity: Math.round(desc * 1000) / 1000 };
}

// ── reconciliation ───────────────────────────────────────────────────────────

export interface Reconciliation extends MatchScore {
  expectedId: string;
  /** "probable": reconcile without asking. "ambiguous": the user has to confirm. */
  status: "probable" | "ambiguous";
}

/**
 * Pairs real transactions with predicted ones, each used at most once, best scores first.
 * A pair is "probable" when its score reaches the auto threshold and nothing else comes close
 * (no near-equal alternative for that row, nor another row competing for the same prediction);
 * otherwise it is "ambiguous" and must be confirmed. Returns one entry per actual (or null).
 */
export function reconcile(actuals: (ActualTx | null)[], expected: ExpectedTx[], tol: MatchTolerance = DEFAULT_TOLERANCE): (Reconciliation | null)[] {
  const pairs: { a: number; e: number; s: MatchScore }[] = [];
  actuals.forEach((act, a) => {
    if (!act || !(act.amount > 0) || !act.date) return;
    expected.forEach((exp, e) => {
      const s = scoreMatch(act, exp, tol);
      if (s && s.score >= MIN_SCORE) pairs.push({ a, e, s });
    });
  });
  pairs.sort((x, y) => y.s.score - x.s.score || x.s.dayDiff - y.s.dayDiff);

  const result: (Reconciliation | null)[] = actuals.map(() => null);
  const usedE = new Set<number>();
  for (const p of pairs) {
    if (result[p.a] || usedE.has(p.e)) continue;
    usedE.add(p.e);
    // Any other plausible pairing near this score for the same row or the same prediction?
    const contested = pairs.some((q) => q !== p && (q.a === p.a || q.e === p.e) && p.s.score - q.s.score < AMBIGUITY_GAP);
    const status = p.s.score >= tol.autoThreshold && !contested ? "probable" : "ambiguous";
    result[p.a] = { ...p.s, expectedId: expected[p.e].id, status };
  }
  return result;
}
