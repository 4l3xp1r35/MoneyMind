import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { PLAN_LIMITS, PLAN_PALETTE, parsePlanInput } from "@/lib/budgetPlans";
import { planInclude, planToJson } from "./serialize";

// GET /api/budget/plans — the user's budget plans (wheels) with their items
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const plans = await prisma.budgetPlan.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "asc" },
    include: planInclude,
  });
  return NextResponse.json({ plans: plans.map(planToJson) });
}

// POST /api/budget/plans — { name, note?, color?, items?: [{ name, amount?, note? }] }
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`budget-plans:${userId}`, 240, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const parsed = parsePlanInput(await request.json().catch(() => null), { partial: false });
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const count = await prisma.budgetPlan.count({ where: { userId } });
  if (count >= PLAN_LIMITS.plans)
    return NextResponse.json({ error: "Too many plans — delete some first" }, { status: 400 });

  const { name, note, color, items = [] } = parsed.data;
  const plan = await prisma.budgetPlan.create({
    data: {
      userId,
      name: name!,
      note: note ?? null,
      color: color ?? PLAN_PALETTE[count % PLAN_PALETTE.length],
      items: { create: items.map((it, position) => ({ ...it, position })) },
    },
    include: planInclude,
  });
  return NextResponse.json(planToJson(plan), { status: 201 });
}
