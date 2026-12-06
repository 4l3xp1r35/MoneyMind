import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { validateList, type ShoppingList } from "@/lib/shopping";

const MAX_LISTS = 100;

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

/** Body: { name, icon? } */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`shopping:${userId}`, 120, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const data = validateList(await request.json().catch(() => null), true);
  if (typeof data === "string") return NextResponse.json({ error: data }, { status: 400 });
  if ((await prisma.shoppingList.count({ where: { userId } })) >= MAX_LISTS)
    return NextResponse.json({ error: "You have too many lists — delete some first" }, { status: 400 });
  if (await prisma.shoppingList.findFirst({ where: { userId, name: { equals: data.name!, mode: "insensitive" } } }))
    return NextResponse.json({ error: "You already have a list with that name" }, { status: 409 });

  const l = await prisma.shoppingList.create({ data: { userId, name: data.name!, ...(data.icon ? { icon: data.icon } : {}) } });
  const out: ShoppingList = { id: l.id, name: l.name, icon: l.icon, createdAt: l.createdAt.toISOString(), pending: 0, total: 0, estimate: 0 };
  return NextResponse.json(out, { status: 201 });
}
