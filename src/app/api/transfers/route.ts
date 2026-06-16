import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getOrCreateTransferCategories } from "@/lib/wallet";
import { randomUUID } from "crypto";

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { fromWalletId, toWalletId, amount, description, occurredAt } = await request.json();

  if (!fromWalletId || !toWalletId || !amount || amount <= 0)
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });

  if (fromWalletId === toWalletId)
    return NextResponse.json({ error: "Source and destination must be different" }, { status: 400 });

  // Verify both wallets belong to this user
  const [from, to] = await Promise.all([
    prisma.wallet.findUnique({ where: { id: fromWalletId } }),
    prisma.wallet.findUnique({ where: { id: toWalletId } }),
  ]);
  if (!from || from.userId !== session.user.id || !to || to.userId !== session.user.id)
    return NextResponse.json({ error: "Wallet not found" }, { status: 404 });

  const { expense: expCat, income: incCat } = await getOrCreateTransferCategories(session.user.id);
  const transferId = randomUUID();
  const date = occurredAt ? new Date(occurredAt) : new Date();
  const desc = description || `Transfer: ${from.name} → ${to.name}`;

  const [out, ins] = await prisma.$transaction([
    prisma.transaction.create({
      data: {
        userId: session.user.id,
        walletId: fromWalletId,
        direction: "EXPENSE",
        amount,
        categoryId: expCat.id,
        description: desc,
        occurredAt: date,
        isTransfer: true,
        transferId,
      },
    }),
    prisma.transaction.create({
      data: {
        userId: session.user.id,
        walletId: toWalletId,
        direction: "INCOME",
        amount,
        categoryId: incCat.id,
        description: desc,
        occurredAt: date,
        isTransfer: true,
        transferId,
      },
    }),
  ]);

  return NextResponse.json({ transferId, out, ins }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const transferId = searchParams.get("transferId");
  if (!transferId) return NextResponse.json({ error: "transferId required" }, { status: 400 });

  // Verify ownership
  const legs = await prisma.transaction.findMany({ where: { transferId } });
  if (legs.some((l) => l.userId !== session.user.id))
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.transaction.deleteMany({ where: { transferId } });
  return NextResponse.json({ success: true });
}
