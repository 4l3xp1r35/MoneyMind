import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { validateBulkItems, validateList, type ShoppingList } from "@/lib/shopping";

const MAX_LISTS = 100;
const MAX_ITEMS = 1000;

/** The user's lists with item counts and the estimate of what is still to buy (newest activity first). */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const [lists, items] = await Promise.all([
    prisma.shoppingList.findMany({ where: { userId }, orderBy: [{ updatedAt: "desc" }] }),
    prisma.shoppingItem.findMany({ where: { userId }, select: { listId: true, bought: true, price: true, quantity: true } }),
  ]);
  const out: ShoppingList[] = lists.map((l) => {
    const mine = items.filter((i) => i.listId === l.id);
    const pending = mine.filter((i) => !i.bought);
    return {
      id: l.id, name: l.name, icon: l.icon, createdAt: l.createdAt.toISOString(),
      pending: pending.length, total: mine.length,
      estimate: Math.round(pending.reduce((s, i) => s + (i.price === null ? 0 : Number(i.price)) * i.quantity, 0) * 100) / 100,
    };
  });
  return NextResponse.json(out);
}

/**
 * Body: { name, icon?, items?: [{ name, quantity? }] }
 * With items (voice lists) and a list of that name already there, the items are added to it (200, merged: true).
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`shopping:${userId}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const body = await request.json().catch(() => null);
  const data = validateList(body, true);
  if (typeof data === "string") return NextResponse.json({ error: data }, { status: 400 });
  const items = validateBulkItems((body as { items?: unknown }).items);
  if (typeof items === "string") return NextResponse.json({ error: items }, { status: 400 });
  if (items.length && (await prisma.shoppingItem.count({ where: { userId } })) + items.length > MAX_ITEMS)
    return NextResponse.json({ error: "Your list is full — delete some items first" }, { status: 400 });

  const existing = await prisma.shoppingList.findFirst({ where: { userId, name: { equals: data.name!, mode: "insensitive" } } });
  if (existing && !items.length)
    return NextResponse.json({ error: "You already have a list with that name" }, { status: 409 });
  if (!existing && (await prisma.shoppingList.count({ where: { userId } })) >= MAX_LISTS)
    return NextResponse.json({ error: "You have too many lists — delete some first" }, { status: 400 });

  const l = await prisma.$transaction(async (tx) => {
    const list = existing
      ? await tx.shoppingList.update({ where: { id: existing.id }, data: { updatedAt: new Date() } })
      : await tx.shoppingList.create({ data: { userId, name: data.name!, ...(data.icon ? { icon: data.icon } : {}) } });
    if (items.length) await tx.shoppingItem.createMany({ data: items.map((i) => ({ userId, listId: list.id, name: i.name, quantity: i.quantity })) });
    return list;
  });
  const [total, pending] = await Promise.all([
    prisma.shoppingItem.count({ where: { userId, listId: l.id } }),
    prisma.shoppingItem.count({ where: { userId, listId: l.id, bought: false } }),
  ]);
  const out: ShoppingList & { merged?: boolean } = {
    id: l.id, name: l.name, icon: l.icon, createdAt: l.createdAt.toISOString(), pending, total, estimate: 0,
    ...(existing ? { merged: true } : {}),
  };
  return NextResponse.json(out, { status: existing ? 200 : 201 });
}
