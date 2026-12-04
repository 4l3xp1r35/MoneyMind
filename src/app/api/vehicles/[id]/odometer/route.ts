import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { parseDate, parseKm } from "@/lib/vehicles/validate";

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

/** ?readingId=… */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const readingId = new URL(request.url).searchParams.get("readingId") ?? "";
  const res = await prisma.odometerReading.deleteMany({ where: { id: readingId, vehicleId: id, userId: session.user.id } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
