import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { ids } = await request.json();
  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: "ids array is required" }, { status: 400 });
  }

  // Find transferIds of any transfer legs included in the selection
  const transfers = await prisma.transaction.findMany({
    where: { id: { in: ids }, userId: session.user.id, isTransfer: true, transferId: { not: null } },
    select: { transferId: true },
  });
  const transferIds = [...new Set(transfers.map((t) => t.transferId as string))];

  // Delete selected non-transfer rows + all legs of any selected transfers
  const { count } = await prisma.transaction.deleteMany({
    where: {
      userId: session.user.id,
      OR: [
        { id: { in: ids } },
        ...(transferIds.length > 0 ? [{ transferId: { in: transferIds } }] : []),
      ],
    },
  });

  return NextResponse.json({ deleted: count });
}
