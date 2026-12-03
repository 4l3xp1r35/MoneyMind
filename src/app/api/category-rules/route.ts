import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

function normalize(p: string): string {
  return p.toLowerCase().replace(/\s+/g, " ").trim();
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rules = await prisma.categoryRule.findMany({
    where: { userId: session.user.id },
    orderBy: { pattern: "asc" },
  });
  return NextResponse.json(rules);
}

/** Create or update a rule (same pattern → category is replaced). */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { pattern, categoryId } = await request.json();
  const norm = typeof pattern === "string" ? normalize(pattern).slice(0, 200) : "";
  if (!norm || !categoryId) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category || category.userId !== session.user.id) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  const rule = await prisma.categoryRule.upsert({
    where:  { userId_pattern: { userId: session.user.id, pattern: norm } },
    create: { userId: session.user.id, pattern: norm, categoryId },
    update: { categoryId },
  });
  return NextResponse.json(rule, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

  const { count } = await prisma.categoryRule.deleteMany({ where: { id, userId: session.user.id } });
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
