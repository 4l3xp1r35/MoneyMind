import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { DriveNotConnected, PROVIDER, uploadFile } from "@/lib/googleDrive";

/** PDFs up to 4 MB (the request has to fit Vercel's 4.5 MB body limit) */
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PER_TRANSACTION = 10;

async function ownedTransaction(id: string, userId: string) {
  return prisma.transaction.findFirst({ where: { id, userId }, select: { id: true, occurredAt: true, description: true } });
}

const toJson = (a: { id: string; fileName: string; size: number; mimeType: string; webViewLink: string | null; provider: string; createdAt: Date }) => ({
  id: a.id, fileName: a.fileName, size: a.size, mimeType: a.mimeType, webViewLink: a.webViewLink, provider: a.provider, createdAt: a.createdAt.toISOString(),
});

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedTransaction(id, session.user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows = await prisma.attachment.findMany({ where: { transactionId: id, userId: session.user.id }, orderBy: { createdAt: "asc" } });
  return NextResponse.json(rows.map(toJson));
}

/**
 * Uploads an invoice PDF to the user's Google Drive and attaches it to the transaction.
 * Body: the PDF bytes (Content-Type application/pdf). Header X-File-Name: URI-encoded original name.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const limited = rateLimit(`attach:${userId}`, 30, 10 * 60_000);
  if (!limited.ok) return NextResponse.json({ error: "Too many uploads, try again later" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });

  const { id } = await params;
  const tx = await ownedTransaction(id, userId);
  if (!tx) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ((await prisma.attachment.count({ where: { transactionId: id } })) >= MAX_PER_TRANSACTION)
    return NextResponse.json({ error: "Too many files on this transaction" }, { status: 400 });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return NextResponse.json({ error: "The PDF is too large (max 4 MB)." }, { status: 413 });
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length > MAX_BYTES) return NextResponse.json({ error: "The PDF is too large (max 4 MB)." }, { status: 413 });
  // Magic bytes, not the extension
  if (buf.length < 5 || buf.subarray(0, 5).toString("ascii") !== "%PDF-") return NextResponse.json({ error: "Only PDF files are allowed" }, { status: 415 });

  let original = "";
  try { original = decodeURIComponent(request.headers.get("x-file-name") ?? ""); } catch { /* ignore */ }
  // Safe, readable name in Drive: "2026-12-03 Galp - fatura.pdf"
  const clean = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
  const base = clean(original.replace(/\.pdf$/i, "")).slice(0, 80) || clean(tx.description ?? "").slice(0, 60) || "fatura";
  const fileName = `${tx.occurredAt.toISOString().slice(0, 10)} ${base}.pdf`;

  try {
    const file = await uploadFile(userId, fileName, "application/pdf", buf);
    const a = await prisma.attachment.create({
      data: { userId, transactionId: id, provider: PROVIDER, externalId: file.id, fileName, mimeType: "application/pdf", size: buf.length, webViewLink: file.webViewLink },
    });
    return NextResponse.json(toJson(a), { status: 201 });
  } catch (err) {
    if (err instanceof DriveNotConnected) return NextResponse.json({ error: "Connect your Google Drive first (Settings → Integrations)." }, { status: 409 });
    console.error("[attachments] upload failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not upload to Google Drive. Try again, or reconnect it in Settings." }, { status: 502 });
  }
}
