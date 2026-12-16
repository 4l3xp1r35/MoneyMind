import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { parsePlanInput } from "@/lib/budgetPlans";
import { planInclude, planToJson } from "../serialize";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/budget/plans/:id — any of { name, note, color, items }.
 * `items`, when given, replaces the whole list (in that order).
 */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`budget-plans:${userId}`, 240, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { id } = await params;
  const existing = await prisma.budgetPlan.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = parsePlanInput(await request.json().catch(() => null), { partial: true });
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { items, ...fields } = parsed.data;

  const plan = await prisma.$transaction(async (tx) => {
    if (items) {
      await tx.budgetPlanItem.deleteMany({ where: { planId: id } });
      await tx.budgetPlanItem.createMany({ data: items.map((it, position) => ({ ...it, planId: id, position })) });
    }
    // Always touch the plan so updatedAt reflects item edits too
    return tx.budgetPlan.update({ where: { id }, data: { ...fields, updatedAt: new Date() }, include: planInclude });
  });
  return NextResponse.json(planToJson(plan));
}

// DELETE /api/budget/plans/:id
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { count } = await prisma.budgetPlan.deleteMany({ where: { id, userId: session.user.id } });
  if (!count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
