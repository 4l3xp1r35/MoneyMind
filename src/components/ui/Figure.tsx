/**
 * One headline number in a summary strip: label, value, optional note and trend.
 * No card: figures stand on the canvas, separated by hairline verticals (the strip draws them).
 * `tone` names a role, not a colour: "positive" / "negative" for direction (money in/out, gain/loss,
 * stock arriving/leaving…), "neutral" for a plain figure. Any module or workspace can use it.
 */
export type FigureTone = "positive" | "negative" | "neutral";

const valueTone: Record<FigureTone, string> = {
  positive: "text-emerald-700 dark:text-emerald-400",
  negative: "text-red-700 dark:text-red-400",
  neutral: "text-slate-900 dark:text-slate-100",
};

const trendIcons = {
  up: <polyline points="18 15 12 9 6 15" />,
  down: <polyline points="6 9 12 15 18 9" />,
};

/** Lets a long figure wrap only between digit groups ("€185,000,|000.55"), never inside one. */
function breakable(value: string) {
  return value.split(/(?<=[,.\u00a0\u202f ])(?=\d{3}(?:\D|$))/).map((part, i) => <span key={i}>{i > 0 && <wbr />}{part}</span>);
}

export default function Figure({ label, value, note, trend, tone = "neutral" }: {
  label: string;
  value: string;
  note?: string;
  trend?: "up" | "down";
  tone?: FigureTone;
}) {
  return (
    <div className="@container px-5 first:pl-0 lg:[&:nth-child(3)]:pl-5 [&:nth-child(3)]:pl-0 py-1 min-w-0">
      <p className="text-sm text-slate-600 dark:text-slate-400 truncate">{label}</p>
      {/* Sized to its column, never cut: an amount with its last digits hidden would read as a different amount */}
      <p className={`mt-1.5 text-[clamp(1rem,11cqi,1.5rem)] leading-tight font-semibold tracking-tight tabular-nums ${valueTone[tone]}`}>{breakable(value)}</p>
      {note && (
        <div className="mt-1 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
          {trend && (
            <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              className={trend === "up" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
              {trendIcons[trend]}
            </svg>
          )}
          <span className="truncate">{note}</span>
        </div>
      )}
    </div>
  );
}
