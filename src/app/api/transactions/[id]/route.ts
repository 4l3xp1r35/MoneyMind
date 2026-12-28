import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkCategoryAndType, isValidDirection } from "@/lib/ownership";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();
  const { amount, direction, categoryId, typeId, description, occurredAt, walletId } = body;

  // Ensure the transaction belongs to this user
  const existing = await prisma.transaction.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (direction !== undefined && !isValidDirection(direction))
    return NextResponse.json({ error: "Invalid direction" }, { status: 400 });

  // Category / type must belong to this user
  const ownershipError = await checkCategoryAndType(session.user.id, categoryId, typeId, direction ?? existing.direction, existing.categoryId);
  if (ownershipError) return ownershipError;

  // Part of it allocated to a debt: the transaction can't become smaller than that part
  if (amount !== undefined && existing.debtAmount !== null && Number(amount) < Number(existing.debtAmount))
    return NextResponse.json({ error: "The amount can't be less than the part allocated to the debt. Change the debt amount first." }, { status: 400 });

  // Optional account change: the wallet must be the user's; transfer legs keep their account
  let walletData: { walletId: string } | Record<string, never> = {};
  if (walletId !== undefined && walletId !== existing.walletId) {
    if (existing.isTransfer)
      return NextResponse.json({ error: "Transfers can't be edited — delete and recreate" }, { status: 400 });
    if (typeof walletId !== "string" || !walletId)
      return NextResponse.json({ error: "Invalid walletId" }, { status: 400 });
    const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId: session.user.id }, select: { id: true } });
    if (!wallet) return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    walletData = { walletId: wallet.id };
  }

  const updated = await prisma.transaction.update({
    where: { id },
    data: {
      amount,
      direction,
      categoryId,
      // A category picked here is the user's choice: rules applied later must not overwrite it
      ...(categoryId !== undefined && categoryId !== existing.categoryId ? { categorySource: "MANUAL" as const, categoryRuleId: null } : {}),
      // Left out of the body = unchanged (e.g. a quick category change from the list)
      ...(typeId !== undefined ? { typeId: typeId || null } : {}),
      ...(description !== undefined ? { description: description || null } : {}),
      occurredAt: occurredAt ? new Date(occurredAt) : existing.occurredAt,
      ...walletData,
    },
    include: {
      category: { select: { id: true, name: true } },
      type: { select: { id: true, name: true } },
      wallet: { select: { id: true, name: true, icon: true, color: true } },
    },
  });

  return NextResponse.json({ ...updated, amount: Number(updated.amount) });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const existing = await prisma.transaction.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // If this is a transfer leg, delete both legs
  if (existing.isTransfer && existing.transferId) {
    await prisma.transaction.deleteMany({ where: { transferId: existing.transferId } });
  } else {
    await prisma.transaction.delete({ where: { id } });
  }
  return NextResponse.json({ success: true });
}
