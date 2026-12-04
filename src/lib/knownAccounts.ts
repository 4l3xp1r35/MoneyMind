/** Accounts used on this device, so the user menu can offer quick switching. Stored only in this browser. */
export interface KnownAccount { email: string; name: string | null }

const KEY = "moneymind:accounts";

export function readKnownAccounts(): KnownAccount[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((a) => a && typeof a.email === "string").slice(0, 5) : [];
  } catch { return []; }
}

function write(list: KnownAccount[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 5))); } catch { /* storage unavailable */ }
}

export function rememberAccount(a: KnownAccount) {
  const rest = readKnownAccounts().filter((x) => x.email.toLowerCase() !== a.email.toLowerCase());
  write([a, ...rest]);
}

export function forgetAccount(email: string) {
  write(readKnownAccounts().filter((x) => x.email.toLowerCase() !== email.toLowerCase()));
}
