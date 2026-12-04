import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcrypt";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";

export async function POST(request: NextRequest) {
  // Max 5 accounts per IP per hour
  const limited = rateLimit(`register:${getClientIp(request.headers)}`, 5, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: `Too many attempts. Try again in ${limited.retryAfterSec} s.` }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });

  try {
    const body = await request.json();
    const { name, email, password } = body;

    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 });
    }

    if (name !== undefined && name !== null && typeof name !== "string") {
      return NextResponse.json({ error: "Invalid name" }, { status: 400 });
    }

    // bcrypt only uses the first 72 bytes
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      return NextResponse.json({ error: "Password must be between 8 and 72 characters" }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = await hash(password, 12);

    const user = await prisma.user.create({
      data: { email, name: name?.trim().slice(0, 100) || null, passwordHash },
      select: { id: true, email: true, name: true },
    });

    return NextResponse.json(user, { status: 201 });
  } catch (err) {
    console.error("[register]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
