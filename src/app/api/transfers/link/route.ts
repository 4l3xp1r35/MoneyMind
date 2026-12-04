import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomUUID } from "crypto";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet, getOrCreateTransferCategories } from "@/lib/wallet";

/**
 * Turns two existing transactions into the two legs of one transfer between the user's accounts,
 * e.g. the bank debit and the Revolut top-up imported from separate statements.
 * Needs one EXPENSE and one INCOME in different accounts, neither already a transfer or recurring.
 * Amounts, dates and descriptions are kept (a currency exchange can have different amounts per leg).
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const { ids } = (await request.json()) as { ids?: unknown };
  if (!Array.isArray(ids) || ids.length !== 2 || ids.some((id) => typeof id !== "string") || ids[0] === ids[1])
    return NextResponse.json({ error: "Select exactly two transactions" }, { status: 400 });

  const legs = await prisma.transaction.findMany({
    where: { id: { in: ids as string[] }, userId },
    select: { id: true, direction: true, walletId: true, isTransfer: true, recurrence: true },
  });
  if (legs.length !== 2) return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
  if (legs.some((l) => l.isTransfer || l.recurrence))
    return NextResponse.json({ error: "Transfers and recurring transactions can't be linked" }, { status: 400 });
  if (legs[0].direction === legs[1].direction)
    return NextResponse.json({ error: "Pick one outgoing and one incoming transaction" }, { status: 400 });

  const defaultWallet = legs.some((l) => !l.walletId) ? await getOrCreateDefaultWallet(userId) : null;
  if ((legs[0].walletId ?? defaultWallet) === (legs[1].walletId ?? defaultWallet))
    return NextResponse.json({ error: "Both transactions are in the same account" }, { status: 400 });

  const { expense, income } = await getOrCreateTransferCategories(userId);
  const transferId = randomUUID();
  await prisma.$transaction(legs.map((l) => prisma.transaction.update({
    where: { id: l.id },
    data: {
      isTransfer: true,
      transferId,
      categoryId: l.direction === "EXPENSE" ? expense.id : income.id,
      typeId: null,
      // legacy rows without an account belong to the default one; make it explicit
      ...(l.walletId ? {} : { walletId: defaultWallet }),
    },
  })));

  return NextResponse.json({ transferId });
}
