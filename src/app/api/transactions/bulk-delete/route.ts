import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildTransactionWhere } from "@/lib/transactionFilters";

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));

  // Delete everything (scope "all") or everything matching the list filters (scope "filtered").
  // Both require confirm: "DELETE" so a stray request can't wipe the account.
  if (body.scope === "all" || body.scope === "filtered") {
    if (body.confirm !== "DELETE")
      return NextResponse.json({ error: 'confirm: "DELETE" is required' }, { status: 400 });

    let where: Prisma.TransactionWhereInput = { userId: session.user.id };
    if (body.scope === "filtered") {
      const built = await buildTransactionWhere(new URLSearchParams(typeof body.query === "string" ? body.query : ""), session.user.id);
      if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
      where = built.where;
    }

    // A matching transfer leg takes its other leg with it, so no account is left half a transfer
    const transferLegs = await prisma.transaction.findMany({
      where: { ...where, isTransfer: true, transferId: { not: null } },
      select: { transferId: true },
    });
    const legIds = [...new Set(transferLegs.map((t) => t.transferId as string))];

    const { count } = await prisma.transaction.deleteMany({
      where: legIds.length > 0
        ? { userId: session.user.id, OR: [where, { transferId: { in: legIds } }] }
        : where,
    });
    return NextResponse.json({ deleted: count });
  }

  const { ids } = body;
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
