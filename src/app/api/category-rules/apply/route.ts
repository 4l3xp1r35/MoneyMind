import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isTransferCategoryName, isUncategorizedName, type CategoryScope } from "@/lib/categories";
import { dateBounds, isBackfillScope, normalizeText, planBackfill, withPendingRules } from "@/lib/ruleBackfill";

/** Upper bound for one run, so a too-broad pattern can't lock the table for long. */
const MAX_ROWS = 5000;
const SAMPLE = 8;

/**
 * F08 — run a category rule over transactions already in the database.
 *
 * Preview / apply: { patterns, categoryId, scope: "uncategorized" | "existing", from?, to?, overrideManual?, dryRun? }
 *   dryRun → counts + a sample of the rows that would change, works before the rule is saved.
 *   apply  → the rules for these patterns must already be saved with this category; changed rows
 *            are marked as categorized by that rule. Returns `previous` for undo.
 * Undo: { restore: [{ id, categoryId, categorySource, categoryRuleId }] }
 *
 * Only a filtered query is run (description match + date range), never a scan of every row in JS.
 * Transfer legs, trades, vehicle-linked expenses and recurring templates are never touched.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const body = await request.json().catch(() => ({}));

  if (body.restore !== undefined) return restore(userId, body.restore);

  // ── input ──
  const patterns = Array.isArray(body.patterns)
    ? [...new Set((body.patterns as unknown[]).filter((p): p is string => typeof p === "string").map((p) => normalizeText(p).slice(0, 200)))]
    : [];
  if (patterns.length === 0 || patterns.length > 50 || patterns.some((p) => p.length < 2))
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  if (!isBackfillScope(body.scope)) return NextResponse.json({ error: "Invalid scope" }, { status: 400 });
  const range = dateBounds(body.from, body.to);
  if (!range) return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  const dryRun = body.dryRun === true;
  const overrideManual = body.overrideManual === true && body.scope === "existing";

  const category = typeof body.categoryId === "string"
    ? await prisma.category.findFirst({ where: { id: body.categoryId, userId }, select: { id: true, name: true, direction: true, archivedAt: true } })
    : null;
  if (!category) return NextResponse.json({ error: "Category not found" }, { status: 404 });
  if (category.archivedAt) return NextResponse.json({ error: "This category is archived." }, { status: 409 });
  if (isTransferCategoryName(category.name) || isUncategorizedName(category.name))
    return NextResponse.json({ error: "Invalid category" }, { status: 400 });

  // ── candidates: one filtered query on the normalized description ──
  const matchSql = Prisma.join(
    patterns.map((p) => Prisma.sql`strpos(regexp_replace(lower(t."description"), '\\s+', ' ', 'g'), ${p}) > 0`),
    " OR ",
  );
  const candidateIds = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT t."id" FROM "Transaction" t
    WHERE t."userId" = ${userId}
      AND t."isTransfer" = false
      AND t."assetId" IS NULL
      AND t."recurrence" IS NULL
      AND t."description" IS NOT NULL
      AND (${matchSql})
      ${range.gte ? Prisma.sql`AND t."occurredAt" >= ${range.gte}` : Prisma.empty}
      ${range.lt ? Prisma.sql`AND t."occurredAt" < ${range.lt}` : Prisma.empty}
    LIMIT ${MAX_ROWS + 1}`);
  if (candidateIds.length > MAX_ROWS)
    return NextResponse.json({ error: "Too many transactions — narrow the dates or the text" }, { status: 400 });

  const [rows, storedRules] = await Promise.all([
    candidateIds.length
      ? prisma.transaction.findMany({
          where: { userId, id: { in: candidateIds.map((c) => c.id) }, fuelEntry: { is: null }, chargingExpense: { is: null } },
          select: {
            id: true, description: true, direction: true, categoryId: true, categorySource: true, categoryRuleId: true, amount: true, occurredAt: true,
            category: { select: { name: true } },
          },
          orderBy: { occurredAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.categoryRule.findMany({ where: { userId }, select: { id: true, pattern: true, categoryId: true, transferWalletId: true } }),
  ]);

  const plan = planBackfill(
    rows.map((r) => ({ ...r, uncategorized: isUncategorizedName(r.category.name) })),
    {
      patterns,
      category: { id: category.id, direction: category.direction as CategoryScope },
      rules: withPendingRules(storedRules, patterns, category.id),
      scope: body.scope,
      overrideManual,
    },
  );
  const counts = {
    matched: plan.change.length + plan.outranked + plan.wrongType + plan.unchanged + plan.protectedManual + plan.categorized,
    eligible: plan.change.length,
    outranked: plan.outranked,
    wrongType: plan.wrongType,
    unchanged: plan.unchanged,
    protectedManual: plan.protectedManual,
    categorized: plan.categorized,
  };

  if (dryRun) {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const sample = plan.change.slice(0, SAMPLE).map(({ id }) => {
      const r = byId.get(id)!;
      return { id, description: r.description, amount: Number(r.amount), direction: r.direction, occurredAt: r.occurredAt, category: r.category.name };
    });
    return NextResponse.json({ ...counts, sample });
  }

  // ── apply: each changed row is tied to the saved rule that claims it ──
  const ruleIdOf = new Map(storedRules.filter((r) => patterns.includes(r.pattern) && r.categoryId === category.id && !r.transferWalletId).map((r) => [r.pattern, r.id]));
  if (patterns.some((p) => !ruleIdOf.has(p)))
    return NextResponse.json({ error: "Save the rule before applying it." }, { status: 409 });

  const before = new Map(rows.map((r) => [r.id, r]));
  const groups = new Map<string, string[]>();
  for (const c of plan.change) {
    const ruleId = ruleIdOf.get(c.pattern)!;
    groups.set(ruleId, [...(groups.get(ruleId) ?? []), c.id]);
  }
  const results = await prisma.$transaction([...groups].map(([ruleId, ids]) => prisma.transaction.updateMany({
    // Same guards as the query, in case something changed in between
    where: { userId, id: { in: ids }, isTransfer: false },
    data: { categoryId: category.id, categorySource: "RULE", categoryRuleId: ruleId },
  })));
  const previous = plan.change.map(({ id }) => {
    const r = before.get(id)!;
    return { id, categoryId: r.categoryId, categorySource: r.categorySource, categoryRuleId: r.categoryRuleId };
  });
  return NextResponse.json({ ...counts, updated: results.reduce((n, r) => n + r.count, 0), previous });
}

/** Undo: puts each row back in its previous category, with its previous source. */
async function restore(userId: string, raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ROWS)
    return NextResponse.json({ error: "Invalid restore payload" }, { status: 400 });
  const items: { id: string; categoryId: string; categorySource: "MANUAL" | "RULE"; categoryRuleId: string | null }[] = [];
  for (const it of raw) {
    const { id, categoryId, categorySource, categoryRuleId } = (it ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof categoryId !== "string" || !categoryId ||
        (categorySource !== "MANUAL" && categorySource !== "RULE") ||
        (categoryRuleId !== null && categoryRuleId !== undefined && typeof categoryRuleId !== "string"))
      return NextResponse.json({ error: "Invalid restore payload" }, { status: 400 });
    items.push({ id, categoryId, categorySource, categoryRuleId: (categoryRuleId as string | null | undefined) ?? null });
  }

  const catIds = [...new Set(items.map((i) => i.categoryId))];
  const ruleIds = [...new Set(items.map((i) => i.categoryRuleId).filter((r): r is string => !!r))];
  const [ownedCats, ownedRules] = await Promise.all([
    prisma.category.count({ where: { userId, id: { in: catIds } } }),
    prisma.categoryRule.findMany({ where: { userId, id: { in: ruleIds } }, select: { id: true } }),
  ]);
  if (ownedCats !== catIds.length) return NextResponse.json({ error: "Category not found" }, { status: 404 });
  // A rule deleted since then: the row just loses the link
  const liveRules = new Set(ownedRules.map((r) => r.id));

  const groups = new Map<string, { data: Prisma.TransactionUncheckedUpdateManyInput; ids: string[] }>();
  for (const i of items) {
    const ruleId = i.categoryRuleId && liveRules.has(i.categoryRuleId) ? i.categoryRuleId : null;
    const key = `${i.categoryId}|${i.categorySource}|${ruleId}`;
    const g = groups.get(key) ?? { data: { categoryId: i.categoryId, categorySource: i.categorySource, categoryRuleId: ruleId }, ids: [] };
    g.ids.push(i.id);
    groups.set(key, g);
  }
  const results = await prisma.$transaction([...groups.values()].map(({ data, ids }) =>
    prisma.transaction.updateMany({ where: { userId, id: { in: ids }, isTransfer: false }, data })));
  return NextResponse.json({ restored: results.reduce((n, r) => n + r.count, 0) });
}
