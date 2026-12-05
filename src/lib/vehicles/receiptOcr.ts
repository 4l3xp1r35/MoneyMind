"use client";

import { parseFuelInvoiceText, type FuelInvoice } from "@/lib/vehicles/fuelInvoice";

/**
 * Reads a fuel receipt/invoice chosen by the user and returns the values to pre-fill the refuel form.
 * - Photo → OCR in the browser with Tesseract (Portuguese). The image never leaves the device.
 * - PDF   → sent to /api/vehicles/receipt, which reads its text layer on our own server.
 * Error messages are English UI keys (translated by the caller with t()).
 */

const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const OCR_MAX_SIDE = 2000;

export const isPdfFile = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

export type ReceiptResult = { ok: true; data: FuelInvoice } | { ok: false; error: string };

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Scales to ~2000px and converts to high-contrast grayscale, which helps OCR on thermal receipts. */
/**
 * Reads the photo with the server's OCR service (RapidOCR on this server, see services/ocr).
 * The photo is resized to ≤2000px JPEG first. Returns null when the service isn't available,
 * so the caller falls back to Tesseract in the browser.
 */
export async function serverOcr(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, OCR_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.9));
    if (!blob) return null;
    const res = await fetch("/api/ocr", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: string };
    return typeof data.text === "string" ? data.text : null;
  } catch {
    return null;
  }
}

async function prepareForOcr(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(2, OCR_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;
  const CONTRAST = 1.5;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const v = Math.max(0, Math.min(255, (lum - 128) * CONTRAST + 128));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** OCR text of a photo. `onProgress` gets 0..1 while recognising. */
export async function ocrPhoto(file: File, onProgress?: (p: number) => void): Promise<string> {
  const canvas = await prepareForOcr(file);
  // Loaded only when needed (~5 MB the first time, then cached by the browser)
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por", undefined, {
    logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") onProgress?.(m.progress); },
  });
  try {
    const { data } = await worker.recognize(canvas);
    return data.text ?? "";
  } finally {
    await worker.terminate();
  }
}

export async function readReceiptFile(file: File, onProgress?: (p: number) => void): Promise<ReceiptResult> {
  if (isPdfFile(file)) {
    if (file.size > MAX_PDF_BYTES) return { ok: false, error: "The PDF is too large (max 4 MB)." };
    const res = await fetch("/api/vehicles/receipt", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pdf: await fileToBase64(file) }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data: data as FuelInvoice } : { ok: false, error: (data as { error?: string }).error ?? "Unknown error" };
  }

  if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES)
    return { ok: false, error: "Choose a PDF invoice or a photo (JPEG, PNG, HEIC…) up to 25 MB." };

  let text: string;
  // Server OCR first (much better on real photos); Tesseract in the browser as a fallback
  try { text = (await serverOcr(file)) ?? await ocrPhoto(file, onProgress); }
  catch (e) {
    console.error("[receipt OCR]", e);
    return { ok: false, error: "This photo format can't be read by your browser. Try a JPEG or a screenshot." };
  }
  const data = parseFuelInvoiceText(text);
  if (!data) return { ok: false, error: "Couldn't read the fuel values in this photo. Try a sharper photo, straight on and well lit, or type the values." };
  return { ok: true, data };
}

// ── odometer photo ───────────────────────────────────────────────────────────

export interface OdometerRead { km: number | null; candidates: number[] }

/**
 * Picks the odometer value among the numbers OCR found on a dashboard photo.
 * With a previous reading, the closest value at or above it (within 30 000 km) wins —
 * that filters out the trip meter, range, speed or clock. Otherwise the largest plausible number.
 */
export function pickOdometer(numbers: number[], lastKm: number | null): number | null {
  const plausible = [...new Set(numbers)].filter((n) => n >= 10 && n <= 2_000_000);
  if (plausible.length === 0) return null;
  if (lastKm !== null) {
    const ahead = plausible.filter((n) => n >= lastKm && n - lastKm <= 30_000).sort((a, b) => a - b);
    if (ahead.length) return ahead[0];
  }
  return plausible.sort((a, b) => b - a)[0];
}

/** Numbers in OCR text; "123 456" / "123.456" count as one number, decimals (trip "123.4") are dropped. */
export function numbersFromText(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\d{1,3}(?:[ .]\d{3})+|\d+/g)) {
    const raw = m[0];
    const n = Number(raw.replace(/[ .]/g, ""));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/** OCR of an odometer photo, in the browser (the photo never leaves the phone). */
export async function readOdometerPhoto(file: File, lastKm: number | null, onProgress?: (p: number) => void): Promise<OdometerRead | { error: string }> {
  if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES) return { error: "Choose a photo (JPEG, PNG, HEIC…) up to 25 MB." };
  // Server OCR first; Tesseract in the browser when the service isn't there
  const fromServer = await serverOcr(file);
  if (fromServer !== null) {
    const candidates = [...new Set(numbersFromText(fromServer))].filter((n) => n >= 10 && n <= 2_000_000).sort((a, b) => b - a).slice(0, 6);
    if (candidates.length) return { km: pickOdometer(candidates, lastKm), candidates };
  }
  try {
    const canvas = await prepareForOcr(file);
    const { createWorker, PSM } = await import("tesseract.js");
    const worker = await createWorker("por", undefined, {
      logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") onProgress?.(m.progress); },
    });
    try {
      // Digits only, scattered on the dashboard
      await worker.setParameters({ tessedit_char_whitelist: "0123456789 .", tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const { data } = await worker.recognize(canvas);
      const candidates = [...new Set(numbersFromText(data.text ?? ""))].filter((n) => n >= 10 && n <= 2_000_000).sort((a, b) => b - a).slice(0, 6);
      return { km: pickOdometer(candidates, lastKm), candidates };
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    console.error("[odometer OCR]", e);
    return { error: "This photo format can't be read by your browser. Try a JPEG or a screenshot." };
  }
}
