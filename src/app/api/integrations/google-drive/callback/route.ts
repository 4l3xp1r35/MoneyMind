import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { exchangeCode, saveIntegration } from "@/lib/googleDrive";

const STATE_COOKIE = "mm_gdrive_state";

/** Google sends the user back here with ?code&state. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const base = (process.env.NEXTAUTH_URL ?? request.nextUrl.origin).replace(/\/$/, "");
  const back = (path: string, status: string) => {
    const url = new URL(path, base);
    url.searchParams.set("drive", status);
    const res = NextResponse.redirect(url);
    res.cookies.set(STATE_COOKIE, "", { path: "/api/integrations/google-drive", maxAge: 0 });
    return res;
  };
  if (!session?.user?.id) return NextResponse.redirect(new URL("/login", base));

  let saved: { state?: string; returnTo?: string; uid?: string } = {};
  try { saved = JSON.parse(request.cookies.get(STATE_COOKIE)?.value ?? "{}"); } catch { /* invalid */ }
  const returnTo = saved.returnTo ?? "/settings?tab=integrations";
  const sp = request.nextUrl.searchParams;

  // The state must match the one this browser started with, for this same user
  if (!saved.state || sp.get("state") !== saved.state || saved.uid !== session.user.id) return back(returnTo, "error");
  if (sp.get("error")) return back(returnTo, "denied");
  const code = sp.get("code");
  if (!code) return back(returnTo, "error");

  try {
    const { refreshToken, email } = await exchangeCode(code);
    await saveIntegration(session.user.id, refreshToken, email);
    return back(returnTo, "connected");
  } catch (err) {
    console.error("[google-drive] connect failed", err instanceof Error ? err.message : err);
    return back(returnTo, "error");
  }
}
