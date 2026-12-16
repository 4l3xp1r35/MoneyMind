import type { BudgetPlan, BudgetPlanItem } from "@prisma/client";

export const planInclude = { items: { orderBy: { position: "asc" as const } } };

export function planToJson(p: BudgetPlan & { items: BudgetPlanItem[] }) {
  return {
    id: p.id,
    name: p.name,
    note: p.note,
    color: p.color,
    updatedAt: p.updatedAt.toISOString(),
    items: p.items.map((i) => ({ id: i.id, name: i.name, amount: i.amount === null ? null : Number(i.amount), note: i.note })),
  };
}
