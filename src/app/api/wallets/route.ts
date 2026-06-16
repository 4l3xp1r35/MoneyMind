import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet } from "@/lib/wallet";

export async function GET() {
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

  return NextResponse.json({ wallets: balances });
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
