/** Phones (not tablets): Client Hints when the browser sends them, else the user agent. */
const PHONE_UA = /Android.+Mobile|iPhone|iPod|Windows Phone|BlackBerry|Opera Mini/i;

export function isPhoneRequest(headers: { get(name: string): string | null }): boolean {
  const hint = headers.get("sec-ch-ua-mobile");
  if (hint === "?1") return true;
  if (hint === "?0") return false;
  return PHONE_UA.test(headers.get("user-agent") ?? "");
}

/** Cookie set by "Desktop version" on a phone; "Phone version" clears it. */
export const VIEW_COOKIE = "mm-view";
