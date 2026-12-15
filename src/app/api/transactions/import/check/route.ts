import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reconcile } from "@/lib/recurringMatch";
import { getMatchTolerance, loadExpectedOccurrences } from "@/lib/recurringCandidates";

interface CheckRow { date: string; amount: number; description?: string; walletId?: string; direction?: "INCOME" | "EXPENSE" }

export interface DuplicateMatch {
  id: string;
  description: string | null;
  categoryName: string;
  direction: "INCOME" | "EXPENSE";
  /** false for transfers / recurring templates — those can only be skipped */
  replaceable: boolean;
  /**
   * Set when the existing transaction is an occurrence predicted by a recurring transaction.
   * "probable": reconcile it with this row (replace) without asking; "ambiguous": the user confirms.
   */
  recurring?: { status: "probable" | "ambiguous"; score: number; date: string; amount: number; categoryId: string; dayDiff: number };
}

/** An existing transaction in another of the user's accounts that looks like the other leg of a transfer. */
export interface TransferLink {
  id: string;
  description: string | null;
  categoryName: string;
  walletId: string;
  walletName: string;
  date: string; // YYYY-MM-DD
}

/** Banks can take a few days to book the receiving side of a transfer. */
const LINK_WINDOW_DAYS = 3;
const DAY_MS = 86_400_000;

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const amountKey = (n: number) => n.toFixed(2);

/**
 * Finds which import rows already exist as transactions in the target account (same day + same amount).
 * Each existing transaction matches at most one row, so a file with two identical
 * purchases on the same day only flags as many as the account already has.
 * Returns `matches[i]` = the existing transaction for row i, or null.
 *
 * Also returns `links[i]`: for rows that are not duplicates, an existing transaction in a *different*
 * account with the same amount, the opposite direction and a date within ±3 days, that is not yet a
 * transfer: most likely the other leg of a transfer between the user's own accounts
 * (e.g. the bank debit for a Revolut top-up imported from the bank's statement earlier).
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { rows, walletId } = (await request.json()) as { rows?: CheckRow[]; walletId?: string };
  if (!Array.isArray(rows)) return NextResponse.json({ error: "rows array is required" }, { status: 400 });
  if (rows.length > 5000) return NextResponse.json({ error: "Too many rows (max 5000 per request)" }, { status: 413 });

  const days = rows.map((r) => r.date?.slice(0, 10)).filter((d): d is string => !!d && !isNaN(Date.parse(d))).sort();
  if (days.length === 0) return NextResponse.json({ matches: rows.map(() => null) });

  const from = new Date(`${days[0]}T00:00:00.000Z`);
  const to   = new Date(`${days[days.length - 1]}T00:00:00.000Z`);
  to.setUTCDate(to.getUTCDate() + 1);

  // Only the row's account counts: the same amount on the same day in another account
  // (e.g. the bank debit for a Revolut top-up) is a different movement, not a duplicate.
  // Each row may name its own account (statements covering several accounts); otherwise the
  // request's walletId; with neither, any account matches. Legacy rows without an account
  // belong to the default one.
  const rowWallet = (r: CheckRow) => r.walletId || walletId || null;
  const walletIds = [...new Set(rows.map(rowWallet).filter((w): w is string => !!w))];
  const owned = await prisma.wallet.findMany({ where: { id: { in: walletIds }, userId: session.user.id }, select: { id: true } });
  if (owned.length !== walletIds.length) return NextResponse.json({ error: "Account not found" }, { status: 404 });
  const defaultWallet = await prisma.wallet.findFirst({ where: { userId: session.user.id, isDefault: true }, select: { id: true } });

  const anyAccount = rows.some((r) => !rowWallet(r));
  const existing = await prisma.transaction.findMany({
    where: {
      userId: session.user.id,
      occurredAt: { gte: from, lt: to },
      ...(anyAccount ? {} : { OR: [{ walletId: { in: walletIds } }, ...(defaultWallet && walletIds.includes(defaultWallet.id) ? [{ walletId: null }] : [])] }),
    },
    select: { id: true, amount: true, occurredAt: true, description: true, direction: true, isTransfer: true, recurrence: true, parentId: true, walletId: true, category: { select: { id: true, name: true } } },
  });

  // Bucket existing transactions by "account|day|amount" (and "*|day|amount" for rows without an account)
  const buckets = new Map<string, typeof existing>();
  const push = (key: string, t: (typeof existing)[number]) => {
    const list = buckets.get(key);
    if (list) list.push(t); else buckets.set(key, [t]);
  };
  for (const t of existing) {
    const dayAmount = `${t.occurredAt.toISOString().slice(0, 10)}|${amountKey(Number(t.amount))}`;
    push(`${t.walletId ?? defaultWallet?.id ?? ""}|${dayAmount}`, t);
    if (anyAccount) push(`*|${dayAmount}`, t);
  }

  const matches: (DuplicateMatch | null)[] = rows.map((r) => {
    if (!r.date || !(r.amount > 0)) return null;
    const list = buckets.get(`${rowWallet(r) ?? "*"}|${r.date.slice(0, 10)}|${amountKey(r.amount)}`);
    if (!list || list.length === 0) return null;
    // Prefer an exact description match; otherwise take the first candidate
    const desc = norm(r.description);
    let idx = desc ? list.findIndex((t) => norm(t.description) === desc) : -1;
    if (idx === -1) idx = 0;
    const [t] = list.splice(idx, 1);
    const replaceable = !t.isTransfer && !t.recurrence;
    return {
      id: t.id, description: t.description, categoryName: t.category.name, direction: t.direction, replaceable,
      // Same day and amount as a predicted recurring occurrence: the bank's version replaces the prediction
      ...(replaceable && t.parentId && (!r.direction || r.direction === t.direction)
        ? { recurring: { status: "probable" as const, score: 1, date: t.occurredAt.toISOString().slice(0, 10), amount: Number(t.amount), categoryId: t.category.id, dayDiff: 0 } }
        : {}),
    };
  });

  // ── transfer legs already in the row's account, booked up to ±3 days apart ──
  // A transfer created from another statement (or by hand) dates both legs the same day, but this
  // account's statement may book it a few days later: still the same movement, not a new one.
  const linkFrom = new Date(from.getTime() - LINK_WINDOW_DAYS * DAY_MS);
  const linkTo   = new Date(to.getTime() + LINK_WINDOW_DAYS * DAY_MS);
  if (!anyAccount && matches.some((m) => !m)) {
    const legs = await prisma.transaction.findMany({
      where: {
        userId: session.user.id,
        isTransfer: true,
        occurredAt: { gte: linkFrom, lt: linkTo },
        OR: [{ walletId: { in: walletIds } }, ...(defaultWallet && walletIds.includes(defaultWallet.id) ? [{ walletId: null }] : [])],
      },
      select: { id: true, amount: true, occurredAt: true, description: true, direction: true, walletId: true, category: { select: { name: true } } },
    });
    const taken = new Set(matches.filter((m): m is DuplicateMatch => !!m).map((m) => m.id));
    rows.forEach((r, i) => {
      if (matches[i] || !r.date || !(r.amount > 0)) return;
      const day = Date.parse(`${r.date.slice(0, 10)}T00:00:00.000Z`);
      let best: (typeof legs)[number] | null = null;
      let bestDist = Infinity;
      for (const t of legs) {
        if (taken.has(t.id) || (t.walletId ?? defaultWallet?.id) !== rowWallet(r)) continue;
        if (r.direction && t.direction !== r.direction) continue;
        if (amountKey(Number(t.amount)) !== amountKey(r.amount)) continue;
        const dist = Math.abs(Date.parse(`${t.occurredAt.toISOString().slice(0, 10)}T00:00:00.000Z`) - day);
        if (dist <= LINK_WINDOW_DAYS * DAY_MS && dist < bestDist) { best = t; bestDist = dist; }
      }
      if (!best) return;
      taken.add(best.id);
      matches[i] = { id: best.id, description: best.description, categoryName: best.category.name, direction: best.direction, replaceable: false };
    });
  }

  // ── recurring occurrences booked with some drift (date, amount, bank wording) ──
  // Within the user's tolerances, a row is the predicted occurrence rather than a new movement.
  if (matches.some((m) => !m)) {
    const tol = await getMatchTolerance(session.user.id);
    const expected = await loadExpectedOccurrences(session.user.id, from, to, tol, {
      defaultWalletId: defaultWallet?.id,
      excludeIds: matches.filter((m): m is DuplicateMatch => !!m).map((m) => m.id),
    });
    if (expected.length > 0) {
      const byId = new Map(expected.map((e) => [e.id, e]));
      const found = reconcile(
        rows.map((r, i) => (matches[i] || !r.date || !(r.amount > 0) ? null
          : { date: r.date.slice(0, 10), amount: r.amount, direction: r.direction, description: r.description, walletId: rowWallet(r) })),
        expected, tol,
      );
      found.forEach((f, i) => {
        if (!f) return;
        const e = byId.get(f.expectedId)!;
        matches[i] = {
          id: e.id, description: e.description ?? null, categoryName: e.categoryName, direction: e.direction, replaceable: true,
          recurring: { status: f.status, score: f.score, date: e.date, amount: e.amount, categoryId: e.categoryId, dayDiff: f.dayDiff },
        };
      });
    }
  }

  // ── transfer legs in other accounts ──
  const userWallets = await prisma.wallet.findMany({ where: { userId: session.user.id }, select: { id: true, name: true } });
  const walletName = new Map(userWallets.map((w) => [w.id, w.name]));
  const candidates = userWallets.length > 1
    ? await prisma.transaction.findMany({
        where: { userId: session.user.id, occurredAt: { gte: linkFrom, lt: linkTo }, isTransfer: false, recurrence: null },
        select: { id: true, amount: true, occurredAt: true, description: true, direction: true, walletId: true, category: { select: { name: true } } },
        orderBy: { occurredAt: "asc" },
      })
    : [];
  const used = new Set<string>(matches.filter((m): m is DuplicateMatch => !!m).map((m) => m.id));

  const links: (TransferLink | null)[] = rows.map((r, i) => {
    const own = rowWallet(r);
    if (matches[i] || !own || !r.date || !(r.amount > 0) || !r.direction) return null;
    const day = Date.parse(`${r.date.slice(0, 10)}T00:00:00.000Z`);
    let best: (typeof candidates)[number] | null = null;
    let bestDist = Infinity;
    for (const t of candidates) {
      const tWallet = t.walletId ?? defaultWallet?.id ?? null;
      if (used.has(t.id) || !tWallet || tWallet === own || t.direction === r.direction) continue;
      if (amountKey(Number(t.amount)) !== amountKey(r.amount)) continue;
      const tDay = Date.parse(`${t.occurredAt.toISOString().slice(0, 10)}T00:00:00.000Z`);
      const dist = Math.abs(tDay - day);
      if (dist > LINK_WINDOW_DAYS * DAY_MS || dist >= bestDist) continue;
      best = t; bestDist = dist;
    }
    if (!best) return null;
    used.add(best.id);
    const w = best.walletId ?? defaultWallet!.id;
    return {
      id: best.id,
      description: best.description,
      categoryName: best.category.name,
      walletId: w,
      walletName: walletName.get(w) ?? "",
      date: best.occurredAt.toISOString().slice(0, 10),
    };
  });

  return NextResponse.json({ matches, links });
}
