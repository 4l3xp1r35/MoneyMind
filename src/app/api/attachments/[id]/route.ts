import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { trashFile } from "@/lib/googleDrive";

/** Removes the attachment. ?keepFile=1 keeps the file in Drive; otherwise it goes to the Drive bin. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const a = await prisma.attachment.findFirst({ where: { id, userId: session.user.id } });
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (new URL(request.url).searchParams.get("keepFile") !== "1" && a.provider === "google_drive") await trashFile(session.user.id, a.externalId);
  await prisma.attachment.delete({ where: { id: a.id } });
  return NextResponse.json({ ok: true });
}
