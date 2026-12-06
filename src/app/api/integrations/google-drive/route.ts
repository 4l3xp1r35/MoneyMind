import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { disconnect, driveConfigured, getIntegration } from "@/lib/googleDrive";

/** { configured, connected, email } — never the token. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const integ = driveConfigured() ? await getIntegration(session.user.id) : null;
  return NextResponse.json({ configured: driveConfigured(), connected: !!integ, email: integ?.accountEmail ?? null });
}

/** Disconnects: revokes the grant in Google. Files already uploaded stay in the user's Drive. */
export async function DELETE() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await disconnect(session.user.id);
  return NextResponse.json({ ok: true });
}
