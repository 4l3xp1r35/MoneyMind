import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { parseDate, parseKm } from "@/lib/vehicles/validate";
import { parseIds } from "@/lib/vehicles/fuelInvoice";

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id }, select: { userId: true } });
  return v && v.userId === userId ? v : null;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows = await prisma.odometerReading.findMany({ where: { vehicleId: id, userId: session.user.id }, orderBy: { date: "desc" }, take: 5000 });
  return NextResponse.json(rows.map((r) => ({ id: r.id, date: r.date.toISOString(), km: r.km })));
}

/** Body: { date, km } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`odometer:${session.user.id}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const date = parseDate(body?.date);
  const km = parseKm(body?.km);
  if (!date) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  if (km === null) return NextResponse.json({ error: "Invalid odometer" }, { status: 400 });

  const r = await prisma.odometerReading.create({ data: { userId: session.user.id, vehicleId: id, date, km } });
  return NextResponse.json({ id: r.id, date: r.date.toISOString(), km: r.km }, { status: 201 });
}

/** ?readingId=… deletes one reading; ?all=1 every reading of the vehicle; body { ids } the selected ones. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = new URL(request.url);
  const readingId = url.searchParams.get("readingId");
  const all = url.searchParams.get("all") === "1";
  const ids = !readingId && !all ? parseIds(await request.json().catch(() => null)) : null;
  if (!readingId && !all && !ids) return NextResponse.json({ error: "readingId, ids or all=1 required" }, { status: 400 });
  const res = await prisma.odometerReading.deleteMany({
    where: { vehicleId: id, userId: session.user.id, ...(readingId ? { id: readingId } : ids ? { id: { in: ids } } : {}) },
  });
  if (readingId && !res.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true, deleted: res.count });
}
