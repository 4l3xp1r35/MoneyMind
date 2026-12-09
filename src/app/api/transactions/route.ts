import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet } from "@/lib/wallet";
import { buildTransactionWhere } from "@/lib/transactionFilters";
import { checkCategoryAndType, isValidDirection, isValidRecurrence } from "@/lib/ownership";
import { isClientId, lookupClientId, markInflight, waitForInflight } from "@/lib/idempotency";

function calcNextOccurrence(from: Date, recurrence: string): Date {
  const d = new Date(from);
  if (recurrence === "WEEKLY") d.setDate(d.getDate() + 7);
  else if (recurrence === "MONTHLY") d.setMonth(d.getMonth() + 1);
  else if (recurrence === "YEARLY") d.setFullYear(d.getFullYear() + 1);
  return d;
}

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20")));

  const built = await buildTransactionWhere(searchParams, session.user.id);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
  const { where } = built;

  const statsWhere = { ...where, isTransfer: false };

  const [transactions, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        category: { select: { id: true, name: true } },
        type: { select: { id: true, name: true } },
        asset: { select: { id: true, name: true, symbol: true } },
        wallet: { select: { id: true, name: true, icon: true, color: true } },
        debt: { select: { id: true, name: true } },
        _count: { select: { attachments: true } },
      },
    }),
    prisma.transaction.count({ where }),
  ]);

  // Resolve the other leg's wallet for transfers
  const transferIds = transactions.flatMap((t) => (t.transferId ? [t.transferId] : []));
  const peerLegs = transferIds.length
    ? await prisma.transaction.findMany({
        where: { userId: session.user.id, transferId: { in: transferIds } },
        select: { id: true, transferId: true, wallet: { select: { id: true, name: true, icon: true } } },
      })
    : [];

  // Summary totals for the current filter (exclude transfers)
  const [incomeAgg, expenseAgg] = await Promise.all([
    prisma.transaction.aggregate({
      where: { ...statsWhere, direction: "INCOME" },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { ...statsWhere, direction: "EXPENSE" },
      _sum: { amount: true },
    }),
  ]);

  // Optional per-day totals for the whole filter (the mobile day ribs); keyed like the client groups rows
  let daily: Record<string, { income: number; expenses: number }> | undefined;
  if (searchParams.get("daily") === "1") {
    const rows = await prisma.transaction.findMany({
      where: statsWhere,
      select: { occurredAt: true, amount: true, direction: true },
      take: 5000,
    });
    daily = {};
    for (const r of rows) {
      const key = r.occurredAt.toISOString().slice(0, 10);
      const d = (daily[key] ??= { income: 0, expenses: 0 });
      if (r.direction === "INCOME") d.income += Number(r.amount);
      else d.expenses += Number(r.amount);
    }
  }

  return NextResponse.json({
    daily,
    transactions: transactions.map((t) => ({
      ...t,
      transferPeer:
        t.transferId
          ? peerLegs.find((p) => p.transferId === t.transferId && p.id !== t.id)?.wallet ?? null
          : null,
      amount: Number(t.amount),
      units: t.units ? Number(t.units) : null,
      unitPrice: t.unitPrice ? Number(t.unitPrice) : null,
      fees: t.fees ? Number(t.fees) : null,
    })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
    summary: {
      income: Number(incomeAgg._sum.amount ?? 0),
      expenses: Number(expenseAgg._sum.amount ?? 0),
    },
  });
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { amount, direction, categoryId, typeId, description, occurredAt, recurrence, walletId, clientId } = body;

  // A resend of an entry already created (phone timeout / offline queue) returns that entry, not a duplicate
  let settleInflight: ((txId: string | null) => void) | null = null;
  if (isClientId(clientId)) {
    // Check and reserve with no await in between, or two concurrent resends could both create
    let existingId = lookupClientId(session.user.id, clientId);
    if (!existingId) {
      const running = waitForInflight(session.user.id, clientId);
      if (running) existingId = await running;
      else settleInflight = markInflight(session.user.id, clientId);
    }
    if (existingId) {
      const existing = await prisma.transaction.findFirst({
        where: { id: existingId, userId: session.user.id },
        include: {
          category: { select: { id: true, name: true } },
          type: { select: { id: true, name: true } },
          wallet: { select: { id: true, name: true, icon: true, color: true } },
        },
      });
      if (existing) return NextResponse.json({ ...existing, amount: Number(existing.amount) }, { status: 200 });
    }
    // The first try failed (or its entry was deleted since): this request creates it
    if (!settleInflight && !lookupClientId(session.user.id, clientId) && !waitForInflight(session.user.id, clientId)) {
      settleInflight = markInflight(session.user.id, clientId);
    }
  }
  try {

  if (!amount || !direction || !categoryId) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  if (!isValidDirection(direction))
    return NextResponse.json({ error: "Invalid direction" }, { status: 400 });
  if (recurrence && !isValidRecurrence(recurrence))
    return NextResponse.json({ error: "Invalid recurrence" }, { status: 400 });

  // Category / type must belong to this user
  const ownershipError = await checkCategoryAndType(session.user.id, categoryId, typeId, direction);
  if (ownershipError) return ownershipError;

  // Validate walletId belongs to the user
  if (walletId) {
    const wallet = await prisma.wallet.findUnique({ where: { id: walletId }, select: { userId: true } });
    if (!wallet || wallet.userId !== session.user.id)
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
  }

  const resolvedWalletId = walletId || await getOrCreateDefaultWallet(session.user.id);
  const startDate = occurredAt ? new Date(occurredAt) : new Date();
  const nextOccurrence = recurrence ? calcNextOccurrence(startDate, recurrence) : null;

  const transaction = await prisma.transaction.create({
    data: {
      userId: session.user.id,
      amount,
      direction,
      categoryId,
      typeId: typeId || null,
      description: description || null,
      occurredAt: startDate,
      recurrence: recurrence || null,
      nextOccurrence,
      walletId: resolvedWalletId,
    },
    include: {
      category: { select: { id: true, name: true } },
      type: { select: { id: true, name: true } },
      wallet: { select: { id: true, name: true, icon: true, color: true } },
    },
  });

  settleInflight?.(transaction.id);
  settleInflight = null;

  return NextResponse.json(
    {
      ...transaction,
      amount: Number(transaction.amount),
    },
    { status: 201 }
  );
  } finally {
    // Validation error or failed create: release the id so a retry can create it
    settleInflight?.(null);
  }
}
