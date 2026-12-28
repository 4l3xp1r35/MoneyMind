import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomUUID } from "crypto";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet, getOrCreateTransferCategories } from "@/lib/wallet";
import { getOrCreateUncategorizedCategory } from "@/lib/uncategorized";
import { planImportCategory } from "@/lib/importCategories";
import type { CategoryScope } from "@/lib/categories";
import { isLinkPurpose, roleForPurpose, type LinkPurpose } from "@/lib/debts";

interface ImportRow {
  date?: string;
  amount?: number;
  description?: string;
  categoryId?: string;
  /** Pattern of the rule that set categoryId (left out when the user picked the category) */
  rule?: string;
  direction?: string;
  replaceId?: unknown;
  /** Account for this row; falls back to the request's walletId, then the default account. */
  walletId?: string;
  /** Rows sharing a pairId are the two legs of one transfer between the user's accounts. */
  pairId?: string;
  /** An existing transaction in another account that is the other leg of this transfer: it gets converted into one. */
  linkId?: string;
  /** Transfer with another account that has no statement: the mirrored leg is created there too. */
  transferWalletId?: string;
  /** Link this row to one of the user's debts (regular rows only), with what it does to the balance */
  debtId?: string;
  debtPurpose?: LinkPurpose;
  /** Client key: the response maps it to the saved transaction's id (e.g. to attach its invoice next) */
  ref?: string;
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const { rows, walletId, uncategorizedName } = (await request.json()) as { rows?: ImportRow[]; walletId?: string; uncategorizedName?: string };

  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "rows array is required" }, { status: 400 });
  }
  if (rows.length > 5000) return NextResponse.json({ error: "Too many rows (max 5000 per request)" }, { status: 413 });

  // ── accounts: every wallet referenced must belong to this user ──
  const fallbackWallet = typeof walletId === "string" && walletId ? walletId : await getOrCreateDefaultWallet(userId);
  const walletIds = [...new Set([fallbackWallet, ...rows.flatMap((r) => [r.walletId, r.transferWalletId]).filter((w): w is string => typeof w === "string" && !!w)])];
  const ownedWallets = await prisma.wallet.count({ where: { id: { in: walletIds }, userId } });
  if (ownedWallets !== walletIds.length)
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  const walletOf = (r: ImportRow) => (typeof r.walletId === "string" && r.walletId ? r.walletId : fallbackWallet);

  const valid = (r: ImportRow) => typeof r.amount === "number" && r.amount > 0 && !!r.date && !isNaN(Date.parse(r.date));

  // ── transfers: both legs must be present (one EXPENSE, one INCOME) ──
  const byPair = new Map<string, ImportRow[]>();
  for (const r of rows) {
    if (typeof r.pairId === "string" && r.pairId && valid(r)) {
      const list = byPair.get(r.pairId);
      if (list) list.push(r); else byPair.set(r.pairId, [r]);
    }
  }
  const pairs = [...byPair.values()].filter((legs) =>
    legs.length === 2 && legs.some((l) => l.direction === "EXPENSE") && legs.some((l) => l.direction === "INCOME")
  );
  const pairedRows = new Set(pairs.flat());

  // ── links: a new row + an existing transaction in another account → one transfer ──
  const linkIds = [...new Set(rows.filter((r) => !pairedRows.has(r) && typeof r.linkId === "string" && r.linkId && valid(r)).map((r) => r.linkId as string))];
  const linkTargets = linkIds.length
    ? await prisma.transaction.findMany({
        where: { id: { in: linkIds }, userId, isTransfer: false, recurrence: null },
        select: { id: true, direction: true, walletId: true },
      })
    : [];
  const defaultWallet = linkTargets.some((t) => !t.walletId) ? await getOrCreateDefaultWallet(userId) : null;
  const linkTarget = new Map(linkTargets.map((t) => [t.id, t]));
  const usedLinks = new Set<string>();
  const linked = new Map<ImportRow, (typeof linkTargets)[number]>();
  for (const r of rows) {
    if (pairedRows.has(r) || typeof r.linkId !== "string" || !valid(r)) continue;
    const t = linkTarget.get(r.linkId);
    // Opposite direction, different account, each existing transaction linked at most once
    if (!t || usedLinks.has(t.id) || t.direction === r.direction || (t.walletId ?? defaultWallet) === walletOf(r)) continue;
    if (r.direction !== "INCOME" && r.direction !== "EXPENSE") continue;
    usedLinks.add(t.id);
    linked.set(r, t);
  }

  // ── manual transfers: the row's account ↔ another account, both legs created here ──
  const manual = rows.filter((r) =>
    !pairedRows.has(r) && !linked.has(r) && valid(r) &&
    typeof r.transferWalletId === "string" && !!r.transferWalletId && r.transferWalletId !== walletOf(r) &&
    (r.direction === "INCOME" || r.direction === "EXPENSE"));
  const manualRows = new Set(manual);

  // ── regular rows: categorizing is optional (F07) ──
  // A row without a category of this user goes to the "Unknown" bucket instead of being left
  // out, so importing never waits for categorization and every movement counts in the totals.
  const regular = rows.filter((r) => !pairedRows.has(r) && !linked.has(r) && !manualRows.has(r) && valid(r));
  const categoryIds = [...new Set(regular.map((r) => r.categoryId).filter((c): c is string => typeof c === "string" && !!c))];
  const validCategories = categoryIds.length
    ? await prisma.category.findMany({ where: { id: { in: categoryIds }, userId }, select: { id: true, direction: true } })
    : [];
  const validCatMap = new Map<string, CategoryScope>(validCategories.map((c) => [c.id, c.direction]));

  const plans = regular.map((r) => planImportCategory(r, validCatMap));

  // F08: a category that came from one of the user's rules is marked as such (and can be updated by
  // rules later); anything else the user picked is manual, protected from retroactive rules.
  const rulePatterns = [...new Set(regular.map((r) => r.rule).filter((p): p is string => typeof p === "string" && !!p))];
  const ruleByPattern = new Map(rulePatterns.length
    ? (await prisma.categoryRule.findMany({ where: { userId, pattern: { in: rulePatterns }, transferWalletId: null }, select: { id: true, pattern: true, categoryId: true } }))
        .map((r) => [r.pattern, r])
    : []);
  const sourceOf = (r: ImportRow, categoryId: string | null) => {
    const rule = typeof r.rule === "string" ? ruleByPattern.get(r.rule) : undefined;
    return rule && categoryId && rule.categoryId === categoryId
      ? { categorySource: "RULE" as const, categoryRuleId: rule.id }
      : { categorySource: "MANUAL" as const, categoryRuleId: null };
  };
  // Debts: every one referenced must be the user's; REPLACE needs a starting amount to replace
  const debtIds = [...new Set(regular.map((r) => r.debtId).filter((d): d is string => typeof d === "string" && !!d))];
  const debts = debtIds.length ? await prisma.debt.findMany({ where: { id: { in: debtIds }, userId }, select: { id: true, initialAmount: true } }) : [];
  if (debts.length !== debtIds.length) return NextResponse.json({ error: "Debt not found" }, { status: 404 });
  for (const r of regular) {
    if (!r.debtId) continue;
    if (!isLinkPurpose(r.debtPurpose)) return NextResponse.json({ error: "Choose what each transaction does to the debt." }, { status: 400 });
    if (r.debtPurpose === "REPLACE" && Number(debts.find((d) => d.id === r.debtId)!.initialAmount) <= 0)
      return NextResponse.json({ error: "This debt has no starting amount to replace." }, { status: 400 });
  }
  const replacedDebts = [...new Set(regular.filter((r) => r.debtId && r.debtPurpose === "REPLACE").map((r) => r.debtId as string))];
  const debtOf = (r: ImportRow) => (r.debtId && isLinkPurpose(r.debtPurpose)
    ? { debtId: r.debtId, debtRole: roleForPurpose(r.debtPurpose), debtAmount: null }
    : {});
  const refOf = (r: ImportRow) => (typeof r.ref === "string" && r.ref ? r.ref.slice(0, 64) : undefined);

  const bucket = plans.some((p) => !p.categoryId) ? await getOrCreateUncategorizedCategory(userId, uncategorizedName) : null;

  const data = regular.map((r, i) => ({
    replaceId:   typeof r.replaceId === "string" ? r.replaceId : undefined,
    ref:         refOf(r),
    ...debtOf(r),
    userId,
    categoryId:  plans[i].categoryId ?? bucket!.id,
    ...sourceOf(r, plans[i].categoryId),
    direction:   plans[i].direction,
    amount:      r.amount as number,
    description: r.description?.slice(0, 500) || null,
    occurredAt:  new Date(r.date as string),
    walletId:    walletOf(r),
    // Overwriting an existing transaction without a category of its own keeps the existing one
    keepCategory: !plans[i].categoryId,
  }));
  if (data.length === 0 && pairs.length === 0 && linked.size === 0 && manual.length === 0) {
    return NextResponse.json({ error: "No valid rows (each needs a date and a positive amount)" }, { status: 400 });
  }

  // Each leg keeps its own amount: for a currency exchange they differ by the spread,
  // so both account balances end up exact. Transfers are excluded from income/expense stats.
  const transferData: typeof data = [];
  const linkUpdates: { id: string; categoryId: string; transferId: string }[] = [];
  if (pairs.length > 0 || linked.size > 0 || manual.length > 0) {
    const { expense: expCat, income: incCat } = await getOrCreateTransferCategories(userId);
    for (const r of manual) {
      const transferId = randomUUID();
      const dir = r.direction as "INCOME" | "EXPENSE";
      const leg = (d: "INCOME" | "EXPENSE", wallet: string) => ({
        replaceId:   undefined,
        ref:         undefined,
        userId,
        categoryId:  d === "EXPENSE" ? expCat.id : incCat.id,
        direction:   d,
        amount:      r.amount as number,
        description: r.description?.slice(0, 500) || null,
        occurredAt:  new Date(r.date as string),
        walletId:    wallet,
        keepCategory: false,
        categorySource: "MANUAL" as const,
        categoryRuleId: null,
        ...{ isTransfer: true, transferId },
      });
      transferData.push(leg(dir, walletOf(r)), leg(dir === "EXPENSE" ? "INCOME" : "EXPENSE", r.transferWalletId as string));
    }
    for (const [r, t] of linked) {
      const transferId = randomUUID();
      const dir = r.direction as "INCOME" | "EXPENSE";
      transferData.push({
        replaceId:   undefined,
        ref:         undefined,
        userId,
        categoryId:  dir === "EXPENSE" ? expCat.id : incCat.id,
        direction:   dir,
        amount:      r.amount as number,
        description: r.description?.slice(0, 500) || null,
        occurredAt:  new Date(r.date as string),
        walletId:    walletOf(r),
        keepCategory: false,
        categorySource: "MANUAL" as const,
        categoryRuleId: null,
        ...{ isTransfer: true, transferId },
      });
      linkUpdates.push({ id: t.id, categoryId: t.direction === "EXPENSE" ? expCat.id : incCat.id, transferId });
    }
    for (const legs of pairs) {
      const transferId = randomUUID();
      for (const l of legs) {
        const dir = l.direction === "EXPENSE" ? "EXPENSE" : "INCOME";
        transferData.push({
          replaceId:   undefined,
          ref:         undefined,
          userId,
          categoryId:  dir === "EXPENSE" ? expCat.id : incCat.id,
          direction:   dir,
          amount:      l.amount as number,
          description: l.description?.slice(0, 500) || null,
          occurredAt:  new Date(l.date as string),
          walletId:    walletOf(l),
          keepCategory: false,
        categorySource: "MANUAL" as const,
        categoryRuleId: null,
          ...{ isTransfer: true, transferId },
        });
      }
    }
  }

  // Rows marked with replaceId overwrite that existing transaction in place (keeps its wallet/links).
  // Transfers and recurring templates are never overwritten.
  const replaceIds = [...new Set(data.filter((d) => d.replaceId).map((d) => d.replaceId as string))];
  const replaceTargets = await prisma.transaction.findMany({
    where: { id: { in: replaceIds }, userId, isTransfer: false, recurrence: null },
    select: { id: true, parentId: true },
  });
  const replaceable = new Set(replaceTargets.map((t) => t.id));
  // Recurring occurrences reconciled with a statement row take the statement's account
  // (older generated copies have none); everything else keeps its own.
  const reconciled = new Set(replaceTargets.filter((t) => t.parentId).map((t) => t.id));

  const toUpdate = data.filter((d) => d.replaceId && replaceable.has(d.replaceId));
  const toCreate = [...data.filter((d) => !d.replaceId || !replaceable.has(d.replaceId)), ...transferData];
  // Rows the client wants to find again get their id chosen here (createMany returns no ids)
  const refs: Record<string, string> = {};
  for (const d of toUpdate) if (d.ref) refs[d.ref] = d.replaceId!;
  const created = toCreate.map(({ ref, ...d }) => {
    if (!ref) return d;
    const id = randomUUID();
    refs[ref] = id;
    return { ...d, id };
  });
  const uncategorized = toCreate.filter((d) => d.keepCategory).length;
  const seen = new Set<string>();

  const results = await prisma.$transaction([
    ...toUpdate
      .filter((d) => !seen.has(d.replaceId!) && seen.add(d.replaceId!))
      .map(({ replaceId, ref: _ref, userId: _u, walletId, keepCategory, categoryId, categorySource, categoryRuleId, ...rest }) => {
        const fields = keepCategory ? rest : { ...rest, categoryId, categorySource, categoryRuleId };
        return prisma.transaction.update({ where: { id: replaceId! }, data: reconciled.has(replaceId!) ? { ...fields, walletId } : fields });
      }),
    // The existing leg keeps its amount, date and description; it only becomes a transfer
    ...linkUpdates.map((u) => prisma.transaction.update({
      where: { id: u.id },
      data: { isTransfer: true, transferId: u.transferId, categoryId: u.categoryId, typeId: null },
    })),
    // The linked transaction now stands for the starting amount typed by hand (as when linking on the debts page)
    ...replacedDebts.map((id) => prisma.debt.update({ where: { id }, data: { initialAmount: 0 } })),
    prisma.transaction.createMany({ data: created.map(({ replaceId: _r, keepCategory: _k, ...d }) => d) }),
  ]);

  const inserted = results[results.length - 1] as { count: number };
  return NextResponse.json({
    inserted: inserted.count,
    replaced: results.length - 1 - linkUpdates.length - replacedDebts.length,
    refs,
    transfers: pairs.length + linkUpdates.length + manual.length,
    linked: linkUpdates.length,
    mirrored: manual.length, // legs created in the other account, not rows of this statement
    uncategorized,           // rows put in the "Unknown" bucket, to categorize later
    uncategorizedCategory: bucket ? { id: bucket.id, name: bucket.name } : null,
  });
}
