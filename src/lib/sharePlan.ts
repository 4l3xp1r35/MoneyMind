"use client";

/**
 * Browser-side sharing of a budget plan: as a PNG (system share sheet → WhatsApp, Messages…,
 * or a download), as text to WhatsApp, or printed (the print dialog also saves as PDF).
 */

function fileName(name: string, ext: string) {
  const base = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  return `${base || "plan"}.${ext}`;
}

/** Renders a self-contained SVG string to a PNG blob. */
export function svgToPng(svg: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1080;
      canvas.height = img.naturalHeight || 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); return reject(new Error("canvas")); }
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png");
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("svg")); };
    img.src = url;
  });
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Opens the system share sheet with the image (on phones this lists WhatsApp).
 * Returns "shared", "cancelled", or "downloaded" when the browser can't share files.
 */
export async function shareImage(svg: string, name: string, text: string): Promise<"shared" | "cancelled" | "downloaded"> {
  const blob = await svgToPng(svg);
  const file = new File([blob], fileName(name, "png"), { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name, text });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      throw e;
    }
  }
  download(blob, file.name);
  return "downloaded";
}

export async function downloadImage(svg: string, name: string) {
  download(await svgToPng(svg), fileName(name, "png"));
}

/** WhatsApp with the plan as text; the user picks the contact (or themselves). */
export function openWhatsApp(text: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

/**
 * Prints the plan through a hidden iframe (no pop-up to block).
 * The SVG is our own output with every user string escaped.
 */
export function printPlan(svg: string, title: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) { frame.remove(); return; }
  const safeTitle = title.replace(/[<>&]/g, "");
  doc.open();
  doc.write(`<!doctype html><html><head><title>${safeTitle}</title><style>@page{margin:12mm}html,body{margin:0}svg{width:100%;height:auto;display:block}</style></head><body>${svg}</body></html>`);
  doc.close();
  const win = frame.contentWindow;
  setTimeout(() => {
    win?.focus();
    win?.print();
    setTimeout(() => frame.remove(), 1000);
  }, 100);
}
