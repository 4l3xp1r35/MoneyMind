import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcrypt";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { hashResetToken, RESET_IDENTIFIER_PREFIX } from "@/lib/passwordReset";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  // Max 10 attempts per IP per 15 min
  const limited = rateLimit(`reset:${getClientIp(request.headers)}`, 10, 15 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: `Too many attempts. Try again in ${limited.retryAfterSec} s.` }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });

  try {
    const { token, password } = await request.json();

    if (!token || typeof token !== "string" || !password || typeof password !== "string") {
      return NextResponse.json({ error: "Token and password are required" }, { status: 400 });
    }

    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      return NextResponse.json({ error: "Password must be between 8 and 72 characters" }, { status: 400 });
    }

    const record = await prisma.verificationToken.findUnique({ where: { token: hashResetToken(token) } });

    if (!record || !record.identifier.startsWith(RESET_IDENTIFIER_PREFIX)) {
      return NextResponse.json({ error: "This reset link is invalid or has already been used." }, { status: 400 });
    }

    if (record.expires < new Date()) {
      await prisma.verificationToken.delete({ where: { token: record.token } });
      return NextResponse.json({ error: "This reset link has expired. Please request a new one." }, { status: 400 });
    }

    const email = record.identifier.slice(RESET_IDENTIFIER_PREFIX.length);
    const passwordHash = await hash(password, 12);

    await prisma.$transaction([
      prisma.user.update({ where: { email }, data: { passwordHash } }),
      prisma.verificationToken.deleteMany({ where: { identifier: record.identifier } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[reset-password]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
