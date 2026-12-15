import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reconcile } from "@/lib/recurringMatch";
import { getMatchTolerance } from "@/lib/recurringCandidates";

const DAY_MS = 86_400_000;

function nextDate(from: Date, recurrence: string): Date {
  const d = new Date(from);
  if (recurrence === "WEEKLY") d.setDate(d.getDate() + 7);
  else if (recurrence === "MONTHLY") d.setMonth(d.getMonth() + 1);
  else if (recurrence === "YEARLY") d.setFullYear(d.getFullYear() + 1);
  return d;
}

/**
 * Generates the due occurrence of each recurring transaction. When the real transaction is already
 * there (imported from a statement, possibly a few days early/late and with the bank's own wording),
 * it is linked to the recurring one instead of creating a duplicate. Only an unambiguous, probable
 * match is linked automatically; otherwise the occurrence is generated and the next statement import
 * offers the reconciliation for the user to confirm.
 */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const now = new Date();

  // Find all recurring transactions due for this user
  const due = await prisma.transaction.findMany({
    where: { userId, recurrence: { not: null }, nextOccurrence: { lte: now } },
  });

  if (due.length === 0) {
    return NextResponse.json({ generated: 0, reconciled: 0 });
  }

  const tol = await getMatchTolerance(userId);
  const defaultWallet = await prisma.wallet.findFirst({ where: { userId, isDefault: true }, select: { id: true } });
  const linked = new Set<string>();
  let generated = 0;
  let reconciled = 0;

  for (const template of due) {
    if (!template.recurrence || !template.nextOccurrence) continue;
    const when = template.nextOccurrence;

    // Real transactions around the expected date that no recurring transaction has claimed yet
    const nearby = await prisma.transaction.findMany({
      where: {
        userId,
        parentId: null,
        recurrence: null,
        isTransfer: false,
        direction: template.direction,
        occurredAt: { gte: new Date(when.getTime() - (tol.days + 1) * DAY_MS), lt: new Date(when.getTime() + (tol.days + 1) * DAY_MS) },
      },
      select: { id: true, amount: true, occurredAt: true, description: true, walletId: true },
    });
    const history = await prisma.transaction.findMany({
      where: { userId, parentId: template.id }, select: { description: true }, orderBy: { occurredAt: "desc" }, take: 6,
    });
    const free = nearby.filter((t) => !linked.has(t.id));
    // The predicted occurrence against the real transactions: several close candidates make it ambiguous
    const results = reconcile(
      free.map((t) => ({ date: t.occurredAt.toISOString().slice(0, 10), amount: Number(t.amount), direction: template.direction, description: t.description, walletId: t.walletId ?? defaultWallet?.id ?? null })),
      [{
        id: template.id, date: when.toISOString().slice(0, 10), amount: Number(template.amount), direction: template.direction,
        description: template.description, walletId: template.walletId ?? defaultWallet?.id ?? null, recurrence: template.recurrence,
        history: history.map((h) => h.description),
      }],
      tol,
    );
    const hit = results.findIndex((r) => r?.status === "probable");

    if (hit !== -1) {
      // The bank's transaction is this occurrence: link it, keep its real date, amount and wording
      await prisma.transaction.update({ where: { id: free[hit].id }, data: { parentId: template.id } });
      linked.add(free[hit].id);
      reconciled++;
    } else {
      await prisma.transaction.create({
        data: {
          userId: template.userId,
          amount: template.amount,
          direction: template.direction,
          categoryId: template.categoryId,
          typeId: template.typeId,
          description: template.description,
          occurredAt: when,
          walletId: template.walletId,
          parentId: template.id,
          // not recurring itself — it's a generated copy
        },
      });
      generated++;
    }

    // Advance nextOccurrence on the template
    await prisma.transaction.update({
      where: { id: template.id },
      data: { nextOccurrence: nextDate(when, template.recurrence) },
    });
  }

  return NextResponse.json({ generated, reconciled });
}
