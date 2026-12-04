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

export interface SetupItem {
  id: string;
  title: string;
  description: string;
  done: boolean;
  href: string;
  action: string;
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
    {
      id: "categories",
      title: "Create your categories",
      description: ownCategories > 0
        ? `${ownCategories} categories set up.`
        : "You're only using the general UNKNOWN category. Add categories like Groceries or Salary.",
      done: ownCategories > 0,
      href: "/settings?tab=categories",
      action: "Add categories",
    },
    {
      id: "accounts",
      title: "Add your accounts",
      description: wallets > 0 ? `${wallets} account${wallets !== 1 ? "s" : ""} set up.` : "Add the bank accounts, cards and cash you use.",
      done: wallets > 0,
      href: "/wallets",
      action: "Add accounts",
    },
    {
      id: "transactions",
      title: "Import your transactions",
      description: transactions > 0
        ? `${transactions} transaction${transactions !== 1 ? "s" : ""} so far.`
        : "Import your bank statements (CSV or PDF) to bring in your history.",
      done: transactions > 0,
      href: "/transactions/import",
      action: "Import statements",
    },
    {
      id: "uncategorized",
      title: "Categorize UNKNOWN transactions",
      description: unknownTx > 0
        ? `${unknownTx} transaction${unknownTx !== 1 ? "s are" : " is"} still in UNKNOWN.`
        : "No transactions left in UNKNOWN.",
      done: unknownTx === 0,
      href: "/transactions",
      action: "Review transactions",
    },
    {
      id: "rules",
      title: "Create auto-category rules",
      description: rules > 0
        ? `${rules} rule${rules !== 1 ? "s" : ""} categorize imports automatically.`
        : "Rules categorize imported transactions automatically by description.",
      done: rules > 0,
      href: "/transactions/import",
      action: "Manage rules",
    },
    {
      id: "budget",
      title: "Set a budget",
      description: budgets > 0 ? `${budgets} budget${budgets !== 1 ? "s" : ""} set.` : "Set monthly limits for your spending categories.",
      done: budgets > 0,
      href: "/budget",
      action: "Create budget",
    },
    {
      id: "goals",
      title: "Set a savings goal",
      description: goals > 0 ? `${goals} goal${goals !== 1 ? "s" : ""} set.` : "Track what you're saving for.",
      done: goals > 0,
      href: "/goals",
      action: "Create goal",
    },
  ];
}
