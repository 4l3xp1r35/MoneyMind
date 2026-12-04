import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet } from "@/lib/wallet";

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { rows, walletId } = await request.json();

  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "rows array is required" }, { status: 400 });
  }

  // Validate all category IDs belong to this user
  const categoryIds = [...new Set(rows.map((r: { categoryId: string }) => r.categoryId).filter(Boolean))];
  if (categoryIds.length === 0) {
    return NextResponse.json({ error: "Each row must have a categoryId" }, { status: 400 });
  }

  const validCategories = await prisma.category.findMany({
    where: { id: { in: categoryIds }, userId: session.user.id },
    select: { id: true, direction: true },
  });
  const validCatMap = new Map(validCategories.map((c) => [c.id, c.direction]));

  // Every imported transaction belongs to the chosen account (default account if none given)
  let resolvedWalletId: string;
  if (typeof walletId === "string" && walletId) {
    const wallet = await prisma.wallet.findUnique({ where: { id: walletId }, select: { userId: true } });
    if (!wallet || wallet.userId !== session.user.id)
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    resolvedWalletId = walletId;
  } else {
    resolvedWalletId = await getOrCreateDefaultWallet(session.user.id);
  }

  const data = rows
    .filter((r: { date?: string; amount?: number; categoryId?: string }) =>
      r.amount > 0 && r.date && r.categoryId && validCatMap.has(r.categoryId)
    )
    .map((r: { date: string; amount: number; description: string; categoryId: string; direction: string; replaceId?: unknown }) => ({
      replaceId:   typeof r.replaceId === "string" ? r.replaceId : undefined,
      userId:      session.user.id,
      categoryId:  r.categoryId,
      direction:   (validCatMap.get(r.categoryId) ?? r.direction) as "INCOME" | "EXPENSE",
      amount:      r.amount,
      description: r.description?.slice(0, 500) || null,
      occurredAt:  new Date(r.date),
      walletId:    resolvedWalletId,
    }));

  // Rows marked with replaceId overwrite that existing transaction in place (keeps its wallet/links).
  // Transfers and recurring templates are never overwritten.
  const replaceIds = [...new Set(data.filter((d) => d.replaceId).map((d) => d.replaceId as string))];
  const replaceable = new Set(
    (await prisma.transaction.findMany({
      where: { id: { in: replaceIds }, userId: session.user.id, isTransfer: false, recurrence: null },
      select: { id: true },
    })).map((t) => t.id)
  );

  const toUpdate = data.filter((d) => d.replaceId && replaceable.has(d.replaceId));
  const toCreate = data.filter((d) => !d.replaceId || !replaceable.has(d.replaceId));
  const seen = new Set<string>();

  const results = await prisma.$transaction([
    ...toUpdate
      .filter((d) => !seen.has(d.replaceId!) && seen.add(d.replaceId!))
      .map(({ replaceId, userId: _u, walletId: _w, ...fields }) =>
        prisma.transaction.update({ where: { id: replaceId! }, data: fields })),
    prisma.transaction.createMany({ data: toCreate.map(({ replaceId: _r, ...d }) => d) }),
  ]);

  const created = results[results.length - 1] as { count: number };
  return NextResponse.json({ inserted: created.count, replaced: results.length - 1 });
}
