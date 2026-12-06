import type { Energy } from "@/components/vehicles/shared";

/** Colour per vehicle type (tile background + icon), light and dark. */
export const ENERGY_TONE: Record<Energy, string> = {
  ELECTRIC: "bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300",
  GASOLINE: "bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300",
  DIESEL:   "bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300",
  LPG:      "bg-teal-100 text-teal-600 dark:bg-teal-950/60 dark:text-teal-300",
  HYBRID:   "bg-violet-100 text-violet-600 dark:bg-violet-950/60 dark:text-violet-300",
};

/**
 * Car with a small badge for its energy (bolt, pump, plug). SVG instead of emoji, so it looks
 * the same everywhere — some systems (e.g. Raspberry Pi OS) have no colour emoji font.
 */
export default function VehicleIcon({ energy, size = 24 }: { energy: Energy; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* car */}
      <path d="M3 15.5V12l1.8-4.2A2 2 0 0 1 6.6 6.5h6.8a2 2 0 0 1 1.8 1.3L17 12v3.5" />
      <path d="M2.5 12h15v4a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" />
      <circle cx="6" cy="17" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="14" cy="17" r="1.6" fill="currentColor" stroke="none" />
      {/* badge */}
      {energy === "ELECTRIC" && <path d="M21 3.5l-2.2 3.3h2.4L19 10.5" strokeWidth="1.6" />}
      {(energy === "GASOLINE" || energy === "DIESEL" || energy === "LPG") && (
        <><path d="M19 4.5v6M21.5 6v4.5" strokeWidth="1.6" /><path d="M18 4.5h2.2" strokeWidth="1.6" /></>
      )}
      {energy === "HYBRID" && <><path d="M19 3.5v2.5M21.5 3.5v2.5M18.2 6h4.1v1.5a2 2 0 0 1-4.1 0z" strokeWidth="1.5" /><path d="M20.2 9.5v1.5" strokeWidth="1.5" /></>}
    </svg>
  );
}

/** Small inline icons for the section tabs (no emoji, see above). */
export function TabIcon({ kind }: { kind: "charging" | "fuel" | "odometer" }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline -mt-0.5 mr-1">
      {kind === "charging" && <path d="M13 2L4 14h7l-1 8 9-12h-7z" />}
      {kind === "fuel" && <><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16" /><path d="M3 21h12M7 8h4" /><path d="M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3" /></>}
      {kind === "odometer" && <><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-5" /><path d="M3 18h18" /></>}
    </svg>
  );
}
