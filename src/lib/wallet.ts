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

/** The "Transfer" category (usable for both legs). Kept as { expense, income } for existing callers. */
export async function getOrCreateTransferCategories(userId: string) {
  const category = await prisma.category.upsert({
    where: { userId_name: { userId, name: "Transfer" } },
    create: { userId, name: "Transfer", direction: "BOTH" },
    update: { direction: "BOTH" },
  });
  return { expense: category, income: category };
}
