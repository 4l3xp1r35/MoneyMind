/** Browser side of invoice attachments (PDFs kept in the user's Google Drive). */

export const MAX_INVOICE_BYTES = 4 * 1024 * 1024;

/** Why a file can't be attached, or null when it's fine (same checks as the server). */
export function invoiceProblem(file: File): string | null {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return "Only PDF files are allowed";
  if (file.size > MAX_INVOICE_BYTES) return "The PDF is too large (max 4 MB).";
  return null;
}

export async function uploadInvoice(transactionId: string, file: File): Promise<{ ok: true } | { error: string }> {
  const res = await fetch(`/api/transactions/${encodeURIComponent(transactionId)}/attachments`, {
    method: "POST", headers: { "Content-Type": "application/pdf", "X-File-Name": encodeURIComponent(file.name) }, body: file,
  });
  if (res.ok) return { ok: true };
  return { error: ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Unknown error" };
}

/** Is Google Drive set up on the server and connected by the user? */
export async function driveConnected(): Promise<boolean> {
  const res = await fetch("/api/integrations/google-drive").catch(() => null);
  if (!res?.ok) return false;
  const d = (await res.json().catch(() => ({}))) as { configured?: boolean; connected?: boolean };
  return !!d.configured && !!d.connected;
}
