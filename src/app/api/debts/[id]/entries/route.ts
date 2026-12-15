import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { getOrCreateDefaultWallet } from "@/lib/wallet";
import { directionFor } from "@/lib/debts";
import { categoryFits } from "@/lib/categories";

/**
 * Records a payment / new borrowing on a debt: creates the transaction and links it.
 * Body: { role: "INCREASE" | "DECREASE", amount, date?, description?, categoryId, walletId? }
 * The transaction's direction follows from the debt type and the role (see lib/debts).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`debts:${userId}`, 60, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { id } = await params;
  const debt = await prisma.debt.findFirst({ where: { id, userId } });
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  // A new movement always counts: proofs are only for linking transactions that already exist
  if (body?.role !== "INCREASE" && body?.role !== "DECREASE") return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  const role = body!.role as "INCREASE" | "DECREASE";
  const amount = Number(String(body?.amount ?? "").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return NextResponse.json({ error: "Enter a valid amount." }, { status: 400 });
  const date = typeof body?.date === "string" && !isNaN(Date.parse(body.date)) ? new Date(body.date) : new Date();
  const direction = directionFor(debt.kind, role);

  // Category: the user's, and of the right direction
  const category = typeof body?.categoryId === "string" ? await prisma.category.findFirst({ where: { id: body.categoryId, userId } }) : null;
  if (!category || !categoryFits(category, direction))
    return NextResponse.json({ error: direction === "EXPENSE" ? "Select an expense category." : "Select an income category." }, { status: 400 });

  let walletId: string;
  if (typeof body?.walletId === "string" && body.walletId) {
    const w = await prisma.wallet.findFirst({ where: { id: body.walletId, userId }, select: { id: true } });
    if (!w) return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    walletId = w.id;
  } else walletId = await getOrCreateDefaultWallet(userId);

  const description = typeof body?.description === "string" && body.description.trim()
    ? body.description.trim().slice(0, 200)
    : `${role === "DECREASE" ? "↓" : "↑"} ${debt.name}`;

  const t = await prisma.transaction.create({
    data: { userId, amount: Math.round(amount * 100) / 100, direction, categoryId: category.id, walletId, occurredAt: date, description, debtId: debt.id, debtRole: role },
  });
  return NextResponse.json({ id: t.id }, { status: 201 });
}
