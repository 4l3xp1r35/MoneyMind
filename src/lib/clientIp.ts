type HeaderSource = Headers | Record<string, string | string[] | undefined> | undefined;

/** Best-effort client IP from proxy headers (used as a rate-limit key). */
export function getClientIp(headers: HeaderSource): string {
  const get = (name: string): string | undefined => {
    if (!headers) return undefined;
    if (headers instanceof Headers) return headers.get(name) ?? undefined;
    const v = headers[name];
    return Array.isArray(v) ? v[0] : v;
  };
  const forwarded = get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return get("x-real-ip")?.trim() || "unknown";
}
