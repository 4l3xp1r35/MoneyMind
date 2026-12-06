import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { shoppingToJson, validateShopping } from "@/lib/shopping";

/** Partial update. Body: any of { name, url, price, quantity, notes, listId, bought } */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`shopping:${session.user.id}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { id } = await params;
  const existing = await prisma.shoppingItem.findFirst({ where: { id, userId: session.user.id } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const data = validateShopping(await request.json().catch(() => null), false);
  if (typeof data === "string") return NextResponse.json({ error: data }, { status: 400 });
  // Moving to another list: it must be one of the user's own
  if (data.listId && data.listId !== existing.listId
    && !(await prisma.shoppingList.findFirst({ where: { id: data.listId, userId: session.user.id }, select: { id: true } })))
    return NextResponse.json({ error: "List not found" }, { status: 404 });

  const row = await prisma.shoppingItem.update({
    where: { id: existing.id },
    data: {
      ...data,
      ...(data.bought !== undefined && data.bought !== existing.bought ? { boughtAt: data.bought ? new Date() : null } : {}),
    },
  });
  return NextResponse.json(shoppingToJson(row));
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const res = await prisma.shoppingItem.deleteMany({ where: { id, userId: session.user.id } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
