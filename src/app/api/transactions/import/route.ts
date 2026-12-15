import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomUUID } from "crypto";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet, getOrCreateTransferCategories } from "@/lib/wallet";

interface ImportRow {
  date?: string;
  amount?: number;
  description?: string;
  categoryId?: string;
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
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const { rows, walletId } = (await request.json()) as { rows?: ImportRow[]; walletId?: string };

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

  // ── regular rows: need a category of this user ──
  // ── manual transfers: the row's account ↔ another account, both legs created here ──
  const manual = rows.filter((r) =>
    !pairedRows.has(r) && !linked.has(r) && valid(r) &&
    typeof r.transferWalletId === "string" && !!r.transferWalletId && r.transferWalletId !== walletOf(r) &&
    (r.direction === "INCOME" || r.direction === "EXPENSE"));
  const manualRows = new Set(manual);

  const regular = rows.filter((r) => !pairedRows.has(r) && !linked.has(r) && !manualRows.has(r));
  const categoryIds = [...new Set(regular.map((r) => r.categoryId).filter((c): c is string => !!c))];
  if (categoryIds.length === 0 && pairs.length === 0 && linked.size === 0 && manual.length === 0) {
    return NextResponse.json({ error: "Each row must have a categoryId" }, { status: 400 });
  }

  const validCategories = await prisma.category.findMany({
    where: { id: { in: categoryIds }, userId },
    select: { id: true, direction: true },
  });
  const validCatMap = new Map(validCategories.map((c) => [c.id, c.direction]));

  const data = regular
    .filter((r) => valid(r) && r.categoryId && validCatMap.has(r.categoryId))
    .map((r) => ({
      replaceId:   typeof r.replaceId === "string" ? r.replaceId : undefined,
      userId,
      categoryId:  r.categoryId as string,
      // An income/expense-only category decides the direction; a "both" category keeps the row's own
      direction:   (() => { const scope = validCatMap.get(r.categoryId as string); return scope && scope !== "BOTH" ? scope : r.direction === "INCOME" ? "INCOME" : "EXPENSE"; })() as "INCOME" | "EXPENSE",
      amount:      r.amount as number,
      description: r.description?.slice(0, 500) || null,
      occurredAt:  new Date(r.date as string),
      walletId:    walletOf(r),
    }));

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
        userId,
        categoryId:  d === "EXPENSE" ? expCat.id : incCat.id,
        direction:   d,
        amount:      r.amount as number,
        description: r.description?.slice(0, 500) || null,
        occurredAt:  new Date(r.date as string),
        walletId:    wallet,
        ...{ isTransfer: true, transferId },
      });
      transferData.push(leg(dir, walletOf(r)), leg(dir === "EXPENSE" ? "INCOME" : "EXPENSE", r.transferWalletId as string));
    }
    for (const [r, t] of linked) {
      const transferId = randomUUID();
      const dir = r.direction as "INCOME" | "EXPENSE";
      transferData.push({
        replaceId:   undefined,
        userId,
        categoryId:  dir === "EXPENSE" ? expCat.id : incCat.id,
        direction:   dir,
        amount:      r.amount as number,
        description: r.description?.slice(0, 500) || null,
        occurredAt:  new Date(r.date as string),
        walletId:    walletOf(r),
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
          userId,
          categoryId:  dir === "EXPENSE" ? expCat.id : incCat.id,
          direction:   dir,
          amount:      l.amount as number,
          description: l.description?.slice(0, 500) || null,
          occurredAt:  new Date(l.date as string),
          walletId:    walletOf(l),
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
  const seen = new Set<string>();

  const results = await prisma.$transaction([
    ...toUpdate
      .filter((d) => !seen.has(d.replaceId!) && seen.add(d.replaceId!))
      .map(({ replaceId, userId: _u, walletId, ...fields }) =>
        prisma.transaction.update({ where: { id: replaceId! }, data: reconciled.has(replaceId!) ? { ...fields, walletId } : fields })),
    // The existing leg keeps its amount, date and description; it only becomes a transfer
    ...linkUpdates.map((u) => prisma.transaction.update({
      where: { id: u.id },
      data: { isTransfer: true, transferId: u.transferId, categoryId: u.categoryId, typeId: null },
    })),
    prisma.transaction.createMany({ data: toCreate.map(({ replaceId: _r, ...d }) => d) }),
  ]);

  const created = results[results.length - 1] as { count: number };
  return NextResponse.json({
    inserted: created.count,
    replaced: results.length - 1 - linkUpdates.length,
    transfers: pairs.length + linkUpdates.length + manual.length,
    linked: linkUpdates.length,
    mirrored: manual.length, // legs created in the other account, not rows of this statement
  });
}
