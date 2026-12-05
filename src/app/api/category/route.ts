import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isCategoryScope } from "@/lib/categories";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const categories = await prisma.category.findMany({
    where: { userId: session.user.id },
    orderBy: [{ direction: "asc" }, { name: "asc" }],
  });
  return NextResponse.json(categories);
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { name, direction, groupId } = await request.json();
  if (typeof name !== "string" || !name.trim() || !isCategoryScope(direction)) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  // Optional: create it straight inside one of the user's groups
  if (groupId !== undefined && groupId !== null &&
      (typeof groupId !== "string" || !(await prisma.categoryGroup.findFirst({ where: { id: groupId, userId: session.user.id }, select: { id: true } }))))
    return NextResponse.json({ error: "Group not found" }, { status: 404 });

  try {
    const category = await prisma.category.create({
      data: { userId: session.user.id, name: name.trim().slice(0, 100), direction, ...(groupId ? { groupId } : {}) },
    });
    return NextResponse.json(category, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Category already exists" }, { status: 409 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, name, direction, groupId } = await request.json();
  if (!id || typeof name !== "string" || !name.trim()) return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  // groupId: a group of this user, or null to take the category out of its group
  if (groupId !== undefined && groupId !== null) {
    if (typeof groupId !== "string" || !(await prisma.categoryGroup.findFirst({ where: { id: groupId, userId: session.user.id }, select: { id: true } })))
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (direction !== undefined && !isCategoryScope(direction)) return NextResponse.json({ error: "Invalid type" }, { status: 400 });

  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Narrowing to income-only / expense-only must not leave transactions of the other type behind
  if (direction && direction !== "BOTH" && direction !== existing.direction) {
    const other = direction === "EXPENSE" ? "INCOME" : "EXPENSE";
    const clash = await prisma.transaction.count({ where: { userId: session.user.id, categoryId: id, direction: other } });
    if (clash > 0)
      return NextResponse.json({ error: other === "INCOME"
        ? "Income transactions use this category — keep it as “Both”."
        : "Expense transactions use this category — keep it as “Both”." }, { status: 409 });
  }

  try {
    const updated = await prisma.category.update({ where: { id }, data: { name: name.trim().slice(0, 100), ...(direction ? { direction } : {}), ...(groupId !== undefined ? { groupId } : {}) } });
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "Category name already exists" }, { status: 409 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing || existing.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    await prisma.category.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Cannot delete — category is used by transactions" }, { status: 409 });
  }
}
