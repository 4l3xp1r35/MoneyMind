import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { validateList } from "@/lib/shopping";

/** Rename / change icon. Body: { name?, icon? } */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`shopping:${userId}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { id } = await params;
  const list = await prisma.shoppingList.findFirst({ where: { id, userId } });
  if (!list) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = validateList(await request.json().catch(() => null), false);
  if (typeof data === "string") return NextResponse.json({ error: data }, { status: 400 });
  if (data.name && await prisma.shoppingList.findFirst({ where: { userId, id: { not: id }, name: { equals: data.name, mode: "insensitive" } } }))
    return NextResponse.json({ error: "You already have a list with that name" }, { status: 409 });

  const l = await prisma.shoppingList.update({ where: { id: list.id }, data });
  return NextResponse.json({ id: l.id, name: l.name, icon: l.icon });
}

/** Deletes the list and all its items. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const res = await prisma.shoppingList.deleteMany({ where: { id, userId: session.user.id } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
