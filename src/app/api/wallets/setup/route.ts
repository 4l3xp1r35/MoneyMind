import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getOrCreateDefaultWallet } from "@/lib/wallet";

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Initial account setup for a new user.
 * Body: { accounts: { name: string; icon?: string; color?: string }[] }
 * The first account becomes the default one. An empty list (user skipped)
 * creates the standard "Main Account".
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const body = await request.json().catch(() => ({}));
  const raw: unknown[] = Array.isArray(body?.accounts) ? body.accounts : [];

  const seen = new Set<string>();
  const accounts: { name: string; icon: string; color: string }[] = [];
  for (const a of raw) {
    if (!a || typeof a !== "object") continue;
    const { name, icon, color } = a as { name?: unknown; icon?: unknown; color?: unknown };
    if (typeof name !== "string") continue;
    const trimmed = name.trim().slice(0, 100);
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    accounts.push({
      name: trimmed,
      icon: typeof icon === "string" && icon.length <= 8 ? icon : "💳",
      color: typeof color === "string" && HEX.test(color) ? color : "#6366f1",
    });
  }

  if (accounts.length > 50) {
    return NextResponse.json({ error: "Too many accounts" }, { status: 400 });
  }

  if (accounts.length === 0) {
    await getOrCreateDefaultWallet(userId);
    return NextResponse.json({ created: 1 }, { status: 201 });
  }

  const hasDefault = await prisma.wallet.findFirst({ where: { userId, isDefault: true }, select: { id: true } });

  const result = await prisma.wallet.createMany({
    data: accounts.map((a, i) => ({ userId, ...a, isDefault: !hasDefault && i === 0 })),
    skipDuplicates: true,
  });
  return NextResponse.json({ created: result.count }, { status: 201 });
}
