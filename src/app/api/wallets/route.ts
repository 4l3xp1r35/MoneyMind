import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet } from "@/lib/wallet";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;

  // Ensure default wallet exists
  const defaultId = await getOrCreateDefaultWallet(userId);

  const wallets = await prisma.wallet.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  // Compute balance for each wallet (income - expenses, including transfers)
  const balances = await Promise.all(
    wallets.map(async (w) => {
      const walletWhere = w.isDefault
        ? { userId, OR: [{ walletId: w.id }, { walletId: null }] }
        : { userId, walletId: w.id };

      const [inc, exp] = await Promise.all([
        prisma.transaction.aggregate({ where: { ...walletWhere, direction: "INCOME" }, _sum: { amount: true } }),
        prisma.transaction.aggregate({ where: { ...walletWhere, direction: "EXPENSE" }, _sum: { amount: true } }),
      ]);

      return {
        ...w,
        balance: Number(inc._sum.amount ?? 0) - Number(exp._sum.amount ?? 0),
      };
    })
  );

  // ?main=1 (Accounts page): also the Main Account's leftover for this month
  const withMain = new URL(request.url).searchParams.get("main") === "1";
  return NextResponse.json({ wallets: balances, ...(withMain ? { main: await mainLeftover(userId) } : {}) });
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { name, icon, color } = await request.json();
  if (!name?.trim()) return NextResponse.json({ error: "Name is required" }, { status: 400 });

  // Ensure default wallet exists first
  await getOrCreateDefaultWallet(session.user.id);

  try {
    const wallet = await prisma.wallet.create({
      data: { userId: session.user.id, name: name.trim(), icon: icon ?? "💳", color: color ?? "#6366f1", isDefault: false },
    });
    return NextResponse.json({ ...wallet, balance: 0 }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A wallet with that name already exists" }, { status: 409 });
  }
}

/**
 * The Main Account's figure: this month's income across every account minus this month's
 * expenses in categories marked Tax / Fixed / Savings (Settings → Categories). Transfers ignored.
 */
async function mainLeftover(userId: string) {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const base = { userId, isTransfer: false, occurredAt: { gte: from, lte: to } };

  const [income, byCategory] = await Promise.all([
    prisma.transaction.aggregate({ where: { ...base, direction: "INCOME" }, _sum: { amount: true } }),
    prisma.transaction.groupBy({
      by: ["categoryId"],
      where: { ...base, direction: "EXPENSE", category: { mainRole: { not: null } } },
      _sum: { amount: true },
    }),
  ]);
  const roles = byCategory.length
    ? await prisma.category.findMany({ where: { userId, id: { in: byCategory.map((r) => r.categoryId) } }, select: { id: true, mainRole: true } })
    : [];
  const roleOf = new Map(roles.map((c) => [c.id, c.mainRole]));
  const sums = { TAX: 0, FIXED: 0, SAVINGS: 0 };
  for (const r of byCategory) {
    const role = roleOf.get(r.categoryId);
    if (role) sums[role] += Number(r._sum.amount ?? 0);
  }
  const inc = Number(income._sum.amount ?? 0);
  return {
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    income: inc,
    tax: sums.TAX,
    fixed: sums.FIXED,
    savings: sums.SAVINGS,
    leftover: inc - sums.TAX - sums.FIXED - sums.SAVINGS,
    /** False until at least one category is marked, so the page can point to Settings */
    configured: (await prisma.category.count({ where: { userId, mainRole: { not: null } } })) > 0,
  };
}
