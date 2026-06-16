import { prisma } from "@/lib/prisma";

export async function getOrCreateDefaultWallet(userId: string): Promise<string> {
  const existing = await prisma.wallet.findFirst({
    where: { userId, isDefault: true },
    select: { id: true },
  });
  if (existing) return existing.id;

  try {
    const wallet = await prisma.wallet.create({
      data: { userId, name: "Main Account", isDefault: true, icon: "🏦", color: "#10b981" },
    });
    return wallet.id;
  } catch {
    // Concurrent request already created it — fetch and return
    const fallback = await prisma.wallet.findFirst({
      where: { userId, isDefault: true },
      select: { id: true },
    });
    if (fallback) return fallback.id;
    throw new Error("Failed to create default wallet");
  }
}

export async function getOrCreateTransferCategories(userId: string) {
  const [expense, income] = await Promise.all([
    prisma.category.upsert({
      where: { userId_name_direction: { userId, name: "Transfer", direction: "EXPENSE" } },
      create: { userId, name: "Transfer", direction: "EXPENSE" },
      update: {},
    }),
    prisma.category.upsert({
      where: { userId_name_direction: { userId, name: "Transfer", direction: "INCOME" } },
      create: { userId, name: "Transfer", direction: "INCOME" },
      update: {},
    }),
  ]);
  return { expense, income };
}
