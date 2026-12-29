import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseEnergy, parseName, parsePrice } from "@/lib/vehicles/validate";
import { sessionCost, tariffFromRow, type Tariff } from "@/lib/vehicles/tariffs";

/** The user's vehicles with charging totals. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const [vehicles, totals, fuel, sessionRows, tariffRows] = await Promise.all([
    prisma.vehicle.findMany({
      where: { userId }, orderBy: { createdAt: "asc" },
      include: { tireChanges: { select: { id: true, km: true, date: true }, orderBy: { km: "desc" } } },
    }),
    prisma.chargingSession.groupBy({
      by: ["vehicleId"],
      where: { userId },
      _sum: { energyKwh: true, durationMin: true },
      _count: { _all: true },
    }),
    prisma.fuelEntry.groupBy({
      by: ["vehicleId"],
      where: { userId },
      _sum: { liters: true, totalCost: true },
      _count: { _all: true },
    }),
    prisma.chargingSession.findMany({ where: { userId }, select: { vehicleId: true, startAt: true, durationMin: true, energyKwh: true, cost: true } }),
    prisma.vehicleTariff.findMany({ where: { vehicle: { userId } } }),
  ]);
  // Charging cost per vehicle: each session with its own price (paid, or the tariff of its day)
  const tariffsBy = new Map<string, Tariff[]>();
  for (const r of tariffRows) tariffsBy.set(r.vehicleId, [...(tariffsBy.get(r.vehicleId) ?? []), tariffFromRow(r)]);
  const chargeCostBy = new Map<string, number>();
  for (const s of sessionRows) {
    const c = sessionCost({ startAt: s.startAt, durationMin: s.durationMin, energyKwh: Number(s.energyKwh), cost: s.cost === null ? null : Number(s.cost) }, tariffsBy.get(s.vehicleId) ?? []);
    chargeCostBy.set(s.vehicleId, (chargeCostBy.get(s.vehicleId) ?? 0) + c);
  }
  const byVehicle = new Map(totals.map((t) => [t.vehicleId, t]));
  const fuelBy = new Map(fuel.map((f) => [f.vehicleId, f]));

  return NextResponse.json(vehicles.map((v) => {
    const t = byVehicle.get(v.id);
    const f = fuelBy.get(v.id);
    return {
      id: v.id,
      name: v.name,
      energy: v.energy,
      refuels: f?._count._all ?? 0,
      totalLiters: Number(f?._sum.liters ?? 0),
      totalFuelCost: Number(f?._sum.totalCost ?? 0),
      kwhPrice: Number(v.kwhPrice),
      tires: v.tireChanges,
      sessions: t?._count._all ?? 0,
      totalKwh: Number(t?._sum.energyKwh ?? 0),
      totalMinutes: t?._sum.durationMin ?? 0,
      totalChargingCost: Math.round((chargeCostBy.get(v.id) ?? 0) * 100) / 100,
    };
  }));
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null) as { name?: unknown; kwhPrice?: unknown; energy?: unknown } | null;
  const name = parseName(body?.name);
  const energy = body?.energy === undefined ? "ELECTRIC" : parseEnergy(body.energy);
  if (!energy) return NextResponse.json({ error: "Invalid vehicle type" }, { status: 400 });
  const kwhPrice = body?.kwhPrice === undefined ? 0 : parsePrice(body.kwhPrice);
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  if (kwhPrice === null) return NextResponse.json({ error: "Invalid price per kWh" }, { status: 400 });

  const count = await prisma.vehicle.count({ where: { userId: session.user.id } });
  if (count >= 20) return NextResponse.json({ error: "Too many vehicles" }, { status: 400 });

  try {
    const v = await prisma.vehicle.create({ data: { userId: session.user.id, name, kwhPrice, energy } });
    return NextResponse.json({ id: v.id, name: v.name, energy: v.energy, kwhPrice: Number(v.kwhPrice), tires: [], sessions: 0, totalKwh: 0, totalMinutes: 0, totalChargingCost: 0, refuels: 0, totalLiters: 0, totalFuelCost: 0 }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A vehicle with that name already exists" }, { status: 409 });
  }
}
