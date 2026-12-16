import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkCategoryAndType } from "@/lib/ownership";
import { MAX_INTERVAL, budgetPeriod, isBudgetUnit, resolveBudget, type BudgetRow } from "@/lib/budgetPeriod";

// GET /api/budget?month=2025-03
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month") ?? currentMonth();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    return NextResponse.json({ error: "Invalid month format. Use YYYY-MM" }, { status: 400 });

  // Optional: count only one account's spending (the Main Account also holds transactions without one)
  const walletId = searchParams.get("walletId");
  let walletWhere = {};
  if (walletId) {
    const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId: session.user.id }, select: { id: true, isDefault: true } });
    if (!wallet) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    walletWhere = wallet.isDefault ? { OR: [{ walletId: wallet.id }, { walletId: null }] } : { walletId: wallet.id };
  }

  // All expense categories for the user
  const categories = await prisma.category.findMany({
    // Expense-capable categories, without the internal "Transfer" one
    where: { userId: session.user.id, direction: { in: ["EXPENSE", "BOTH"] }, name: { not: "Transfer" } },
    orderBy: { name: "asc" },
    include: { group: { select: { id: true, name: true, color: true } } },
  });

  // Every budget row up to this month: recurring ones carry forward (see budgetPeriod.ts)
  const rows = await prisma.budget.findMany({
    where: { userId: session.user.id, month: { lte: month } },
    select: { id: true, categoryId: true, month: true, amount: true, intervalCount: true, intervalUnit: true, oneOff: true },
  });
  const rowsByCat = new Map<string, (BudgetRow & { categoryId: string })[]>();
  for (const r of rows) {
    const list = rowsByCat.get(r.categoryId) ?? [];
    list.push({ ...r, amount: Number(r.amount) });
    rowsByCat.set(r.categoryId, list);
  }
  const inForce = new Map<string, { row: BudgetRow; period: ReturnType<typeof budgetPeriod> }>();
  for (const [categoryId, list] of rowsByCat) {
    const row = resolveBudget(list, month);
    if (row) inForce.set(categoryId, { row, period: budgetPeriod(row, month) });
  }

  // Spending per category, over each distinct window (the month, or a budget's longer period)
  const windows = new Map<string, { from: string; to: string }>([[`${month}:${month}`, { from: month, to: month }]]);
  for (const { period } of inForce.values()) windows.set(`${period.from}:${period.to}`, period);
  const spendByWindow = new Map<string, Record<string, number>>();
  await Promise.all([...windows].map(async ([key, w]) => {
    const [fy, fm] = w.from.split("-").map(Number);
    const [ty, tm] = w.to.split("-").map(Number);
    const spending = await prisma.transaction.groupBy({
      by: ["categoryId"],
      where: {
        userId: session.user.id,
        direction: "EXPENSE",
        isTransfer: false,
        occurredAt: { gte: new Date(fy, fm - 1, 1), lte: new Date(ty, tm, 0, 23, 59, 59, 999) },
        ...walletWhere,
      },
      _sum: { amount: true },
    });
    spendByWindow.set(key, Object.fromEntries(spending.map((s) => [s.categoryId, Number(s._sum.amount ?? 0)])));
  }));
  const monthSpend = spendByWindow.get(`${month}:${month}`) ?? {};

  // Archived categories only show up for months they have a budget or spending in (history)
  const result = categories.filter((cat) => !cat.archivedAt || inForce.has(cat.id) || monthSpend[cat.id]).map((cat) => {
    const b = inForce.get(cat.id);
    const spent = b ? spendByWindow.get(`${b.period.from}:${b.period.to}`)?.[cat.id] ?? 0 : monthSpend[cat.id] ?? 0;
    const limit = b ? b.period.limit : null;
    const percentage = limit ? (spent / limit) * 100 : null;

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      archived: !!cat.archivedAt,
      groupId: cat.group?.id ?? null,
      groupName: cat.group?.name ?? null,
      groupColor: cat.group?.color ?? null,
      budgetId: b?.row.id ?? null,
      /** The amount as entered (for one period); `limit` is what applies to this view */
      amount: b?.row.amount ?? null,
      startMonth: b?.row.month ?? null,
      intervalCount: b?.row.intervalCount ?? 1,
      intervalUnit: b?.row.intervalUnit ?? "MONTH",
      oneOff: b?.row.oneOff ?? false,
      periodFrom: b?.period.from ?? null,
      periodTo: b?.period.to ?? null,
      limit,
      spent,
      remaining: limit !== null ? limit - spent : null,
      percentage,
      status:
        percentage === null ? "unset"
        : percentage > 100 ? "over"
        : percentage >= 75 ? "warning"
        : "ok",
    };
  });

  return NextResponse.json({ month, items: result });
}

// POST /api/budget  — create or update (upsert)
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const { categoryId, month } = body ?? {};
  const amount = typeof body?.amount === "number" ? body.amount : Number(body?.amount);
  if (!categoryId || !month || body?.amount === undefined) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e13)
    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });

  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    return NextResponse.json({ error: "Invalid month format. Use YYYY-MM" }, { status: 400 });

  const oneOff = body.oneOff === true;
  const intervalUnit = body.intervalUnit ?? "MONTH";
  const intervalCount = body.intervalCount ?? 1;
  if (!isBudgetUnit(intervalUnit))
    return NextResponse.json({ error: "Invalid interval unit" }, { status: 400 });
  if (!Number.isInteger(intervalCount) || intervalCount < 1 || intervalCount > MAX_INTERVAL)
    return NextResponse.json({ error: `Interval must be 1–${MAX_INTERVAL}` }, { status: 400 });

  const ownershipError = await checkCategoryAndType(session.user.id, categoryId);
  if (ownershipError) return ownershipError;

  // Set in this month: applies from here on (an earlier recurring budget keeps its past months)
  const fields = { amount, intervalCount, intervalUnit, oneOff };
  const budget = await prisma.budget.upsert({
    where: { userId_categoryId_month: { userId: session.user.id, categoryId, month } },
    create: { userId: session.user.id, categoryId, month, ...fields },
    update: fields,
  });

  return NextResponse.json({ ...budget, amount: Number(budget.amount) }, { status: 201 });
}

// DELETE /api/budget?id=xxx
export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const month = params.get("month");
  if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });
  if (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    return NextResponse.json({ error: "Invalid month format. Use YYYY-MM" }, { status: 400 });

  const userId = session.user.id;
  const existing = await prisma.budget.findFirst({ where: { id, userId } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Without a month, or for a one-off: remove the row itself
  if (!month || existing.oneOff || (existing.month === month && !(await hasEarlierRecurring(userId, existing.categoryId, month)))) {
    await prisma.budget.delete({ where: { id } });
    return NextResponse.json({ success: true });
  }
  // A recurring budget removed "from this month on": a stop marker (amount 0) keeps earlier months intact
  await prisma.budget.upsert({
    where: { userId_categoryId_month: { userId, categoryId: existing.categoryId, month } },
    create: { userId, categoryId: existing.categoryId, month, amount: 0, oneOff: false },
    update: { amount: 0, oneOff: false, intervalCount: 1, intervalUnit: "MONTH" },
  });
  return NextResponse.json({ success: true });
}

async function hasEarlierRecurring(userId: string, categoryId: string, month: string) {
  return (await prisma.budget.count({ where: { userId, categoryId, month: { lt: month }, oneOff: false } })) > 0;
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
