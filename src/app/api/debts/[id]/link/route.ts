import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isDebtRole, isLinkPurpose, parseDebtAmount, roleFor, roleForPurpose, type DebtRole, type LinkPurpose } from "@/lib/debts";

async function ownedDebt(id: string, userId: string) {
  return prisma.debt.findFirst({ where: { id, userId } });
}

/**
 * Transactions that could be linked: not transfers, not already in this debt.
 * Query: ?q=text&from=YYYY-MM-DD&to=YYYY-MM-DD
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id } = await params;
  const debt = await ownedDebt(id, userId);
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const sp = new URL(request.url).searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 100);
  const from = sp.get("from"), to = sp.get("to");
  const dateOk = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

  const rows = await prisma.transaction.findMany({
    where: {
      userId, isTransfer: false,
      OR: [{ debtId: null }, { debtId: { not: id } }],
      ...(q ? { description: { contains: q, mode: "insensitive" as const } } : {}),
      ...(dateOk(from) || dateOk(to) ? { occurredAt: {
        ...(dateOk(from) ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(dateOk(to) ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      } } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: 100,
    include: { category: { select: { name: true } }, wallet: { select: { name: true, icon: true } }, debt: { select: { name: true } } },
  });
  return NextResponse.json(rows.map((r) => ({
    id: r.id, date: r.occurredAt.toISOString(), description: r.description, amount: Number(r.amount), direction: r.direction,
    category: r.category.name, wallet: r.wallet, otherDebt: r.debt?.name ?? null, suggestedRole: roleFor(debt.kind, r.direction),
  })));
}

/**
 * Body: { transactionIds: string[], purposes: { [transactionId]: LinkPurpose }, amounts?: { [transactionId]: number | string } }
 * Every transaction needs an explicit purpose, so linking never changes the balance on its own:
 * EVIDENCE links it as proof only, REPLACE makes it replace the debt's starting amount, INCREASE/DECREASE count it.
 * `amounts` allocates only part of a transaction to the debt (missing/empty = the full amount); the transaction's
 * own amount is never changed.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const { id } = await params;
  const debt = await ownedDebt(id, userId);
  if (!debt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as { transactionIds?: unknown; purposes?: unknown; amounts?: unknown } | null;
  const ids = Array.isArray(body?.transactionIds) ? [...new Set(body!.transactionIds.filter((x): x is string => typeof x === "string"))].slice(0, 500) : [];
  if (ids.length === 0) return NextResponse.json({ error: "transactionIds required" }, { status: 400 });
  const asMap = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const purposes = asMap(body?.purposes), amounts = asMap(body?.amounts);

  // Only the user's own, non-transfer transactions
  const txs = await prisma.transaction.findMany({ where: { id: { in: ids }, userId, isTransfer: false }, select: { id: true, amount: true } });

  // Validate every link before writing any, so a bad one links nothing
  const links: { id: string; purpose: LinkPurpose; debtAmount: number | null }[] = [];
  for (const t of txs) {
    const purpose = Object.hasOwn(purposes, t.id) ? purposes[t.id] : undefined;
    if (!isLinkPurpose(purpose))
      return NextResponse.json({ error: "Choose what each transaction does to the debt.", transactionId: t.id }, { status: 400 });
    if (purpose === "REPLACE" && Number(debt.initialAmount) <= 0)
      return NextResponse.json({ error: "This debt has no starting amount to replace.", transactionId: t.id }, { status: 400 });
    // A proof counts for nothing, so it never carries an allocation
    const parsed = purpose === "EVIDENCE" ? { ok: true as const, value: null }
      : parseDebtAmount(Object.hasOwn(amounts, t.id) ? amounts[t.id] : undefined, Number(t.amount));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error, transactionId: t.id }, { status: 400 });
    links.push({ id: t.id, purpose, debtAmount: parsed.value });
  }

  await prisma.$transaction([
    ...links.map((l) => prisma.transaction.update({
      where: { id: l.id },
      data: { debtId: debt.id, debtRole: roleForPurpose(l.purpose), debtAmount: l.debtAmount },
    })),
    // The linked transaction now stands for what was typed by hand as the starting amount
    ...(links.some((l) => l.purpose === "REPLACE") ? [prisma.debt.update({ where: { id: debt.id }, data: { initialAmount: 0 } })] : []),
  ]);
  return NextResponse.json({ linked: links.length });
}

/** ?transactionId=… unlinks one transaction (it stays in Transactions). */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const transactionId = new URL(request.url).searchParams.get("transactionId") ?? "";
  const res = await prisma.transaction.updateMany({ where: { id: transactionId, userId: session.user.id, debtId: id }, data: { debtId: null, debtRole: null, debtAmount: null } });
  return res.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

/**
 * Changes a linked transaction's effect (INCREASE, DECREASE or EVIDENCE = proof only) and/or the part of it
 * allocated to the debt. Body: { transactionId, role?, amount? } — amount null/"" = the full transaction amount.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { transactionId?: unknown; role?: unknown; amount?: unknown } | null;
  if (typeof body?.transactionId !== "string") return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const hasRole = body.role !== undefined, hasAmount = Object.hasOwn(body, "amount");
  if ((!hasRole && !hasAmount) || (hasRole && !isDebtRole(body.role))) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const tx = await prisma.transaction.findFirst({ where: { id: body.transactionId, userId: session.user.id, debtId: id }, select: { id: true, amount: true } });
  if (!tx) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const data: { debtRole?: DebtRole; debtAmount?: number | null } = {};
  if (hasRole) data.debtRole = body.role as DebtRole;
  if (hasAmount) {
    const parsed = parseDebtAmount(body.amount, Number(tx.amount));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    data.debtAmount = parsed.value;
  }
  await prisma.transaction.update({ where: { id: tx.id }, data });
  return NextResponse.json({ ok: true });
}
