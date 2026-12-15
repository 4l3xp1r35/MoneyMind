import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isTransferCategoryName, isUncategorizedName, UNCATEGORIZED_CATEGORY_NAMES } from "@/lib/categories";
import {
  isRemovalAction, planBudgetMerge, removalBlocker, scopeAfterMerge, type CategoryImpact, type Scope,
} from "@/lib/categoryRemoval";

/** Everything that points at the category: transactions (by direction), budgets, rules, recurring templates. */
async function impactOf(userId: string, categoryId: string): Promise<CategoryImpact> {
  const [byDirection, budgets, rules, recurring] = await Promise.all([
    prisma.transaction.groupBy({ by: ["direction"], where: { userId, categoryId }, _count: { _all: true } }),
    prisma.budget.count({ where: { userId, categoryId } }),
    prisma.categoryRule.count({ where: { userId, categoryId } }),
    prisma.transaction.count({ where: { userId, categoryId, recurrence: { not: null } } }),
  ]);
  const income = byDirection.find((d) => d.direction === "INCOME")?._count._all ?? 0;
  const expense = byDirection.find((d) => d.direction === "EXPENSE")?._count._all ?? 0;
  return { transactions: income + expense, income, expense, budgets, rules, recurring };
}

async function ownCategory(userId: string, id: unknown) {
  if (typeof id !== "string" || !id) return null;
  return prisma.category.findFirst({
    where: { id, userId },
    include: { group: { select: { id: true, name: true } } },
  });
}

/**
 * GET /api/category/remove?id=… — what deleting this category would touch, for the dialog:
 * { category, impact, uncategorized: { id, name } | null }
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const category = await ownCategory(userId, new URL(request.url).searchParams.get("id"));
  if (!category) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [impact, uncategorized] = await Promise.all([
    impactOf(userId, category.id),
    findUncategorized(userId, category.id),
  ]);
  return NextResponse.json({
    category: {
      id: category.id, name: category.name, direction: category.direction,
      group: category.group, archivedAt: category.archivedAt,
      isTransfer: isTransferCategoryName(category.name), isUncategorized: isUncategorizedName(category.name),
    },
    impact,
    uncategorized: uncategorized ? { id: uncategorized.id, name: uncategorized.name } : null,
  });
}

/** The user's existing "not categorized yet" bucket (not the one being removed). */
function findUncategorized(userId: string, exceptId: string) {
  return prisma.category.findFirst({
    where: { userId, id: { not: exceptId }, archivedAt: null, name: { in: UNCATEGORIZED_CATEGORY_NAMES, mode: "insensitive" } },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * POST /api/category/remove
 *   { id, action: "merge", targetId }        → transactions, budgets and rules move to targetId; category deleted
 *   { id, action: "uncategorize", uncategorizedName? } → transactions to the "Unknown" bucket; budgets and rules dropped; deleted
 *   { id, action: "archive" }                → kept on its transactions, hidden for new ones; its rules are dropped
 *   { id, action: "delete" }                 → only when no transaction uses it
 *   { id, action: "restore" }                → un-archive
 * Everything runs in one database transaction: either all of it happens or nothing does.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const body = await request.json().catch(() => ({}));
  const source = await ownCategory(userId, body.id);
  if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (body.action === "restore") {
    if (!source.archivedAt) return NextResponse.json({ restored: false });
    await prisma.category.update({ where: { id: source.id }, data: { archivedAt: null } });
    return NextResponse.json({ restored: true });
  }
  if (!isRemovalAction(body.action)) return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  const action = body.action;

  const target = action === "merge" ? await ownCategory(userId, body.targetId) : null;
  if (action === "merge" && !target) return NextResponse.json({ error: "Target category not found" }, { status: 404 });

  const impact = await impactOf(userId, source.id);
  const blocker = removalBlocker(
    action,
    { id: source.id, isTransfer: isTransferCategoryName(source.name), isUncategorized: isUncategorizedName(source.name), archived: !!source.archivedAt },
    impact,
    target && { id: target.id, isTransfer: isTransferCategoryName(target.name), archived: !!target.archivedAt },
  );
  if (blocker) return NextResponse.json({ error: blocker }, { status: 409 });

  const where = { userId, categoryId: source.id };

  if (action === "archive") {
    const [, rules] = await prisma.$transaction([
      prisma.category.update({ where: { id: source.id }, data: { archivedAt: new Date() } }),
      prisma.categoryRule.deleteMany({ where }),
    ]);
    return NextResponse.json({ action, transactions: impact.transactions, rulesRemoved: rules.count, budgetsKept: impact.budgets });
  }

  if (action === "delete") {
    // Budgets and rules go with it (cascade); the blocker already made sure no transaction does
    await prisma.category.delete({ where: { id: source.id } });
    return NextResponse.json({ action, budgetsRemoved: impact.budgets, rulesRemoved: impact.rules });
  }

  if (action === "uncategorize") {
    // Name for a new bucket, in the user's language — only one of the known "Unknown" names
    const name = typeof body.uncategorizedName === "string" && isUncategorizedName(body.uncategorizedName)
      ? body.uncategorizedName.trim() : "Unknown";
    const result = await prisma.$transaction(async (tx) => {
      // An active bucket first; an archived one is brought back rather than clashing on the name
      let bucket = await tx.category.findFirst({
        where: { userId, id: { not: source.id }, name: { in: UNCATEGORIZED_CATEGORY_NAMES, mode: "insensitive" } },
        orderBy: [{ archivedAt: { sort: "desc", nulls: "first" } }, { createdAt: "asc" }],
      });
      if (!bucket) bucket = await tx.category.create({ data: { userId, name, direction: "BOTH" } });
      // The bucket takes income and expenses, so it is always "BOTH"
      else if (bucket.direction !== "BOTH" || bucket.archivedAt)
        bucket = await tx.category.update({ where: { id: bucket.id }, data: { direction: "BOTH", archivedAt: null } });

      const moved = await tx.transaction.updateMany({ where, data: { categoryId: bucket.id } });
      const budgets = await tx.budget.deleteMany({ where });
      const rules = await tx.categoryRule.deleteMany({ where });
      await tx.category.delete({ where: { id: source.id } });
      return { moved: moved.count, budgetsRemoved: budgets.count, rulesRemoved: rules.count, into: { id: bucket.id, name: bucket.name } };
    }, { timeout: 30_000 });
    return NextResponse.json({ action, ...result });
  }

  // ── merge ────────────────────────────────────────────────────────────────
  const into = target!;
  const scope = scopeAfterMerge(into.direction as Scope, impact);
  const result = await prisma.$transaction(async (tx) => {
    if (scope !== into.direction) await tx.category.update({ where: { id: into.id }, data: { direction: scope } });

    const moved = await tx.transaction.updateMany({ where, data: { categoryId: into.id } });

    const [srcBudgets, tgtBudgets] = await Promise.all([
      tx.budget.findMany({ where, select: { id: true, month: true, amount: true } }),
      tx.budget.findMany({ where: { userId, categoryId: into.id }, select: { id: true, month: true, amount: true } }),
    ]);
    const toRow = (b: { id: string; month: string; amount: unknown }) => ({ id: b.id, month: b.month, amount: Number(b.amount) });
    const plan = planBudgetMerge(srcBudgets.map(toRow), tgtBudgets.map(toRow));
    // Fold shared months first, so moving the rest can't hit the (category, month) unique key
    for (const a of plan.add) await tx.budget.update({ where: { id: a.id }, data: { amount: a.amount } });
    if (plan.drop.length) await tx.budget.deleteMany({ where: { id: { in: plan.drop } } });
    if (plan.move.length) await tx.budget.updateMany({ where: { id: { in: plan.move } }, data: { categoryId: into.id } });

    const rules = await tx.categoryRule.updateMany({ where, data: { categoryId: into.id } });
    await tx.category.delete({ where: { id: source.id } });
    return {
      moved: moved.count, budgetsMoved: plan.move.length, budgetsMerged: plan.add.length,
      rulesMoved: rules.count, widenedTo: scope !== into.direction ? scope : null,
    };
  }, { timeout: 30_000 });
  return NextResponse.json({ action, into: { id: into.id, name: into.name }, ...result });
}
