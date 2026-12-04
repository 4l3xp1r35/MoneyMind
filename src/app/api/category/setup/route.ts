import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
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

  const seen = new Set<string>();
  const categories: { userId: string; name: string; direction: "INCOME" | "EXPENSE" }[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const { name, direction } = c as { name?: unknown; direction?: unknown };
    if (typeof name !== "string" || (direction !== "INCOME" && direction !== "EXPENSE")) continue;
    const trimmed = name.trim().slice(0, 100);
    if (!trimmed) continue;
    const key = `${direction}:${trimmed.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    categories.push({ userId, name: trimmed, direction });
  }

  if (categories.length > 200) {
    return NextResponse.json({ error: "Too many categories" }, { status: 400 });
  }

  if (categories.length === 0) {
    // Re-running the setup: skipping keeps the current categories
    const existing = await prisma.category.count({ where: { userId } });
    if (existing > 0) return NextResponse.json({ created: 0 });
    categories.push(
      { userId, name: UNKNOWN_CATEGORY, direction: "EXPENSE" },
      { userId, name: UNKNOWN_CATEGORY, direction: "INCOME" },
    );
  }

  const result = await prisma.category.createMany({ data: categories, skipDuplicates: true });
  return NextResponse.json({ created: result.count }, { status: 201 });
}
