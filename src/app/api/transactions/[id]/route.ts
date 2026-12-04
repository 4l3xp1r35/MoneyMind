import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { checkCategoryAndType, isValidDirection } from "@/lib/ownership";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();
  const { amount, direction, categoryId, typeId, description, occurredAt } = body;

  // Ensure the transaction belongs to this user
  const existing = await prisma.transaction.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (direction !== undefined && !isValidDirection(direction))
    return NextResponse.json({ error: "Invalid direction" }, { status: 400 });

  // Category / type must belong to this user
  const ownershipError = await checkCategoryAndType(session.user.id, categoryId, typeId);
  if (ownershipError) return ownershipError;

  const updated = await prisma.transaction.update({
    where: { id },
    data: {
      amount,
      direction,
      categoryId,
      typeId: typeId || null,
      description: description || null,
      occurredAt: occurredAt ? new Date(occurredAt) : existing.occurredAt,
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
