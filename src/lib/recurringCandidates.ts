import { prisma } from "@/lib/prisma";
import { parseTolerance, type ExpectedTx, type MatchTolerance } from "@/lib/recurringMatch";

const DAY_MS = 86_400_000;
/** Earlier occurrences kept per recurring transaction to learn how the bank words it. */
const HISTORY_PER_TEMPLATE = 6;

export async function getMatchTolerance(userId: string): Promise<MatchTolerance> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { matchTolerance: true } });
  return parseTolerance(u?.matchTolerance);
}

export interface ExpectedCandidate extends ExpectedTx {
  categoryId: string;
  categoryName: string;
}

/**
 * Occurrences generated from recurring templates between `from` and `to` (widened by the day
 * tolerance), as predictions to reconcile with real transactions. Each one carries the descriptions
 * of its template's earlier occurrences (history) and the template's account when the copy has none
 * (older copies were generated without it).
 */
export async function loadExpectedOccurrences(
  userId: string, from: Date, to: Date, tol: MatchTolerance,
  opts: { defaultWalletId?: string | null; excludeIds?: Iterable<string> } = {},
): Promise<ExpectedCandidate[]> {
  const exclude = new Set(opts.excludeIds ?? []);
  const rows = await prisma.transaction.findMany({
    where: {
      userId,
      parentId: { not: null },
      isTransfer: false,
      recurrence: null,
      occurredAt: { gte: new Date(from.getTime() - tol.days * DAY_MS), lt: new Date(to.getTime() + (tol.days + 1) * DAY_MS) },
    },
    select: {
      id: true, amount: true, occurredAt: true, description: true, direction: true, walletId: true, parentId: true,
      category: { select: { id: true, name: true } },
      parent: { select: { walletId: true, recurrence: true, description: true } },
    },
  });
  const candidates = rows.filter((t) => !exclude.has(t.id));
  if (candidates.length === 0) return [];

  // Descriptions of earlier occurrences, most recent first, a few per template
  const parentIds = [...new Set(candidates.map((t) => t.parentId!))];
  const older = await prisma.transaction.findMany({
    where: { userId, parentId: { in: parentIds }, occurredAt: { lt: from } },
    select: { parentId: true, description: true },
    orderBy: { occurredAt: "desc" },
    take: parentIds.length * HISTORY_PER_TEMPLATE * 2,
  });
  const history = new Map<string, (string | null)[]>();
  for (const o of older) {
    const list = history.get(o.parentId!) ?? [];
    if (list.length < HISTORY_PER_TEMPLATE && o.description && !list.includes(o.description)) list.push(o.description);
    history.set(o.parentId!, list);
  }

  return candidates.map((t) => ({
    id: t.id,
    date: t.occurredAt.toISOString().slice(0, 10),
    amount: Number(t.amount),
    direction: t.direction,
    description: t.description,
    walletId: t.walletId ?? t.parent?.walletId ?? opts.defaultWalletId ?? null,
    recurrence: t.parent?.recurrence ?? null,
    history: [t.parent?.description ?? null, ...(history.get(t.parentId!) ?? [])],
    categoryId: t.category.id,
    categoryName: t.category.name,
  }));
}
