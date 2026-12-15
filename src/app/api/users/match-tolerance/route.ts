import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_TOLERANCE, parseTolerance } from "@/lib/recurringMatch";
import { getMatchTolerance } from "@/lib/recurringCandidates";

/** The signed-in user's tolerances for reconciling recurring transactions, plus the defaults. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ tolerance: await getMatchTolerance(session.user.id), defaults: DEFAULT_TOLERANCE });
}

/** Body: { days?, amountPct?, amountAbs?, autoThreshold? } — clamped to safe bounds; null resets to defaults. */
export async function PUT(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => undefined);
  if (body === undefined) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const tolerance = parseTolerance(body);
  await prisma.user.update({
    where: { id: session.user.id },
    data: { matchTolerance: body === null ? Prisma.DbNull : { ...tolerance } },
  });
  return NextResponse.json({ tolerance });
}
