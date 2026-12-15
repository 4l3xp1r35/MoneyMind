import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { debtShare, type DebtEntry } from "@/lib/debts";

/** Debt history: the transactions linked to it, newest first. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const debt = await prisma.debt.findFirst({ where: { id, userId: session.user.id }, select: { id: true } });
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const rows = await prisma.transaction.findMany({
    where: { userId: session.user.id, debtId: id },
    orderBy: { occurredAt: "desc" },
    take: 2000,
    include: { category: { select: { name: true } }, wallet: { select: { name: true, icon: true } } },
  });
  const entries: DebtEntry[] = rows.map((r) => ({
    id: r.id, date: r.occurredAt.toISOString(), description: r.description,
    amount: debtShare(Number(r.amount), r.debtAmount === null ? null : Number(r.debtAmount)),
    transactionAmount: Number(r.amount), partial: r.debtAmount !== null,
    direction: r.direction, role: r.debtRole ?? "DECREASE", category: r.category.name, wallet: r.wallet,
    categoryId: r.categoryId, typeId: r.typeId, walletId: r.walletId,
  }));
  return NextResponse.json({ entries });
}

/** Body: any of { name, initialAmount, notes } (the debt type can't change — it would flip its history). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const debt = await prisma.debt.findFirst({ where: { id, userId: session.user.id }, select: { id: true } });
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const data: { name?: string; initialAmount?: number; notes?: string | null } = {};
  if (body?.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) return NextResponse.json({ error: "Who is the debt with?" }, { status: 400 });
    data.name = name;
  }
  if (body?.initialAmount !== undefined) {
    const n = Number(String(body.initialAmount ?? 0).replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
    data.initialAmount = Math.round(n * 100) / 100;
  }
  if (body?.notes !== undefined) data.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;

  await prisma.debt.update({ where: { id }, data });
  return NextResponse.json({ ok: true });
}

/** Deletes the debt. Its transactions stay in Transactions, only unlinked. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const userId = session.user.id;
  const debt = await prisma.debt.findFirst({ where: { id, userId }, select: { id: true } });
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.$transaction([
    prisma.transaction.updateMany({ where: { userId, debtId: id }, data: { debtId: null, debtRole: null, debtAmount: null } }),
    prisma.debt.delete({ where: { id } }),
  ]);
  return NextResponse.json({ ok: true });
}
