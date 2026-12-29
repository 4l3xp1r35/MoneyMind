import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseDate, parseEnergy, parseKm, parseName, parsePrice, type Energy } from "@/lib/vehicles/validate";

async function owned(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id } });
  return v && v.userId === userId ? v : null;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await owned(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => null) as { name?: unknown; kwhPrice?: unknown; energy?: unknown; tiresKm?: unknown; tiresDate?: unknown } | null;
  const data: { name?: string; kwhPrice?: number; energy?: Energy; tiresKm?: number | null; tiresDate?: string | null } = {};
  if (body?.energy !== undefined) {
    const energy = parseEnergy(body.energy);
    if (!energy) return NextResponse.json({ error: "Invalid vehicle type" }, { status: 400 });
    data.energy = energy;
  }
  if (body?.name !== undefined) {
    const name = parseName(body.name);
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
    data.name = name;
  }
  if (body?.kwhPrice !== undefined) {
    const price = parsePrice(body.kwhPrice);
    if (price === null) return NextResponse.json({ error: "Invalid price per kWh" }, { status: 400 });
    data.kwhPrice = price;
  }
  // Last tyre change: km and day are saved together; no km clears both
  if (body?.tiresKm !== undefined) {
    const km = body.tiresKm === null ? null : parseKm(body.tiresKm);
    if (km === null && body.tiresKm !== null) return NextResponse.json({ error: "Invalid odometer" }, { status: 400 });
    const day = km === null ? null : body.tiresDate ?? null;
    if (day !== null && (typeof day !== "string" || day.length !== 10 || !parseDate(day))) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    data.tiresKm = km;
    data.tiresDate = day;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  try {
    const v = await prisma.vehicle.update({ where: { id }, data });
    return NextResponse.json({ id: v.id, name: v.name, energy: v.energy, kwhPrice: Number(v.kwhPrice), tiresKm: v.tiresKm, tiresDate: v.tiresDate });
  } catch {
    return NextResponse.json({ error: "A vehicle with that name already exists" }, { status: 409 });
  }
}

/** Deletes the vehicle and all its charging sessions. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await owned(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.vehicle.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
