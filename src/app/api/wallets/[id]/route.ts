import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.wallet.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id)
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { name, icon, color } = (await request.json().catch(() => ({}))) ?? {};
  if (name !== undefined && (typeof name !== "string" || !name.trim() || name.trim().length > 60))
    return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if (icon !== undefined && (typeof icon !== "string" || icon.length > 8))
    return NextResponse.json({ error: "Invalid icon" }, { status: 400 });
  if (color !== undefined && (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)))
    return NextResponse.json({ error: "Invalid color" }, { status: 400 });

  try {
    const updated = await prisma.wallet.update({
      where: { id },
      data: {
        ...(name ? { name: name.trim() } : {}),
        ...(icon ? { icon } : {}),
        ...(color ? { color } : {}),
      },
    });
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "An account with this name already exists" }, { status: 409 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.wallet.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id)
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (existing.isDefault)
    return NextResponse.json({ error: "Cannot delete the default account" }, { status: 400 });

  const { searchParams } = new URL(request.url);
  const reassignToId = searchParams.get("reassignTo");

  // Validate reassignTo wallet belongs to this user
  if (reassignToId) {
    const target = await prisma.wallet.findUnique({ where: { id: reassignToId }, select: { userId: true } });
    if (!target || target.userId !== session.user.id)
      return NextResponse.json({ error: "Target wallet not found" }, { status: 404 });
  }

  // Atomic: reassign transactions then delete wallet
  await prisma.$transaction([
    prisma.transaction.updateMany({
      where: { walletId: id },
      data: { walletId: reassignToId ?? null },
    }),
    prisma.wallet.delete({ where: { id } }),
  ]);

  return NextResponse.json({ success: true });
}
