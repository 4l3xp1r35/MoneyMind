import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { parseDate, parseKm } from "@/lib/vehicles/validate";

const MAX_CHANGES = 200;

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id }, select: { userId: true } });
  return v && v.userId === userId ? v : null;
}

/** Records a tyre change. Body: { km, date?: "YYYY-MM-DD" }. The history comes with GET /api/vehicles. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`tires:${session.user.id}`, 60, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const km = parseKm(body?.km);
  if (km === null) return NextResponse.json({ error: "Invalid odometer" }, { status: 400 });
  const date = body?.date ?? null;
  if (date !== null && (typeof date !== "string" || date.length !== 10 || !parseDate(date)))
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  if (await prisma.tireChange.count({ where: { vehicleId: id } }) >= MAX_CHANGES)
    return NextResponse.json({ error: "Too many records" }, { status: 400 });

  // Same km again = correcting the date of that change
  const c = await prisma.tireChange.upsert({
    where: { vehicleId_km: { vehicleId: id, km } },
    create: { vehicleId: id, km, date },
    update: { date },
  });
  return NextResponse.json({ id: c.id, km: c.km, date: c.date }, { status: 201 });
}

/** ?changeId=… deletes one tyre change. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const changeId = new URL(request.url).searchParams.get("changeId");
  if (!changeId) return NextResponse.json({ error: "changeId required" }, { status: 400 });
  const res = await prisma.tireChange.deleteMany({ where: { id: changeId, vehicleId: id } });
  if (!res.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
