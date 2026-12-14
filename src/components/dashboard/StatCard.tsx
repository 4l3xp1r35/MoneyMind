"use client";

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  trend?: "up" | "down" | "neutral";
  trendLabel?: string;
  /** green/red mark money direction; blue/purple are plain figures (no colour of their own). */
  accent?: "green" | "red" | "blue" | "purple";
}

const valueTone = {
  green: "text-emerald-700 dark:text-emerald-400",
  red: "text-red-700 dark:text-red-400",
  blue: "text-slate-900 dark:text-slate-100",
  purple: "text-slate-900 dark:text-slate-100",
};

const trendIcons = {
  up: <polyline points="18 15 12 9 6 15" />,
  down: <polyline points="6 9 12 15 18 9" />,
};

/**
 * One figure in a summary strip. No card: figures stand on the canvas, separated by hairline verticals.
 */
export default function StatCard({ title, value, subtitle, trend, trendLabel, accent = "blue" }: StatCardProps) {
  return (
    <div className="px-5 first:pl-0 lg:[&:nth-child(3)]:pl-5 [&:nth-child(3)]:pl-0 py-1 min-w-0">
      <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{title}</p>
      <p className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums truncate ${valueTone[accent]}`}>{value}</p>
      {(trendLabel || subtitle) && (
        <div className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          {trend && trend !== "neutral" && (
            <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              className={trend === "up" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
              {trendIcons[trend]}
            </svg>
          )}
          <span className="truncate">{trendLabel ?? subtitle}</span>
        </div>
      )}
    </div>
  );
}
