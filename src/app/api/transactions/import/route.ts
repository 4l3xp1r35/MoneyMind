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
  const walletIds = [...new Set([fallbackWallet, ...rows.map((r) => r.walletId).filter((w): w is string => typeof w === "string" && !!w)])];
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

  // ── regular rows: need a category of this user ──
  const regular = rows.filter((r) => !pairedRows.has(r));
  const categoryIds = [...new Set(regular.map((r) => r.categoryId).filter((c): c is string => !!c))];
  if (categoryIds.length === 0 && pairs.length === 0) {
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
      direction:   (validCatMap.get(r.categoryId as string) ?? r.direction) as "INCOME" | "EXPENSE",
      amount:      r.amount as number,
      description: r.description?.slice(0, 500) || null,
      occurredAt:  new Date(r.date as string),
      walletId:    walletOf(r),
    }));

  // Each leg keeps its own amount: for a currency exchange they differ by the spread,
  // so both account balances end up exact. Transfers are excluded from income/expense stats.
  const transferData: typeof data = [];
  if (pairs.length > 0) {
    const { expense: expCat, income: incCat } = await getOrCreateTransferCategories(userId);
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
  const replaceable = new Set(
    (await prisma.transaction.findMany({
      where: { id: { in: replaceIds }, userId, isTransfer: false, recurrence: null },
      select: { id: true },
    })).map((t) => t.id)
  );

  const toUpdate = data.filter((d) => d.replaceId && replaceable.has(d.replaceId));
  const toCreate = [...data.filter((d) => !d.replaceId || !replaceable.has(d.replaceId)), ...transferData];
  const seen = new Set<string>();

  const results = await prisma.$transaction([
    ...toUpdate
      .filter((d) => !seen.has(d.replaceId!) && seen.add(d.replaceId!))
      .map(({ replaceId, userId: _u, walletId: _w, ...fields }) =>
        prisma.transaction.update({ where: { id: replaceId! }, data: fields })),
    prisma.transaction.createMany({ data: toCreate.map(({ replaceId: _r, ...d }) => d) }),
  ]);

  const created = results[results.length - 1] as { count: number };
  return NextResponse.json({ inserted: created.count, replaced: results.length - 1, transfers: pairs.length });
}
