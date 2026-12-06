import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomBytes } from "crypto";
import { authOptions } from "@/lib/auth";
import { authUrl, driveConfigured } from "@/lib/googleDrive";

const STATE_COOKIE = "mm_gdrive_state";

/** Starts the Google consent screen. ?returnTo=/path (same-site path only) to come back to. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.redirect(new URL("/login", request.url));
  if (!driveConfigured()) return NextResponse.json({ error: "Google Drive is not configured on this server" }, { status: 501 });

  const back = request.nextUrl.searchParams.get("returnTo") ?? "";
  // Only a local path — never an external URL (open redirect)
  const returnTo = /^\/(?!\/)[\w\-./?=&%]*$/.test(back) ? back : "/settings?tab=integrations";

  // Random state, bound to this browser by an httpOnly cookie (CSRF on the callback)
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authUrl(state));
  res.cookies.set(STATE_COOKIE, JSON.stringify({ state, returnTo, uid: session.user.id }), {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/api/integrations/google-drive", maxAge: 600,
  });
  return res;
}
