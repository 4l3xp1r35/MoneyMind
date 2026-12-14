/**
 * Haptic feedback where the device supports it (Android Chrome; iOS Safari ignores it silently).
 * Only on touch screens, and only for moments that confirm something happened:
 *   tap      a threshold crossed (swipe action revealed, item ticked)
 *   success  something was saved
 *   warning  something was removed
 */
const PATTERNS = { tap: 8, success: [10, 40, 14], warning: 18 } as const;

export function haptic(kind: keyof typeof PATTERNS = "tap") {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (!window.matchMedia?.("(pointer: coarse)").matches) return;
  try { navigator.vibrate(PATTERNS[kind] as number | number[]); } catch { /* not allowed before a user gesture */ }
}
