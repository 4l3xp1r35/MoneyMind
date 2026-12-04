import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mail";
import { generateResetToken, hashResetToken, RESET_IDENTIFIER_PREFIX, RESET_TOKEN_TTL_MS } from "@/lib/passwordReset";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (!email || typeof email !== "string") {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const normalizedEmail = email.trim();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    // Always respond the same way so the endpoint can't be used to discover registered emails.
    if (user) {
      const identifier = RESET_IDENTIFIER_PREFIX + user.email;
      const token = generateResetToken();

      await prisma.$transaction([
        prisma.verificationToken.deleteMany({ where: { identifier } }),
        prisma.verificationToken.create({
          data: {
            identifier,
            token: hashResetToken(token),
            expires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
          },
        }),
      ]);

      // Never derive the link from the request (Host header injection would let an
      // attacker receive the victim's reset token). NEXTAUTH_URL must be configured.
      const baseUrl = process.env.NEXTAUTH_URL;
      if (!baseUrl) throw new Error("NEXTAUTH_URL is not set — cannot build reset link");
      const resetUrl = `${baseUrl.replace(/\/$/, "")}/reset-password?token=${token}`;

      await sendMail({
        to: user.email,
        subject: "Reset your MoneyMind password",
        text: `We received a request to reset your MoneyMind password.\n\nOpen this link to choose a new password (valid for 1 hour):\n${resetUrl}\n\nIf you didn't request this, you can ignore this email.`,
        html: `<p>We received a request to reset your MoneyMind password.</p>
<p><a href="${resetUrl}">Click here to choose a new password</a> (valid for 1 hour).</p>
<p>If you didn't request this, you can ignore this email.</p>`,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[forgot-password]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
