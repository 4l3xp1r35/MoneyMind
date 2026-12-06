import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { shoppingToJson as toJson, validateShopping } from "@/lib/shopping";

const MAX_ITEMS = 1000;

/** Items of one list (?listId=): still to buy first (newest first), then bought (most recent first). */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const listId = new URL(request.url).searchParams.get("listId");
  if (!listId) return NextResponse.json({ error: "listId required" }, { status: 400 });
  const rows = await prisma.shoppingItem.findMany({
    where: { userId: session.user.id, listId },
    orderBy: [{ bought: "asc" }, { boughtAt: "desc" }, { createdAt: "desc" }],
    take: MAX_ITEMS,
  });
  return NextResponse.json(rows.map(toJson));
}

/** Body: { listId, name, url?, price?, quantity?, notes? } */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`shopping:${userId}`, 240, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const data = validateShopping(await request.json().catch(() => null), true);
  if (typeof data === "string") return NextResponse.json({ error: data }, { status: 400 });
  const list = await prisma.shoppingList.findFirst({ where: { id: data.listId!, userId }, select: { id: true } });
  if (!list) return NextResponse.json({ error: "List not found" }, { status: 404 });
  if ((await prisma.shoppingItem.count({ where: { userId } })) >= MAX_ITEMS)
    return NextResponse.json({ error: "Your list is full — delete some items first" }, { status: 400 });

  const [row] = await prisma.$transaction([
    prisma.shoppingItem.create({
      data: {
        userId, listId: list.id,
        name: data.name!,
        url: data.url ?? null,
        price: data.price ?? null,
        quantity: data.quantity ?? 1,
        notes: data.notes ?? null,
      },
    }),
    prisma.shoppingList.update({ where: { id: list.id }, data: { updatedAt: new Date() } }),
  ]);
  return NextResponse.json(toJson(row), { status: 201 });
}

/** ?bought=1&listId=… removes every item already bought from that list. */
export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const listId = sp.get("listId");
  if (sp.get("bought") !== "1" || !listId)
    return NextResponse.json({ error: "bought=1 and listId required" }, { status: 400 });
  const res = await prisma.shoppingItem.deleteMany({ where: { userId: session.user.id, listId, bought: true } });
  return NextResponse.json({ deleted: res.count });
}
