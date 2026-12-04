import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { parseDate } from "@/lib/vehicles/validate";

const MAX_LINK = 500;

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id }, select: { userId: true } });
  return v && v.userId === userId ? v : null;
}

/** Only the user's own, real expenses that aren't a refuel of any vehicle yet. */
const linkable = (userId: string) => ({
  userId,
  direction: "EXPENSE" as const,
  isTransfer: false,
  recurrence: null,          // recurring templates aren't purchases
  fuelEntry: { is: null },
  chargingExpense: { is: null },
});

/**
 * Expense transactions that can become refuels of this vehicle.
 * ?categoryId=…&from=YYYY-MM-DD&to=YYYY-MM-DD
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id } = await params;
  if (!(await ownedVehicle(id, userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const url = new URL(request.url);
  const categoryId = url.searchParams.get("categoryId") ?? "";
  const category = categoryId ? await prisma.category.findUnique({ where: { id: categoryId }, select: { userId: true } }) : null;
  if (!category || category.userId !== userId) return NextResponse.json({ error: "Select an expense category." }, { status: 400 });

  const from = url.searchParams.get("from") ? parseDate(url.searchParams.get("from")) : null;
  const toRaw = url.searchParams.get("to") ? parseDate(url.searchParams.get("to")) : null;
  const to = toRaw ? new Date(toRaw.getTime() + 86400_000) : null; // inclusive end day

  const rows = await prisma.transaction.findMany({
    where: { ...linkable(userId), categoryId, occurredAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } },
    select: { id: true, amount: true, occurredAt: true, description: true, wallet: { select: { name: true, icon: true } } },
    orderBy: { occurredAt: "desc" },
    take: MAX_LINK,
  });
  return NextResponse.json(rows.map((r) => ({
    id: r.id,
    amount: Number(r.amount),
    date: r.occurredAt.toISOString(),
    description: r.description,
    wallet: r.wallet ? `${r.wallet.icon} ${r.wallet.name}` : null,
  })));
}

/** Body: { transactionIds: string[] } — links them as refuels (liters to fill in later). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`fuel-link:${userId}`, 30, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const { id } = await params;
  if (!(await ownedVehicle(id, userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null) as { transactionIds?: unknown } | null;
  const ids = Array.isArray(body?.transactionIds)
    ? [...new Set(body.transactionIds.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(x)))]
    : [];
  if (ids.length === 0 || ids.length > MAX_LINK) return NextResponse.json({ error: "Select between 1 and 500 transactions" }, { status: 400 });

  // Re-check every id server-side: ownership, expense, not a transfer, not linked yet
  const txs = await prisma.transaction.findMany({
    where: { ...linkable(userId), id: { in: ids } },
    select: { id: true, amount: true, occurredAt: true },
  });
  const created = await prisma.fuelEntry.createMany({
    data: txs.map((t) => ({
      userId, vehicleId: id, date: t.occurredAt, totalCost: t.amount, liters: null, source: "transaction", transactionId: t.id,
    })),
    skipDuplicates: true, // unique transactionId: a race can't link one expense twice
  });
  return NextResponse.json({ linked: created.count, skipped: ids.length - created.count }, { status: 201 });
}
