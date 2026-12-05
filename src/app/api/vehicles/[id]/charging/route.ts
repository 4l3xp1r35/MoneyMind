import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { cleanId, validateSessions } from "@/lib/vehicles/validate";
import { parseIds } from "@/lib/vehicles/fuelInvoice";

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

  const rows = await prisma.chargingSession.findMany({
    where: { vehicleId: id, userId: session.user.id },
    orderBy: { startAt: "desc" },
    take: 5000,
  });
  return NextResponse.json(rows.map((r) => ({
    id: r.id,
    startAt: r.startAt.toISOString(),
    endAt: r.endAt?.toISOString() ?? null,
    durationMin: r.durationMin,
    energyKwh: Number(r.energyKwh),
    cardNo: r.cardNo,
    source: r.source,
  })));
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
