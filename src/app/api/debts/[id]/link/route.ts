import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDebtRole, roleFor } from "@/lib/debts";

async function ownedDebt(id: string, userId: string) {
  return prisma.debt.findFirst({ where: { id, userId } });
}

/**
 * Transactions that could be linked: not transfers, not already in this debt.
 * Query: ?q=text&from=YYYY-MM-DD&to=YYYY-MM-DD
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id } = await params;
  const debt = await ownedDebt(id, userId);
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const sp = new URL(request.url).searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 100);
  const from = sp.get("from"), to = sp.get("to");
  const dateOk = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

  const rows = await prisma.transaction.findMany({
    where: {
      userId, isTransfer: false,
      OR: [{ debtId: null }, { debtId: { not: id } }],
      ...(q ? { description: { contains: q, mode: "insensitive" as const } } : {}),
      ...(dateOk(from) || dateOk(to) ? { occurredAt: {
        ...(dateOk(from) ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(dateOk(to) ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      } } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: 100,
    include: { category: { select: { name: true } }, wallet: { select: { name: true, icon: true } }, debt: { select: { name: true } } },
  });
  return NextResponse.json(rows.map((r) => ({
    id: r.id, date: r.occurredAt.toISOString(), description: r.description, amount: Number(r.amount), direction: r.direction,
    category: r.category.name, wallet: r.wallet, otherDebt: r.debt?.name ?? null, suggestedRole: roleFor(debt.kind, r.direction),
  })));
}

/** Body: { transactionIds: string[], role?: "INCREASE" | "DECREASE" } — without role, each one gets the default for its direction. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id } = await params;
  const debt = await ownedDebt(id, userId);
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as { transactionIds?: unknown; role?: unknown } | null;
  const ids = Array.isArray(body?.transactionIds) ? [...new Set(body!.transactionIds.filter((x): x is string => typeof x === "string"))].slice(0, 500) : [];
  if (ids.length === 0) return NextResponse.json({ error: "transactionIds required" }, { status: 400 });
  if (body?.role !== undefined && !isDebtRole(body.role)) return NextResponse.json({ error: "Invalid role" }, { status: 400 });

  // Only the user's own, non-transfer transactions
  const txs = await prisma.transaction.findMany({ where: { id: { in: ids }, userId, isTransfer: false }, select: { id: true, direction: true } });
  await prisma.$transaction(txs.map((t) => prisma.transaction.update({
    where: { id: t.id },
    data: { debtId: debt.id, debtRole: (body?.role as "INCREASE" | "DECREASE" | undefined) ?? roleFor(debt.kind, t.direction) },
  })));
  return NextResponse.json({ linked: txs.length });
}

/** ?transactionId=… unlinks one transaction (it stays in Transactions). */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const transactionId = new URL(request.url).searchParams.get("transactionId") ?? "";
  const res = await prisma.transaction.updateMany({ where: { id: transactionId, userId: session.user.id, debtId: id }, data: { debtId: null, debtRole: null } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

/** Changes the effect of a linked transaction. Body: { transactionId, role } */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { transactionId?: unknown; role?: unknown } | null;
  if (typeof body?.transactionId !== "string" || !isDebtRole(body.role)) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const res = await prisma.transaction.updateMany({ where: { id: body.transactionId, userId: session.user.id, debtId: id }, data: { debtRole: body.role } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
