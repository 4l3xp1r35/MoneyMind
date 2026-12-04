import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcrypt";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Only the current user — never expose other users' emails.
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, passwordHash: true },
  });
  if (!user) return NextResponse.json(null);
  const { passwordHash, ...rest } = user;
  return NextResponse.json({ ...rest, hasPassword: !!passwordHash });
}

/**
 * Permanently deletes the signed-in user and all their data.
 * Body: { confirmEmail: string, password?: string } — the email must match, and
 * accounts with a password must also send it.
 */
export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { confirmEmail?: unknown; password?: unknown } | null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, passwordHash: true },
  });
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  if (typeof body?.confirmEmail !== "string" || body.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase())
    return NextResponse.json({ error: "The email you typed doesn't match your account." }, { status: 400 });

  if (user.passwordHash) {
    if (typeof body.password !== "string" || !(await compare(body.password, user.passwordHash)))
      return NextResponse.json({ error: "Incorrect password." }, { status: 403 });
  }

  // Transactions go first: they reference categories with onDelete: Restrict,
  // which can block the cascade from the user row otherwise.
  await prisma.$transaction([
    prisma.transaction.deleteMany({ where: { userId: user.id } }),
    prisma.verificationToken.deleteMany({ where: { identifier: user.email } }),
    prisma.user.delete({ where: { id: user.id } }),
  ]);

  return NextResponse.json({ ok: true });
}
