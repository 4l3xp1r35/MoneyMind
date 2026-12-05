import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const MAX_GROUPS = 100;
const HEX = /^#[0-9a-f]{6}$/i;
const cleanName = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 60) : "");

/** Groups with the ids of their categories. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const groups = await prisma.categoryGroup.findMany({
    where: { userId: session.user.id },
    orderBy: { name: "asc" },
    include: { categories: { select: { id: true } } },
  });
  return NextResponse.json(groups.map((g) => ({ id: g.id, name: g.name, color: g.color, categoryIds: g.categories.map((c) => c.id) })));
}

/** Body: { name, color? } */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const body = await request.json().catch(() => ({}));
  const name = cleanName(body?.name);
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  const color = typeof body?.color === "string" && HEX.test(body.color) ? body.color : undefined;
  if ((await prisma.categoryGroup.count({ where: { userId } })) >= MAX_GROUPS)
    return NextResponse.json({ error: "Too many groups" }, { status: 400 });
  try {
    const g = await prisma.categoryGroup.create({ data: { userId, name, ...(color ? { color } : {}) } });
    return NextResponse.json({ id: g.id, name: g.name, color: g.color, categoryIds: [] }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A group with this name already exists" }, { status: 409 });
  }
}

/** Body: { id, name?, color? } */
export async function PATCH(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const group = typeof body?.id === "string" ? await prisma.categoryGroup.findFirst({ where: { id: body.id, userId: session.user.id } }) : null;
  if (!group) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data: { name?: string; color?: string } = {};
  if (body.name !== undefined) {
    const name = cleanName(body.name);
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
    data.name = name;
  }
  if (body.color !== undefined) {
    if (typeof body.color !== "string" || !HEX.test(body.color)) return NextResponse.json({ error: "Invalid colour" }, { status: 400 });
    data.color = body.color;
  }
  try {
    await prisma.categoryGroup.update({ where: { id: group.id }, data });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "A group with this name already exists" }, { status: 409 });
  }
}

/** ?id=… — its categories are kept, they just leave the group. */
export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const res = await prisma.categoryGroup.deleteMany({ where: { id, userId: session.user.id } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
