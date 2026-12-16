import { Prisma } from "@prisma/client";
import { TRANSFER_CATEGORY_NAMES, UNCATEGORIZED_CATEGORY_NAMES } from "@/lib/categories";
import { prisma } from "@/lib/prisma";

/**
 * Builds the Prisma `where` for the transaction list filters
 * (direction, categoryId, uncategorized, search, month | from/to, walletId, excludeTransfers).
 * Shared by the list endpoint and "delete all matching", so both always see the same rows.
 */
export async function buildTransactionWhere(
  searchParams: URLSearchParams,
  userId: string
): Promise<{ where: Prisma.TransactionWhereInput } | { error: string }> {
  const direction = searchParams.get("direction"); // INCOME | EXPENSE | null
  const categoryId = searchParams.get("categoryId");
  const search = searchParams.get("search");
  const month = searchParams.get("month"); // "2025-03"
  const from = searchParams.get("from");   // "2025-03-01" (inclusive)
  const to = searchParams.get("to");       // "2025-03-31" (inclusive)
  const walletId = searchParams.get("walletId");
  const excludeTransfers = searchParams.get("excludeTransfers") === "true";
  // Still to categorize: in the "Unknown" bucket (e.g. left there by an import)
  const uncategorized = searchParams.get("uncategorized") === "true";

  if (direction && direction !== "INCOME" && direction !== "EXPENSE")
    return { error: "Invalid direction" };

  let dateFilter: { gte?: Date; lte?: Date } | undefined;
  if (month) {
    const monthMatch = month.match(/^(\d{4})-(\d{2})$/);
    if (!monthMatch) return { error: "Invalid month format. Use YYYY-MM" };
    const y = parseInt(monthMatch[1]);
    const m = parseInt(monthMatch[2]);
    if (m < 1 || m > 12) return { error: "Invalid month value" };
    dateFilter = {
      gte: new Date(y, m - 1, 1),
      lte: new Date(y, m, 0, 23, 59, 59, 999),
    };
  } else if (from || to) {
    // Custom range; either end may be open
    const parseDay = (s: string) => {
      const d = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!d) return null;
      const date = new Date(+d[1], +d[2] - 1, +d[3]);
      return date.getDate() === +d[3] ? date : null;
    };
    const fromDate = from ? parseDay(from) : undefined;
    const toDate = to ? parseDay(to) : undefined;
    if (fromDate === null || toDate === null) return { error: "Invalid date format. Use YYYY-MM-DD" };
    if (toDate) toDate.setHours(23, 59, 59, 999);
    if (fromDate && toDate && fromDate > toDate) return { error: "'from' must be before 'to'" };
    dateFilter = { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) };
  }

  // The default account also owns legacy transactions without one
  let walletWhere: Prisma.TransactionWhereInput = {};
  if (walletId) {
    const w = await prisma.wallet.findUnique({ where: { id: walletId }, select: { userId: true, isDefault: true } });
    walletWhere = w?.isDefault && w.userId === userId
      ? { OR: [{ walletId }, { walletId: null }] }
      : { walletId };
  }

  return {
    where: {
      userId,
      ...(direction ? { direction: direction as "INCOME" | "EXPENSE" } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(uncategorized ? { category: { name: { in: UNCATEGORIZED_CATEGORY_NAMES, mode: "insensitive" as const } } } : {}),
      ...(search ? { description: { contains: search, mode: "insensitive" as const } } : {}),
      ...(dateFilter ? { occurredAt: dateFilter } : {}),
      ...walletWhere,
      // Real transfers, and rows put in a transfer category by hand (e.g. "Transferências")
      ...(excludeTransfers ? { isTransfer: false, NOT: { category: { name: { in: TRANSFER_CATEGORY_NAMES, mode: "insensitive" as const } } } } : {}),
    },
  };
}
