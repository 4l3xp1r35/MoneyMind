import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { getOrCreateDefaultWallet } from "@/lib/wallet";

/**
 * One transfer between the user's accounts = two transactions sharing `transferId`:
 * the EXPENSE leg (money leaves "from") and the INCOME leg (money arrives in "to").
 */

const walletSelect = { id: true, name: true, icon: true } as const;

async function loadLegs(userId: string, transferId: string) {
  const legs = await prisma.transaction.findMany({
    where: { transferId, userId, isTransfer: true },
    include: { wallet: { select: walletSelect } },
  });
  const out = legs.find((l) => l.direction === "EXPENSE");
  const inn = legs.find((l) => l.direction === "INCOME");
  return out && inn ? { out, inn } : null;
}

type Legs = NonNullable<Awaited<ReturnType<typeof loadLegs>>>;

async function view(userId: string, { out, inn }: Legs) {
  // Legacy rows without an account belong to the default one
  const fallback = !out.wallet || !inn.wallet
    ? await prisma.wallet.findFirst({ where: { userId, isDefault: true }, select: walletSelect })
    : null;
  return {
    transferId: out.transferId,
    from: out.wallet ?? fallback,
    to: inn.wallet ?? fallback,
    out: { id: out.id, amount: Number(out.amount), occurredAt: out.occurredAt.toISOString(), description: out.description },
    in: { id: inn.id, amount: Number(inn.amount), occurredAt: inn.occurredAt.toISOString(), description: inn.description },
  };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ transferId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { transferId } = await params;
  const legs = await loadLegs(session.user.id, transferId);
  if (!legs) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await view(session.user.id, legs));
}

const money = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 100_000_000 ? Math.round(n * 100) / 100 : null;
};

/**
 * Body: any of { fromWalletId, toWalletId, amountOut, amountIn, occurredAt, description }.
 * The two amounts can differ (e.g. a currency exchange); date and description apply to both legs.
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ transferId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  if (!rateLimit(`transfers:${userId}`, 60, 10 * 60_000).ok)
    return NextResponse.json({ error: "Too many requests, try again later" }, { status: 429 });

  const { transferId } = await params;
  const legs = await loadLegs(userId, transferId);
  if (!legs) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const outData: Record<string, unknown> = {};
  const inData: Record<string, unknown> = {};

  if (body.amountOut !== undefined) {
    const n = money(body.amountOut);
    if (n === null) return NextResponse.json({ error: "Enter a valid amount." }, { status: 400 });
    outData.amount = n;
  }
  if (body.amountIn !== undefined) {
    const n = money(body.amountIn);
    if (n === null) return NextResponse.json({ error: "Enter a valid amount." }, { status: 400 });
    inData.amount = n;
  }
  if (body.occurredAt !== undefined) {
    if (typeof body.occurredAt !== "string" || isNaN(Date.parse(body.occurredAt)))
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    outData.occurredAt = inData.occurredAt = new Date(body.occurredAt);
  }
  if (body.description !== undefined) {
    const d = typeof body.description === "string" && body.description.trim() ? body.description.trim().slice(0, 200) : null;
    outData.description = inData.description = d;
  }

  // Accounts: both must be the user's and different
  const defaultWallet = !legs.out.walletId || !legs.inn.walletId ? await getOrCreateDefaultWallet(userId) : null;
  let fromId = legs.out.walletId ?? defaultWallet!;
  let toId = legs.inn.walletId ?? defaultWallet!;
  for (const [key, side] of [["fromWalletId", "from"], ["toWalletId", "to"]] as const) {
    const v = body[key];
    if (v === undefined) continue;
    if (typeof v !== "string" || !v) return NextResponse.json({ error: "Invalid walletId" }, { status: 400 });
    const w = await prisma.wallet.findFirst({ where: { id: v, userId }, select: { id: true } });
    if (!w) return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    if (side === "from") fromId = w.id; else toId = w.id;
  }
  if (fromId === toId) return NextResponse.json({ error: "Source and destination must be different" }, { status: 400 });
  if (fromId !== legs.out.walletId) outData.walletId = fromId;
  if (toId !== legs.inn.walletId) inData.walletId = toId;

  await prisma.$transaction([
    prisma.transaction.update({ where: { id: legs.out.id }, data: outData }),
    prisma.transaction.update({ where: { id: legs.inn.id }, data: inData }),
  ]);

  const fresh = await loadLegs(userId, transferId);
  return NextResponse.json(fresh ? await view(userId, fresh) : { ok: true });
}
