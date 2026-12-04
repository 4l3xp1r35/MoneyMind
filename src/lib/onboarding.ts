import { prisma } from "@/lib/prisma";

export type OnboardingStep = "categories" | "accounts" | null;

/** Returns the first onboarding step the user still has to complete, or null if done. */
export async function getOnboardingStep(userId: string): Promise<OnboardingStep> {
  const [categories, wallets] = await Promise.all([
    prisma.category.count({ where: { userId } }),
    prisma.wallet.count({ where: { userId } }),
  ]);
  if (categories === 0) return "categories";
  if (wallets === 0) return "accounts";
  return null;
}
