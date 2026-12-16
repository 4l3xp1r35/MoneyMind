import { prisma } from "@/lib/prisma";
import { UNCATEGORIZED_CATEGORY_NAMES } from "@/lib/categories";
import { bucketName } from "@/lib/importCategories";

/** Prisma filter for transactions still waiting for a category (in the "Unknown" bucket). */
export const uncategorizedWhere = {
  category: { name: { in: UNCATEGORIZED_CATEGORY_NAMES, mode: "insensitive" as const } },
};

/**
 * The user's "Unknown" bucket: reuses any existing one (active first; an archived one is brought
 * back), otherwise creates it with `name` when that is a known bucket name. Always "BOTH",
 * since it takes income and expenses alike.
 */
export async function getOrCreateUncategorizedCategory(userId: string, name?: unknown) {
  const existing = await prisma.category.findFirst({
    where: { userId, name: { in: UNCATEGORIZED_CATEGORY_NAMES, mode: "insensitive" } },
    orderBy: [{ archivedAt: { sort: "desc", nulls: "first" } }, { createdAt: "asc" }],
  });
  if (!existing) {
    const wanted = bucketName(name);
    try {
      return await prisma.category.create({ data: { userId, name: wanted, direction: "BOTH" } });
    } catch {
      // A concurrent import created it first
      const again = await prisma.category.findFirst({ where: { userId, name: { in: UNCATEGORIZED_CATEGORY_NAMES, mode: "insensitive" } } });
      if (again) return again;
      throw new Error("Failed to create the uncategorized category");
    }
  }
  if (existing.direction !== "BOTH" || existing.archivedAt)
    return prisma.category.update({ where: { id: existing.id }, data: { direction: "BOTH", archivedAt: null } });
  return existing;
}
