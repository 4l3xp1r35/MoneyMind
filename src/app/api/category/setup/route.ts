import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const UNKNOWN_CATEGORY = "UNKNOWN";

/**
 * Initial category setup for a new user.
 * Body: { categories: { name: string; direction: "INCOME" | "EXPENSE" }[] }
 * An empty list (user skipped) creates the general UNKNOWN category for both directions.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const body = await request.json().catch(() => ({}));
  const raw: unknown[] = Array.isArray(body?.categories) ? body.categories : [];

  // One category per name: picked for income and expense → "BOTH". Optional `group` = group name.
  const byName = new Map<string, { userId: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }>();
  const groupOf = new Map<string, string>(); // category name (lower) → group name
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const { name, direction, group } = c as { name?: unknown; direction?: unknown; group?: unknown };
    if (typeof name === "string" && typeof group === "string" && group.trim()) groupOf.set(name.trim().slice(0, 100).toLowerCase(), group.trim().slice(0, 60));
    if (typeof name !== "string" || (direction !== "INCOME" && direction !== "EXPENSE" && direction !== "BOTH")) continue;
    const trimmed = name.trim().slice(0, 100);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    const prev = byName.get(key);
    if (!prev) byName.set(key, { userId, name: trimmed, direction });
    else if (prev.direction !== direction) prev.direction = "BOTH";
  }
  const categories = [...byName.values()];

  if (categories.length > 200) {
    return NextResponse.json({ error: "Too many categories" }, { status: 400 });
  }

  if (categories.length === 0) {
    // Re-running the setup: skipping keeps the current categories
    const existing = await prisma.category.count({ where: { userId } });
    if (existing > 0) return NextResponse.json({ created: 0 });
    categories.push({ userId, name: UNKNOWN_CATEGORY, direction: "BOTH" });
  }

  const result = await prisma.category.createMany({ data: categories, skipDuplicates: true });

  // A name that already existed for the other type is now wanted for both → widen it to "BOTH"
  const existing = await prisma.category.findMany({
    where: { userId, name: { in: categories.map((c) => c.name) } },
    select: { id: true, name: true, direction: true },
  });
  const widen = existing.filter((e) => {
    const want = categories.find((c) => c.name === e.name)?.direction;
    return want && e.direction !== "BOTH" && want !== e.direction;
  });
  if (widen.length) await prisma.category.updateMany({ where: { id: { in: widen.map((e) => e.id) } }, data: { direction: "BOTH" } });

  // Groups: create the ones asked for (distinct colours) and put their categories in them.
  // Categories that are already in a group keep it.
  const groupNames = [...new Set(groupOf.values())].slice(0, 50);
  if (groupNames.length) {
    const PALETTE = ["#6366f1", "#f43f5e", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#0ea5e9", "#a855f7", "#ec4899", "#64748b"];
    const already = await prisma.categoryGroup.findMany({ where: { userId }, select: { id: true, name: true, color: true } });
    const used = new Set(already.map((g) => g.color));
    const free = PALETTE.filter((c) => !used.has(c));
    const ids = new Map(already.map((g) => [g.name.toLowerCase(), g.id]));
    let k = 0;
    for (const name of groupNames) {
      if (ids.has(name.toLowerCase())) continue;
      const color = free[k] ?? PALETTE[(already.length + k) % PALETTE.length];
      k++;
      const g = await prisma.categoryGroup.create({ data: { userId, name, color } });
      ids.set(name.toLowerCase(), g.id);
    }
    const cats = await prisma.category.findMany({ where: { userId, groupId: null }, select: { id: true, name: true } });
    for (const c of cats) {
      const gName = groupOf.get(c.name.toLowerCase());
      const gid = gName ? ids.get(gName.toLowerCase()) : undefined;
      if (gid) await prisma.category.update({ where: { id: c.id }, data: { groupId: gid } });
    }
  }
  return NextResponse.json({ created: result.count }, { status: 201 });
}
