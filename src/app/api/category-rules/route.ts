import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateTransferCategories } from "@/lib/wallet";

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

/**
 * Create or update a rule (same pattern → target is replaced).
 * Category rule: { pattern, categoryId }.
 * Transfer rule: { pattern, transferWalletId, direction } — matching rows become a transfer with that account.
 * Several descriptions for the same target: `patterns: string[]` instead of `pattern` → returns an array.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const { pattern, patterns, categoryId, transferWalletId, direction } = await request.json();
  const many = Array.isArray(patterns);
  const norms = [...new Set((many ? patterns : [pattern])
    .filter((p: unknown): p is string => typeof p === "string")
    .map((p: string) => normalize(p).slice(0, 200))
    .filter(Boolean))] as string[];
  if (norms.length === 0 || norms.length > 200 || (!categoryId && !transferWalletId)) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  let target: { categoryId: string; transferWalletId: string | null };
  if (transferWalletId) {
    const wallet = await prisma.wallet.findFirst({ where: { id: String(transferWalletId), userId }, select: { id: true } });
    if (!wallet) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const { expense, income } = await getOrCreateTransferCategories(userId);
    target = { categoryId: direction === "INCOME" ? income.id : expense.id, transferWalletId: wallet.id };
  } else {
    const category = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!category || category.userId !== userId) {
      return NextResponse.json({ error: "Category not found" }, { status: 404 });
    }
    if (category.archivedAt) return NextResponse.json({ error: "This category is archived." }, { status: 409 });
    target = { categoryId, transferWalletId: null };
  }

  const saved = await prisma.$transaction(norms.map((norm) => prisma.categoryRule.upsert({
    where:  { userId_pattern: { userId, pattern: norm } },
    create: { userId, pattern: norm, ...target },
    update: target,
  })));
  return NextResponse.json(many ? saved : saved[0], { status: 201 });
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

/**
 * Edits a rule. Body: { id, pattern?, categoryId? } or { id, pattern?, transferWalletId, direction? }.
 * Changing the target to a category clears the transfer account and vice-versa.
 */
export async function PATCH(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const { id, pattern, categoryId, transferWalletId, direction } = await request.json().catch(() => ({}));
  if (typeof id !== "string") return NextResponse.json({ error: "ID required" }, { status: 400 });
  const rule = await prisma.categoryRule.findFirst({ where: { id, userId } });
  if (!rule) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const data: { pattern?: string; categoryId?: string; transferWalletId?: string | null } = {};
  if (pattern !== undefined) {
    const norm = typeof pattern === "string" ? normalize(pattern).slice(0, 200) : "";
    if (norm.length < 2) return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    if (norm !== rule.pattern && await prisma.categoryRule.findFirst({ where: { userId, pattern: norm }, select: { id: true } }))
      return NextResponse.json({ error: "There is already a rule for this text" }, { status: 409 });
    data.pattern = norm;
  }
  if (transferWalletId) {
    const wallet = await prisma.wallet.findFirst({ where: { id: String(transferWalletId), userId }, select: { id: true } });
    if (!wallet) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const { expense, income } = await getOrCreateTransferCategories(userId);
    data.categoryId = direction === "INCOME" ? income.id : expense.id;
    data.transferWalletId = wallet.id;
  } else if (categoryId) {
    const category = await prisma.category.findFirst({ where: { id: String(categoryId), userId, archivedAt: null }, select: { id: true } });
    if (!category) return NextResponse.json({ error: "Category not found" }, { status: 404 });
    data.categoryId = category.id;
    data.transferWalletId = null;
  }

  const updated = await prisma.categoryRule.update({ where: { id: rule.id }, data });
  return NextResponse.json(updated);
}
