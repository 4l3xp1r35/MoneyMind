import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { isDebtKind, type DebtRole, type DebtSummary } from "@/lib/debts";

const MAX_DEBTS = 200;

/** Every debt of the user with its running balance. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  // A transaction counts toward its debt by its allocated part (debtAmount) or, when none was set, in full
  const [debts, fullSums, partSums, last] = await Promise.all([
    prisma.debt.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, take: MAX_DEBTS }),
    prisma.transaction.groupBy({
      by: ["debtId", "debtRole"],
      where: { userId, debtId: { not: null }, debtAmount: null },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.transaction.groupBy({
      by: ["debtId", "debtRole"],
      where: { userId, debtId: { not: null }, debtAmount: { not: null } },
      _sum: { debtAmount: true },
      _count: { _all: true },
    }),
    prisma.transaction.groupBy({
      by: ["debtId"],
      where: { userId, debtId: { not: null } },
      _max: { occurredAt: true },
    }),
  ]);

  const out: DebtSummary[] = debts.map((d) => {
    const total = (role: DebtRole) => {
      const full = fullSums.find((s) => s.debtId === d.id && s.debtRole === role);
      const part = partSums.find((s) => s.debtId === d.id && s.debtRole === role);
      return {
        sum: Number(full?._sum.amount ?? 0) + Number(part?._sum.debtAmount ?? 0),
        count: (full?._count._all ?? 0) + (part?._count._all ?? 0),
      };
    };
    // Proofs (EVIDENCE) are listed but never change the balance
    const inc = total("INCREASE"), dec = total("DECREASE"), proofs = total("EVIDENCE");
    const increased = Math.round(inc.sum * 100) / 100;
    const decreased = Math.round(dec.sum * 100) / 100;
    const initialAmount = Number(d.initialAmount);
    return {
      id: d.id, name: d.name, kind: d.kind, initialAmount, notes: d.notes,
      increased, decreased, remaining: Math.round((initialAmount + increased - decreased) * 100) / 100,
      entries: inc.count + dec.count + proofs.count,
      lastActivity: last.find((l) => l.debtId === d.id)?._max.occurredAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    };
  });
  return NextResponse.json(out);
}

/** Body: { name, kind: "I_OWE" | "OWED_TO_ME", initialAmount?, notes? } */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`debts:${userId}`, 60, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) return NextResponse.json({ error: "Who is the debt with?" }, { status: 400 });
  if (!isDebtKind(body?.kind)) return NextResponse.json({ error: "Invalid debt type" }, { status: 400 });
  const initial = body?.initialAmount === undefined || body.initialAmount === null || body.initialAmount === "" ? 0 : Number(String(body.initialAmount).replace(",", "."));
  if (!Number.isFinite(initial) || initial < 0 || initial > 100_000_000) return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
  const notes = typeof body?.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;

  if ((await prisma.debt.count({ where: { userId } })) >= MAX_DEBTS)
    return NextResponse.json({ error: "Too many debts" }, { status: 400 });

  const d = await prisma.debt.create({ data: { userId, name, kind: body!.kind as "I_OWE" | "OWED_TO_ME", initialAmount: Math.round(initial * 100) / 100, notes } });
  return NextResponse.json({ id: d.id }, { status: 201 });
}

/** Body: { ids: string[] } — deletes several debts at once. Their transactions stay, only unlinked. */
export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`debts:${userId}`, 60, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const raw = Array.isArray(body?.ids) ? body.ids : [];
  const ids = [...new Set(raw.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64))].slice(0, MAX_DEBTS);
  if (!ids.length) return NextResponse.json({ error: "Nothing selected" }, { status: 400 });

  // Only the user's own debts — foreign ids are silently ignored.
  const owned = (await prisma.debt.findMany({ where: { userId, id: { in: ids } }, select: { id: true } })).map((d) => d.id);
  if (!owned.length) return NextResponse.json({ deleted: 0 });
  await prisma.$transaction([
    prisma.transaction.updateMany({ where: { userId, debtId: { in: owned } }, data: { debtId: null, debtRole: null, debtAmount: null } }),
    prisma.debt.deleteMany({ where: { userId, id: { in: owned } } }),
  ]);
  return NextResponse.json({ deleted: owned.length });
}
