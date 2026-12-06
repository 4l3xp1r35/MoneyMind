import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sessionCost, tariffFromRow } from "@/lib/vehicles/tariffs";
import { categoryFits } from "@/lib/categories";
import { getOrCreateDefaultWallet } from "@/lib/wallet";
import { rateLimit } from "@/lib/rateLimit";

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
const DAY = 86400_000;

const isoDate = (v: unknown) => (typeof v === "string" && ISO_RE.test(v) ? new Date(v) : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id } });
  return v && v.userId === userId ? v : null;
}

/** Months of this vehicle already posted as expenses. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const rows = await prisma.chargingExpense.findMany({
    where: { vehicleId: id, userId: session.user.id },
    include: { transaction: { select: { categoryId: true, walletId: true, occurredAt: true } } },
  });
  return NextResponse.json(rows.map((r) => ({
    month: r.month,
    transactionId: r.transactionId,
    amount: Number(r.amount),
    energyKwh: Number(r.energyKwh),
    categoryId: r.transaction.categoryId,
    walletId: r.transaction.walletId,
    occurredAt: r.transaction.occurredAt.toISOString(),
  })));
}

/**
 * Creates (or re-syncs) the expense transaction for one month of charging.
 * Body: { month: "YYYY-MM", from: ISO, to: ISO, categoryId, walletId?, occurredAt?: ISO, description?: string }
 * `from`/`to` are the month's bounds in the user's time zone. The amount is computed here from the
 * stored sessions and the vehicle's tariffs — the browser's numbers are never trusted.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const limited = rateLimit(`charging-expense:${userId}`, 60, 10 * 60_000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { id } = await params;
  const vehicle = await ownedVehicle(id, userId);
  if (!vehicle) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const month = typeof body?.month === "string" ? body.month : "";
  const m = month.match(MONTH_RE);
  const from = isoDate(body?.from), to = isoDate(body?.to);
  if (!m || !from || !to) return NextResponse.json({ error: "Invalid month" }, { status: 400 });

  // The bounds must really be that calendar month (allowing for any time-zone offset)
  const utcStart = Date.UTC(Number(m[1]), Number(m[2]) - 1, 1);
  const span = to.getTime() - from.getTime();
  if (Math.abs(from.getTime() - utcStart) > 15 * 3600_000 || span < 27 * DAY || span > 32 * DAY)
    return NextResponse.json({ error: "Invalid month" }, { status: 400 });

  const categoryId = typeof body?.categoryId === "string" ? body.categoryId : "";
  const category = categoryId ? await prisma.category.findUnique({ where: { id: categoryId } }) : null;
  if (!category || category.userId !== userId || !categoryFits(category, "EXPENSE"))
    return NextResponse.json({ error: "Select an expense category." }, { status: 400 });

  let walletId: string;
  if (typeof body?.walletId === "string" && body.walletId) {
    const w = await prisma.wallet.findUnique({ where: { id: body.walletId }, select: { userId: true } });
    if (!w || w.userId !== userId) return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    walletId = body.walletId;
  } else {
    walletId = await getOrCreateDefaultWallet(userId);
  }

  // Each session: what was paid, or kWh × the tariff of its day (single or off-peak/peak)
  const [monthSessions, tariffRows] = await Promise.all([
    prisma.chargingSession.findMany({ where: { vehicleId: id, userId, startAt: { gte: from, lt: to } }, select: { startAt: true, durationMin: true, energyKwh: true, cost: true } }),
    prisma.vehicleTariff.findMany({ where: { vehicleId: id } }),
  ]);
  const tariffs = tariffRows.map(tariffFromRow);
  const energy = monthSessions.reduce((n, s) => n + Number(s.energyKwh), 0);
  if (!tariffs.length && monthSessions.every((s) => s.cost === null))
    return NextResponse.json({ error: "Set the price per kWh first." }, { status: 400 });
  const amount = round2(monthSessions.reduce((n, s) =>
    n + sessionCost({ startAt: s.startAt, durationMin: s.durationMin, energyKwh: Number(s.energyKwh), cost: s.cost === null ? null : Number(s.cost) }, tariffs), 0));
  if (!(amount > 0)) return NextResponse.json({ error: "No charging cost in this month." }, { status: 400 });

  // Date: the one given (inside the month), else the month's last moment — never in the future
  const wanted = isoDate(body?.occurredAt);
  const lastMoment = Math.min(to.getTime() - 60_000, Date.now());
  const occurredAt = wanted && wanted >= from && wanted < to ? wanted : new Date(lastMoment);

  const rawDesc = typeof body?.description === "string" ? body.description : "";
  const description = rawDesc.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200) || `EV charging · ${vehicle.name} · ${month}`;

  const existing = await prisma.chargingExpense.findUnique({ where: { vehicleId_month: { vehicleId: id, month } } });

  const result = await prisma.$transaction(async (tx) => {
    if (existing) {
      // Re-sync: same transaction, new amount/date/category
      await tx.transaction.update({
        where: { id: existing.transactionId },
        data: { amount, categoryId, direction: "EXPENSE", walletId, occurredAt, description },
      });
      await tx.chargingExpense.update({ where: { id: existing.id }, data: { amount, energyKwh: energy } });
      return { transactionId: existing.transactionId, updated: true };
    }
    const t = await tx.transaction.create({
      data: { userId, amount, direction: "EXPENSE", categoryId, walletId, occurredAt, description },
    });
    await tx.chargingExpense.create({ data: { userId, vehicleId: id, month, transactionId: t.id, amount, energyKwh: energy } });
    return { transactionId: t.id, updated: false };
  });

  return NextResponse.json({ ...result, month, amount, energyKwh: energy }, { status: result.updated ? 200 : 201 });
}

/** ?month=YYYY-MM removes that month's expense transaction (and its link). */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!MONTH_RE.test(month)) return NextResponse.json({ error: "Invalid month" }, { status: 400 });
  const link = await prisma.chargingExpense.findUnique({ where: { vehicleId_month: { vehicleId: id, month } } });
  if (!link || link.userId !== session.user.id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.transaction.delete({ where: { id: link.transactionId } }); // cascades to the link
  return NextResponse.json({ ok: true });
}
