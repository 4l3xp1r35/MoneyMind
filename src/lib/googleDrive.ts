import { prisma } from "@/lib/prisma";
import { decrypt, encrypt } from "@/lib/crypto";

/**
 * Google Drive in the user's name (server only).
 * Scope `drive.file`: the app only sees files it created — not the rest of the user's Drive.
 * The refresh token is stored encrypted; access tokens live in memory for under an hour.
 *
 * Env: GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, NEXTAUTH_URL (https in production).
 */

export const PROVIDER = "google_drive";
const SCOPES = ["https://www.googleapis.com/auth/drive.file", "openid", "email"];
const FOLDER_NAME = "MoneyMind - Faturas";

export const driveConfigured = () => !!(process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET && process.env.NEXTAUTH_URL);
export const redirectUri = () => `${(process.env.NEXTAUTH_URL ?? "").replace(/\/$/, "")}/api/integrations/google-drive/callback`;

export function authUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_DRIVE_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",   // we need a refresh token
    prompt: "consent",        // …every time, so Google sends one again after a disconnect
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_DRIVE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET ?? "", ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; error?: string };
  if (!res.ok || !data.access_token) throw new Error(`Google token error: ${data.error ?? res.status}`);
  return data;
}

/** Exchanges the OAuth code; returns the refresh token and the Google account e-mail. */
export async function exchangeCode(code: string): Promise<{ refreshToken: string; email: string | null; accessToken: string; expiresIn: number }> {
  const data = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!data.refresh_token) throw new Error("Google did not return a refresh token");
  let email: string | null = null;
  try {
    // Straight from Google's token endpoint over TLS, so the payload can be read as-is
    const payload = JSON.parse(Buffer.from((data.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    email = typeof payload.email === "string" ? payload.email : null;
  } catch { /* no e-mail, fine */ }
  return { refreshToken: data.refresh_token, email, accessToken: data.access_token!, expiresIn: data.expires_in ?? 3600 };
}

// Access tokens per user, kept until shortly before they expire
const tokenCache = new Map<string, { token: string; until: number }>();

export async function getIntegration(userId: string) {
  return prisma.integration.findUnique({ where: { userId_provider: { userId, provider: PROVIDER } } });
}

export async function accessToken(userId: string): Promise<string | null> {
  const cached = tokenCache.get(userId);
  if (cached && cached.until > Date.now()) return cached.token;
  const integ = await getIntegration(userId);
  if (!integ) return null;
  const refresh = decrypt(integ.refreshToken);
  if (!refresh) return null;
  try {
    const data = await tokenRequest({ refresh_token: refresh, grant_type: "refresh_token" });
    tokenCache.set(userId, { token: data.access_token!, until: Date.now() + ((data.expires_in ?? 3600) - 120) * 1000 });
    return data.access_token!;
  } catch {
    return null; // revoked in Google → the user has to connect again
  }
}

export function forgetToken(userId: string) { tokenCache.delete(userId); }

export async function saveIntegration(userId: string, refreshToken: string, email: string | null) {
  forgetToken(userId);
  return prisma.integration.upsert({
    where: { userId_provider: { userId, provider: PROVIDER } },
    create: { userId, provider: PROVIDER, refreshToken: encrypt(refreshToken), accountEmail: email },
    update: { refreshToken: encrypt(refreshToken), accountEmail: email, folderId: null },
  });
}

/** Revokes the grant in Google (best effort) and forgets it here. Files already in Drive stay there. */
export async function disconnect(userId: string) {
  const integ = await getIntegration(userId);
  if (!integ) return;
  const refresh = decrypt(integ.refreshToken);
  if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST" }).catch(() => {});
  forgetToken(userId);
  await prisma.integration.delete({ where: { id: integ.id } });
}

/** The app's folder in the user's Drive, created on first use (or again if it was deleted). */
async function ensureFolder(userId: string, token: string): Promise<string> {
  const integ = await getIntegration(userId);
  if (integ?.folderId) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(integ.folderId)}?fields=id,trashed`, { headers: { Authorization: `Bearer ${token}` } });
    const f = (await res.json().catch(() => ({}))) as { id?: string; trashed?: boolean };
    if (res.ok && f.id && !f.trashed) return f.id;
  }
  const res = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  });
  const folder = (await res.json().catch(() => ({}))) as { id?: string };
  if (!res.ok || !folder.id) throw new Error(`Drive folder error ${res.status}`);
  await prisma.integration.update({ where: { userId_provider: { userId, provider: PROVIDER } }, data: { folderId: folder.id } });
  return folder.id;
}

/** Uploads a file to the app's folder. Returns the Drive file id and its viewer link. */
export async function uploadFile(userId: string, name: string, mimeType: string, data: Buffer): Promise<{ id: string; webViewLink: string | null }> {
  const token = await accessToken(userId);
  if (!token) throw new DriveNotConnected();
  const folderId = await ensureFolder(userId, token);
  const boundary = `mm${crypto.randomUUID().replace(/-/g, "")}`;
  const meta = JSON.stringify({ name, parents: [folderId], mimeType });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  const file = (await res.json().catch(() => ({}))) as { id?: string; webViewLink?: string };
  if (!res.ok || !file.id) throw new Error(`Drive upload error ${res.status}`);
  return { id: file.id, webViewLink: file.webViewLink ?? null };
}

/** Moves the file to the Drive bin (the user can still restore it there). */
export async function trashFile(userId: string, fileId: string) {
  const token = await accessToken(userId);
  if (!token) return;
  await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  }).catch(() => {});
}

export class DriveNotConnected extends Error {
  constructor() { super("Google Drive is not connected"); }
}
