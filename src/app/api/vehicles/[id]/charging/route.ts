import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { cleanId, validateSessions } from "@/lib/vehicles/validate";
import { parseIds } from "@/lib/vehicles/fuelInvoice";
import { sessionCost, tariffFromRow } from "@/lib/vehicles/tariffs";

const MAX_BODY_BYTES = 1024 * 1024; // 5000 sessions fit comfortably

async function ownedVehicle(id: string, userId: string) {
  const v = await prisma.vehicle.findUnique({ where: { id }, select: { id: true, userId: true } });
  return v && v.userId === userId ? v : null;
}

/** Charging sessions of a vehicle, newest first. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [rows, tariffRows] = await Promise.all([
    prisma.chargingSession.findMany({ where: { vehicleId: id, userId: session.user.id }, orderBy: { startAt: "desc" }, take: 5000 }),
    prisma.vehicleTariff.findMany({ where: { vehicleId: id } }),
  ]);
  const tariffs = tariffRows.map(tariffFromRow);
  return NextResponse.json(rows.map((r) => {
    const base = { startAt: r.startAt, durationMin: r.durationMin, energyKwh: Number(r.energyKwh), cost: r.cost === null ? null : Number(r.cost) };
    return {
      id: r.id,
      startAt: r.startAt.toISOString(),
      endAt: r.endAt?.toISOString() ?? null,
      durationMin: r.durationMin,
      energyKwh: base.energyKwh,
      cardNo: r.cardNo,
      source: r.source,
      /** What was paid, if typed in; else null */
      paid: base.cost,
      /** Cost used everywhere: paid, or kWh × the tariff of that day */
      cost: sessionCost(base, tariffs),
    };
  }));
}

/**
 * Imports sessions parsed in the browser from a charger export.
 * Body: { sessions: ParsedSession[], deviceId?: string, source?: string }
 * Sessions already imported (same vehicle + start time) are skipped.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const limited = rateLimit(`charging-import:${userId}`, 30, 10 * 60_000);
  if (!limited.ok)
    return NextResponse.json({ error: "Too many imports, try again later" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });

  const { id } = await params;
  if (!(await ownedVehicle(id, userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES)
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  let body: { sessions?: unknown; deviceId?: unknown; source?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { /* handled below */ }

  const result = validateSessions(body?.sessions);
  if (!result) return NextResponse.json({ error: "sessions must be an array (max 5000)" }, { status: 400 });

  const deviceId = cleanId(body?.deviceId);
  const source = typeof body?.source === "string" ? body.source.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 40) || "Charger" : "Charger";

  const created = await prisma.chargingSession.createMany({
    data: result.sessions.map((s) => ({ ...s, userId, vehicleId: id, deviceId, source })),
    skipDuplicates: true,
  });

  return NextResponse.json({
    inserted: created.count,
    duplicates: result.sessions.length - created.count,
    rejected: result.rejected,
  }, { status: 201 });
}

/**
 * Edits one session (?sessionId=…). Body: any of { startAt: ISO, durationMin, energyKwh, paid: number | null }.
 * `paid` = what was actually paid (null → back to the tariff).
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sessionId = new URL(request.url).searchParams.get("sessionId") ?? "";
  const existing = await prisma.chargingSession.findFirst({ where: { id: sessionId, vehicleId: id, userId: session.user.id } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const data: { startAt?: Date; endAt?: Date | null; durationMin?: number; energyKwh?: number; cost?: number | null } = {};

  if (b.paid !== undefined) {
    if (b.paid === null) data.cost = null;
    else if (typeof b.paid === "number" && Number.isFinite(b.paid) && b.paid >= 0 && b.paid <= 10_000) data.cost = Math.round(b.paid * 100) / 100;
    else return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
  }
  if (b.energyKwh !== undefined) {
    if (!(typeof b.energyKwh === "number" && b.energyKwh > 0 && b.energyKwh <= 1000)) return NextResponse.json({ error: "Enter the energy charged (kWh)." }, { status: 400 });
    data.energyKwh = Math.round(b.energyKwh * 1000) / 1000;
  }
  if (b.durationMin !== undefined) {
    if (!(typeof b.durationMin === "number" && Number.isInteger(b.durationMin) && b.durationMin >= 0 && b.durationMin <= 10_080)) return NextResponse.json({ error: "Invalid duration" }, { status: 400 });
    data.durationMin = b.durationMin;
  }
  if (b.startAt !== undefined) {
    const d = typeof b.startAt === "string" ? new Date(b.startAt) : null;
    if (!d || !Number.isFinite(d.getTime()) || d.getTime() < Date.UTC(2000, 0, 1) || d.getTime() > Date.now() + 2 * 86400_000)
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    data.startAt = d;
  }
  // Keep the end consistent with start + duration
  if (data.startAt || data.durationMin !== undefined) {
    const start = data.startAt ?? existing.startAt;
    const dur = data.durationMin ?? existing.durationMin;
    data.endAt = dur ? new Date(start.getTime() + dur * 60_000) : null;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  try {
    await prisma.chargingSession.update({ where: { id: existing.id }, data });
  } catch {
    return NextResponse.json({ error: "There's already a charging session at this exact time." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

/**
 * ?sessionId=… deletes one session; ?all=1 deletes every session of the vehicle;
 * body { ids: string[] } deletes the selected sessions.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedVehicle(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId");
  const all = url.searchParams.get("all") === "1";
  const ids = !sessionId && !all ? parseIds(await request.json().catch(() => null)) : null;
  if (!sessionId && !all && !ids)
    return NextResponse.json({ error: "sessionId, ids or all=1 required" }, { status: 400 });
  const where = {
    vehicleId: id, userId: session.user.id,
    ...(sessionId ? { id: sessionId } : ids ? { id: { in: ids } } : {}),
  };

  const res = await prisma.chargingSession.deleteMany({ where });
  return NextResponse.json({ deleted: res.count });
}
