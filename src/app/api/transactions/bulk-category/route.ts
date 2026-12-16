import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildTransactionWhere } from "@/lib/transactionFilters";
import { groupRestore, planBulkCategory, type Flow } from "@/lib/bulkCategory";

/** Upper bound for one operation, so a stray "all matching" can't lock the table for long. */
const MAX_ROWS = 5000;

/**
 * Bulk categorization.
 *  - { categoryId, ids }                          → the selected rows
 *  - { categoryId, scope: "filtered", query }     → every row matching the list filters
 *  - { restore: [{ id, categoryId }] }            → undo: put each row back in its old category
 * Transfer legs and rows whose direction doesn't fit the category are skipped and counted.
 * Returns { updated, unchanged, skippedTransfers, skippedDirection, previous } — `previous` feeds undo.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const body = await request.json().catch(() => ({}));

  // ── Undo ────────────────────────────────────────────────────────────────
  if (body.restore !== undefined) {
    const groups = groupRestore(body.restore);
    if (!groups) return NextResponse.json({ error: "Invalid restore payload" }, { status: 400 });
    if ([...groups.values()].reduce((n, ids) => n + ids.length, 0) > MAX_ROWS)
      return NextResponse.json({ error: "Too many transactions" }, { status: 400 });

    const owned = await prisma.category.count({ where: { userId, id: { in: [...groups.keys()] } } });
    if (owned !== groups.size) return NextResponse.json({ error: "Category not found" }, { status: 404 });

    const results = await prisma.$transaction(
      [...groups].map(([categoryId, ids]) =>
        prisma.transaction.updateMany({ where: { userId, id: { in: ids }, isTransfer: false }, data: { categoryId } }),
      ),
    );
    return NextResponse.json({ restored: results.reduce((n, r) => n + r.count, 0) });
  }

  // ── Apply ───────────────────────────────────────────────────────────────
  const { categoryId } = body;
  if (typeof categoryId !== "string" || !categoryId)
    return NextResponse.json({ error: "categoryId is required" }, { status: 400 });
  const category = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { id: true, direction: true, archivedAt: true } });
  if (!category) return NextResponse.json({ error: "Category not found" }, { status: 404 });
  if (category.archivedAt) return NextResponse.json({ error: "This category is archived." }, { status: 409 });

  let where: Prisma.TransactionWhereInput;
  if (body.scope === "filtered") {
    const built = await buildTransactionWhere(new URLSearchParams(typeof body.query === "string" ? body.query : ""), userId);
    if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
    where = built.where;
  } else {
    const { ids } = body;
    if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== "string"))
      return NextResponse.json({ error: "ids array is required" }, { status: 400 });
    where = { userId, id: { in: ids } };
  }

  const rows = await prisma.transaction.findMany({
    where,
    select: { id: true, categoryId: true, direction: true, isTransfer: true },
    take: MAX_ROWS + 1,
  });
  if (rows.length > MAX_ROWS)
    return NextResponse.json({ error: "Too many transactions — narrow the filters" }, { status: 400 });

  const plan = planBulkCategory(rows, { id: category.id, direction: category.direction as Flow });
  const { count } = plan.change.length
    ? await prisma.transaction.updateMany({ where: { userId, id: { in: plan.change } }, data: { categoryId: category.id, categorySource: "MANUAL", categoryRuleId: null } })
    : { count: 0 };

  return NextResponse.json({
    updated: count,
    unchanged: plan.unchanged,
    skippedTransfers: plan.skippedTransfers,
    skippedDirection: plan.skippedDirection,
    previous: plan.previous,
  });
}
