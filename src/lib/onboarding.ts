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

export type SetupItemId = "categories" | "accounts" | "transactions" | "uncategorized" | "rules" | "budget" | "goals";

/** One setup task. Texts are localized on the client from the id and count. */
export interface SetupItem {
  id: SetupItemId;
  done: boolean;
  count: number;
  href: string;
}

/** Names that are created automatically and don't count as the user's own categories. */
const SYSTEM_CATEGORIES = ["UNKNOWN", "Transfer"];

/** Checklist of setup tasks, used as a reminder in Settings and on the dashboard. */
export async function getSetupChecklist(userId: string): Promise<SetupItem[]> {
  const [ownCategories, wallets, transactions, unknownTx, rules, budgets, goals] = await Promise.all([
    prisma.category.count({ where: { userId, name: { notIn: SYSTEM_CATEGORIES } } }),
    prisma.wallet.count({ where: { userId } }),
    prisma.transaction.count({ where: { userId } }),
    prisma.transaction.count({ where: { userId, category: { name: "UNKNOWN" } } }),
    prisma.categoryRule.count({ where: { userId } }),
    prisma.budget.count({ where: { userId } }),
    prisma.goal.count({ where: { userId } }),
  ]);

  return [
    { id: "categories",    count: ownCategories, done: ownCategories > 0, href: "/settings?tab=categories" },
    { id: "accounts",      count: wallets,       done: wallets > 0,       href: "/wallets" },
    { id: "transactions",  count: transactions,  done: transactions > 0,  href: "/transactions/import" },
    { id: "uncategorized", count: unknownTx,     done: unknownTx === 0,   href: "/transactions" },
    { id: "rules",         count: rules,         done: rules > 0,         href: "/transactions/import" },
    { id: "budget",        count: budgets,       done: budgets > 0,       href: "/budget" },
    { id: "goals",         count: goals,         done: goals > 0,         href: "/goals" },
  ];
}
