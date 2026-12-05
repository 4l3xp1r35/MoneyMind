import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { parseFuelInvoiceText } from "@/lib/vehicles/fuelInvoice";

/**
 * Reads a fuel invoice in PDF and returns the fields to pre-fill the refuel form.
 * Everything runs on this server (text layer + local parser) — nothing is sent to third parties.
 * Receipt *photos* are read in the browser with Tesseract OCR (src/lib/vehicles/receiptOcr.ts).
 *
 * The file is not stored. The user reviews every value before saving, and the refuel API
 * validates them again — nothing here is trusted on its own.
 */

const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = Math.ceil(MAX_PDF_BYTES / 3) * 4 + 2048;

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // PDF parsing is CPU work on a small server: keep it to a human pace
  const limited = rateLimit(`receipt:${session.user.id}`, 30, 10 * 60_000);
  if (!limited.ok)
    return NextResponse.json({ error: "Too many invoices read, try again later" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES)
    return NextResponse.json({ error: "The PDF is too large (max 4 MB)." }, { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: "The PDF is too large (max 4 MB)." }, { status: 413 });

  let body: { pdf?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { /* handled below */ }
  const b64 = typeof body?.pdf === "string" ? body.pdf : "";
  if (!b64 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64))
    return NextResponse.json({ error: "Invalid file" }, { status: 400 });
  const buf = Buffer.from(b64, "base64");
  if (buf.length > MAX_PDF_BYTES) return NextResponse.json({ error: "The PDF is too large (max 4 MB)." }, { status: 413 });
  // Magic bytes — a renamed file is rejected before it reaches the PDF reader
  if (buf.length < 5 || buf.subarray(0, 5).toString("ascii") !== "%PDF-")
    return NextResponse.json({ error: "Only PDF invoices are supported" }, { status: 415 });

  let text = "";
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    if (pdf.numPages > 10) return NextResponse.json({ error: "This PDF has too many pages for an invoice." }, { status: 422 });
    text = (await extractText(pdf, { mergePages: true })).text;
  } catch {
    return NextResponse.json({ error: "Could not read this PDF. It may be password-protected or damaged." }, { status: 422 });
  }
  if (text.trim().length < 20)
    return NextResponse.json({ error: "This PDF has no text (it's a scanned image). Take a photo of it instead, or type the values." }, { status: 422 });

  const invoice = parseFuelInvoiceText(text.slice(0, 200_000));
  if (!invoice) return NextResponse.json({ error: "No fuel purchase was found in this invoice. Please type the values." }, { status: 422 });
  return NextResponse.json(invoice);
}
