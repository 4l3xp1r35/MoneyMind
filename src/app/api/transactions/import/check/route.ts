import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

interface CheckRow { date: string; amount: number; description?: string }

export interface DuplicateMatch {
  id: string;
  description: string | null;
  categoryName: string;
  direction: "INCOME" | "EXPENSE";
  /** false for transfers / recurring templates — those can only be skipped */
  replaceable: boolean;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const amountKey = (n: number) => n.toFixed(2);

/**
 * Finds which import rows already exist as transactions (same day + same amount).
 * Each existing transaction matches at most one row, so a file with two identical
 * purchases on the same day only flags as many as the account already has.
 * Returns `matches[i]` = the existing transaction for row i, or null.
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { rows } = (await request.json()) as { rows?: CheckRow[] };
  if (!Array.isArray(rows)) return NextResponse.json({ error: "rows array is required" }, { status: 400 });

  const days = rows.map((r) => r.date?.slice(0, 10)).filter((d): d is string => !!d && !isNaN(Date.parse(d))).sort();
  if (days.length === 0) return NextResponse.json({ matches: rows.map(() => null) });

  const from = new Date(`${days[0]}T00:00:00.000Z`);
  const to   = new Date(`${days[days.length - 1]}T00:00:00.000Z`);
  to.setUTCDate(to.getUTCDate() + 1);

  const existing = await prisma.transaction.findMany({
    where: { userId: session.user.id, occurredAt: { gte: from, lt: to } },
    select: { id: true, amount: true, occurredAt: true, description: true, direction: true, isTransfer: true, recurrence: true, category: { select: { name: true } } },
  });

  // Bucket existing transactions by "day|amount"
  const buckets = new Map<string, typeof existing>();
  for (const t of existing) {
    const key = `${t.occurredAt.toISOString().slice(0, 10)}|${amountKey(Number(t.amount))}`;
    const list = buckets.get(key);
    if (list) list.push(t); else buckets.set(key, [t]);
  }

  const matches: (DuplicateMatch | null)[] = rows.map((r) => {
    if (!r.date || !(r.amount > 0)) return null;
    const list = buckets.get(`${r.date.slice(0, 10)}|${amountKey(r.amount)}`);
    if (!list || list.length === 0) return null;
    // Prefer an exact description match; otherwise take the first candidate
    const desc = norm(r.description);
    let idx = desc ? list.findIndex((t) => norm(t.description) === desc) : -1;
    if (idx === -1) idx = 0;
    const [t] = list.splice(idx, 1);
    return { id: t.id, description: t.description, categoryName: t.category.name, direction: t.direction, replaceable: !t.isTransfer && !t.recurrence };
  });

  return NextResponse.json({ matches });
}
