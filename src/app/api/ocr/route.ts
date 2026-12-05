import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Reads the text of a photo (receipt, odometer) with the local OCR service
 * (services/ocr — RapidOCR on this server). Body: the image bytes, Content-Type image/*.
 * The photo goes only from the phone to this server and is not stored.
 * 501 when the OCR service isn't configured — the browser then falls back to Tesseract.
 */
const OCR_URL = process.env.OCR_SERVICE_URL;
const MAX_BYTES = 8 * 1024 * 1024;

function isImage(buf: Buffer): boolean {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;                                   // JPEG
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true; // PNG
  return buf.length > 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP"; // WebP
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!OCR_URL) return NextResponse.json({ error: "OCR service not configured" }, { status: 501 });

  // OCR is CPU work on a small server: keep it to a human pace
  const limited = rateLimit(`ocr:${session.user.id}`, 40, 10 * 60_000);
  if (!limited.ok)
    return NextResponse.json({ error: "Too many photos read, try again later" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES)
    return NextResponse.json({ error: "Image too large" }, { status: 413 });
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length === 0) return NextResponse.json({ error: "Empty image" }, { status: 400 });
  if (buf.length > MAX_BYTES) return NextResponse.json({ error: "Image too large" }, { status: 413 });
  if (!isImage(buf)) return NextResponse.json({ error: "Only JPEG, PNG or WebP photos are supported" }, { status: 415 });

  try {
    const res = await fetch(`${OCR_URL}/ocr`, {
      method: "POST",
      headers: { "Content-Type": "image/jpeg" },
      body: buf,
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) return NextResponse.json({ error: "Could not read the photo." }, { status: 502 });
    const data = (await res.json()) as { text?: string; ms?: number };
    return NextResponse.json({ text: typeof data.text === "string" ? data.text.slice(0, 20_000) : "", ms: data.ms ?? null });
  } catch (err) {
    console.error("[ocr] service error", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "OCR service unavailable" }, { status: 503 });
  }
}
