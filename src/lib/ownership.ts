import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const DIRECTIONS = ["INCOME", "EXPENSE"] as const;
const RECURRENCES = ["WEEKLY", "MONTHLY", "YEARLY"] as const;

export function isValidDirection(v: unknown): v is (typeof DIRECTIONS)[number] {
  return typeof v === "string" && (DIRECTIONS as readonly string[]).includes(v);
}

export function isValidRecurrence(v: unknown): v is (typeof RECURRENCES)[number] {
  return typeof v === "string" && (RECURRENCES as readonly string[]).includes(v);
}

/**
 * Ensures the given categoryId / typeId (when provided) belong to the user.
 * Prevents linking records to another user's category or type (IDOR).
 * Returns an error response, or null when everything is valid.
 */
export async function checkCategoryAndType(
  userId: string,
  categoryId?: unknown,
  typeId?: unknown,
): Promise<NextResponse | null> {
  if (categoryId !== undefined && categoryId !== null) {
    if (typeof categoryId !== "string")
      return NextResponse.json({ error: "Invalid categoryId" }, { status: 400 });
    const category = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { id: true } });
    if (!category) return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  if (typeId) {
    if (typeof typeId !== "string")
      return NextResponse.json({ error: "Invalid typeId" }, { status: 400 });
    const type = await prisma.type.findFirst({ where: { id: typeId, userId }, select: { id: true } });
    if (!type) return NextResponse.json({ error: "Type not found" }, { status: 404 });
  }

  return null;
}
