import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet } from "@/lib/wallet";
import { checkCategoryAndType, isValidDirection, isValidRecurrence } from "@/lib/ownership";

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
  const direction = searchParams.get("direction"); // INCOME | EXPENSE | null
  const categoryId = searchParams.get("categoryId");
  const search = searchParams.get("search");
  const month = searchParams.get("month"); // "2025-03" format
  const from = searchParams.get("from");   // "2025-03-01" (inclusive)
  const to = searchParams.get("to");       // "2025-03-31" (inclusive)
  const walletId = searchParams.get("walletId");
  const excludeTransfers = searchParams.get("excludeTransfers") === "true";
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20")));

  // Build date filter from month param
  let dateFilter: { gte?: Date; lte?: Date } | undefined;
  if (month) {
    const monthMatch = month.match(/^(\d{4})-(\d{2})$/);
    if (!monthMatch)
      return NextResponse.json({ error: "Invalid month format. Use YYYY-MM" }, { status: 400 });
    const y = parseInt(monthMatch[1]);
    const m = parseInt(monthMatch[2]);
    if (m < 1 || m > 12)
      return NextResponse.json({ error: "Invalid month value" }, { status: 400 });
    dateFilter = {
      gte: new Date(y, m - 1, 1),
      lte: new Date(y, m, 0, 23, 59, 59, 999),
    };
  } else if (from || to) {
    // Custom range; either end may be open
    const parseDay = (s: string) => {
      const d = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!d) return null;
      const date = new Date(+d[1], +d[2] - 1, +d[3]);
      return date.getDate() === +d[3] ? date : null;
    };
    const fromDate = from ? parseDay(from) : undefined;
    const toDate = to ? parseDay(to) : undefined;
    if (fromDate === null || toDate === null)
      return NextResponse.json({ error: "Invalid date format. Use YYYY-MM-DD" }, { status: 400 });
    if (toDate) toDate.setHours(23, 59, 59, 999);
    if (fromDate && toDate && fromDate > toDate)
      return NextResponse.json({ error: "'from' must be before 'to'" }, { status: 400 });
    dateFilter = { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) };
  }

  let walletWhere = {};
  if (walletId) {
    const w = await prisma.wallet.findUnique({ where: { id: walletId }, select: { userId: true, isDefault: true } });
    walletWhere = w?.isDefault && w.userId === session.user.id
      ? { OR: [{ walletId }, { walletId: null }] }
      : { walletId };
  }

  const where = {
    userId: session.user.id,
    ...(direction ? { direction: direction as "INCOME" | "EXPENSE" } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(search
      ? { description: { contains: search, mode: "insensitive" as const } }
      : {}),
    ...(dateFilter ? { occurredAt: dateFilter } : {}),
    ...walletWhere,
    ...(excludeTransfers ? { isTransfer: false } : {}),
  };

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

  return NextResponse.json({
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
  const { amount, direction, categoryId, typeId, description, occurredAt, recurrence, walletId } = body;

  if (!amount || !direction || !categoryId) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  if (!isValidDirection(direction))
    return NextResponse.json({ error: "Invalid direction" }, { status: 400 });
  if (recurrence && !isValidRecurrence(recurrence))
    return NextResponse.json({ error: "Invalid recurrence" }, { status: 400 });

  // Category / type must belong to this user
  const ownershipError = await checkCategoryAndType(session.user.id, categoryId, typeId);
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

  return NextResponse.json(
    {
      ...transaction,
      amount: Number(transaction.amount),
    },
    { status: 201 }
  );
}
