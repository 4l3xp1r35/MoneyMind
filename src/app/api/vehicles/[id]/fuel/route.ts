import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { categoryFits } from "@/lib/categories";
import { rateLimit } from "@/lib/rateLimit";
import { getOrCreateDefaultWallet } from "@/lib/wallet";
import { validateFuel, validateFuelPatch } from "@/lib/vehicles/validate";
import { parseIds } from "@/lib/vehicles/fuelInvoice";

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id } });
  return v && v.userId === userId ? v : null;
}

type Row = {
  id: string; date: Date; liters: unknown; totalCost: unknown; odometerKm: number | null; station: string | null;
  source: string; transactionId: string | null;
  transaction?: { amount: unknown; occurredAt: Date; description: string | null } | null;
};

/** Refuels linked from Transactions follow the transaction: its amount/date are the truth if edited there. */
const toJson = (e: Row) => ({
  id: e.id,
  date: (e.source === "transaction" && e.transaction ? e.transaction.occurredAt : e.date).toISOString(),
  liters: e.liters === null || e.liters === undefined ? null : Number(e.liters),
  totalCost: Number(e.source === "transaction" && e.transaction ? e.transaction.amount : e.totalCost),
  description: e.transaction?.description ?? null,
  odometerKm: e.odometerKm,
  station: e.station,
  source: e.source,
  transactionId: e.transactionId,
});

/** Refuels of a vehicle, newest first. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows = await prisma.fuelEntry.findMany({
    where: { vehicleId: id, userId: session.user.id },
    include: { transaction: { select: { amount: true, occurredAt: true, description: true } } },
    orderBy: { date: "desc" },
    take: 5000,
  });
  return NextResponse.json(rows.map(toJson));
}

/**
 * Adds a refuel. Body: { date, liters, totalCost, odometerKm?, station?, source?: "manual"|"receipt",
 *   expense?: { categoryId, walletId? } }  — with `expense`, an expense transaction is created too.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`fuel:${userId}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { id } = await params;
  const vehicle = await ownedVehicle(id, userId);
  if (!vehicle) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const fuel = validateFuel(body);
  if (typeof fuel === "string") return NextResponse.json({ error: fuel }, { status: 400 });
  const source = body?.source === "receipt" ? "receipt" : "manual";

  // Optional expense: category must be the user's and an expense; wallet must be the user's
  let expense: { categoryId: string; walletId: string } | null = null;
  const exp = body?.expense as { categoryId?: unknown; walletId?: unknown } | undefined;
  if (exp && typeof exp === "object") {
    const category = typeof exp.categoryId === "string" ? await prisma.category.findUnique({ where: { id: exp.categoryId } }) : null;
    if (!category || category.userId !== userId || !categoryFits(category, "EXPENSE"))
      return NextResponse.json({ error: "Select an expense category." }, { status: 400 });
    let walletId: string;
    if (typeof exp.walletId === "string" && exp.walletId) {
      const w = await prisma.wallet.findUnique({ where: { id: exp.walletId }, select: { userId: true } });
      if (!w || w.userId !== userId) return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
      walletId = exp.walletId;
    } else walletId = await getOrCreateDefaultWallet(userId);
    expense = { categoryId: category.id, walletId };
  }

  const entry = await prisma.$transaction(async (tx) => {
    let transactionId: string | null = null;
    if (expense) {
      const t = await tx.transaction.create({
        data: {
          userId, direction: "EXPENSE", amount: fuel.totalCost, occurredAt: fuel.date,
          categoryId: expense.categoryId, walletId: expense.walletId,
          description: `⛽ ${vehicle.name} · ${fuel.liters.toLocaleString("pt-PT")} L${fuel.station ? ` · ${fuel.station}` : ""}`.slice(0, 200),
        },
      });
      transactionId = t.id;
    }
    return tx.fuelEntry.create({ data: { ...fuel, userId, vehicleId: id, source, transactionId } });
  });

  return NextResponse.json(toJson(entry), { status: 201 });
}

/**
 * ?entryId=… fills in a refuel later. Body: { liters?, odometerKm?, station? }
 * Used for refuels linked from Transactions (no liters yet), by hand or from a receipt photo.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`fuel:${session.user.id}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const entryId = new URL(request.url).searchParams.get("entryId") ?? "";
  const entry = entryId ? await prisma.fuelEntry.findUnique({ where: { id: entryId }, include: { transaction: { select: { amount: true } } } }) : null;
  if (!entry || entry.userId !== session.user.id || entry.vehicleId !== id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const total = Number(entry.source === "transaction" && entry.transaction ? entry.transaction.amount : entry.totalCost);
  const patch = validateFuelPatch(await request.json().catch(() => null) as Record<string, unknown> | null, total);
  if (typeof patch === "string") return NextResponse.json({ error: patch }, { status: 400 });

  const updated = await prisma.fuelEntry.update({
    where: { id: entry.id },
    data: patch,
    include: { transaction: { select: { amount: true, occurredAt: true, description: true } } },
  });
  return NextResponse.json(toJson(updated));
}

/**
 * ?entryId=… deletes a refuel; ?all=1 every refuel of the vehicle; body { ids } the selected ones.
 * An expense created together with a refuel is deleted too; a transaction that existed before
 * (linked from Transactions) is left untouched — it's only unlinked.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const userId = session.user.id;
  const url = new URL(request.url);
  const entryId = url.searchParams.get("entryId");
  const all = url.searchParams.get("all") === "1";
  const ids = !entryId && !all ? parseIds(await request.json().catch(() => null)) : null;
  if (!entryId && !all && !ids) return NextResponse.json({ error: "entryId, ids or all=1 required" }, { status: 400 });

  // Only this user's refuels of this vehicle — ids from other vehicles/users are ignored
  const entries = await prisma.fuelEntry.findMany({
    where: { vehicleId: id, userId, ...(entryId ? { id: entryId } : ids ? { id: { in: ids } } : {}) },
    select: { id: true, source: true, transactionId: true },
  });
  if (entryId && entries.length === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Expenses created together with the refuel go too; pre-existing (linked) transactions stay
  const ownTx = entries.filter((e) => e.transactionId && e.source !== "transaction").map((e) => e.transactionId as string);
  await prisma.$transaction([
    prisma.fuelEntry.deleteMany({ where: { id: { in: entries.map((e) => e.id) }, userId } }),
    prisma.transaction.deleteMany({ where: { id: { in: ownTx }, userId } }),
  ]);
  return NextResponse.json({ ok: true, deleted: entries.length, expensesDeleted: ownTx.length });
}
