import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { parsePrice } from "@/lib/vehicles/validate";
import { DEFAULT_OFF_PEAK, localDay, tariffFromRow, tariffOn } from "@/lib/vehicles/tariffs";

const MAX_TARIFFS = 60;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id }, select: { id: true, userId: true } });
  return v && v.userId === userId ? v : null;
}

async function list(vehicleId: string) {
  const rows = await prisma.vehicleTariff.findMany({ where: { vehicleId }, orderBy: { validFrom: "desc" } });
  return rows.map(tariffFromRow);
}

/** Keeps Vehicle.kwhPrice = today's price (used for quick estimates before a session is saved). */
async function syncCurrentPrice(vehicleId: string) {
  const tariffs = await list(vehicleId);
  const now = tariffOn(localDay(new Date()), tariffs) ?? tariffs[tariffs.length - 1] ?? null;
  await prisma.vehicle.update({ where: { id: vehicleId }, data: { kwhPrice: now?.price ?? 0 } });
  return tariffs;
}

/** The vehicle's tariffs, newest first. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await list(id));
}

/**
 * Adds a tariff (or replaces the one starting on the same day).
 * Body: { validFrom: "YYYY-MM-DD", price, dual?: boolean, offPeakPrice?, offPeakStart?: minutes, offPeakEnd?: minutes }
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`tariffs:${session.user.id}`, 60, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  const validFrom = typeof b?.validFrom === "string" ? b.validFrom : "";
  const dm = validFrom.match(DAY_RE);
  if (!dm || Number(dm[1]) < 2000 || Number(dm[2]) < 1 || Number(dm[2]) > 12 || Number(dm[3]) < 1 || Number(dm[3]) > 31)
    return NextResponse.json({ error: "Invalid start date" }, { status: 400 });
  const price = parsePrice(b?.price);
  if (price === null || !(price > 0)) return NextResponse.json({ error: "Invalid price per kWh" }, { status: 400 });

  const dual = b?.dual === true;
  let offPeakPrice: number | null = null, offPeakStart: number | null = null, offPeakEnd: number | null = null;
  if (dual) {
    offPeakPrice = parsePrice(b?.offPeakPrice);
    if (offPeakPrice === null || !(offPeakPrice > 0)) return NextResponse.json({ error: "Invalid off-peak price" }, { status: 400 });
    const minutes = (v: unknown, fallback: number) => (v === undefined || v === null ? fallback : typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1440 ? v : NaN);
    offPeakStart = minutes(b?.offPeakStart, DEFAULT_OFF_PEAK.start);
    offPeakEnd = minutes(b?.offPeakEnd, DEFAULT_OFF_PEAK.end);
    if (Number.isNaN(offPeakStart) || Number.isNaN(offPeakEnd) || offPeakStart === offPeakEnd)
      return NextResponse.json({ error: "Invalid off-peak hours" }, { status: 400 });
  }

  if ((await prisma.vehicleTariff.count({ where: { vehicleId: id } })) >= MAX_TARIFFS)
    return NextResponse.json({ error: "Too many tariffs — delete old ones first" }, { status: 400 });

  const data = { price, dual, offPeakPrice, offPeakStart, offPeakEnd };
  await prisma.vehicleTariff.upsert({
    where: { vehicleId_validFrom: { vehicleId: id, validFrom } },
    create: { vehicleId: id, validFrom, ...data },
    update: data,
  });
  return NextResponse.json(await syncCurrentPrice(id), { status: 201 });
}

/** ?tariffId=… */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const tariffId = new URL(request.url).searchParams.get("tariffId") ?? "";
  const res = await prisma.vehicleTariff.deleteMany({ where: { id: tariffId, vehicleId: id } });
  if (!res.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await syncCurrentPrice(id));
}
