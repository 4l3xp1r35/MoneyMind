/** The MoneyMind "M" mark: graphite tile, emerald stroke. Same drawing as public/icon.svg. */
export default function BrandMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 512 512" className={`shrink-0 ${className}`}>
      <rect width="512" height="512" rx="120" className="fill-slate-900 dark:fill-slate-800" />
      <polyline points="152,352 152,168 256,288 360,168 360,352" fill="none" className="stroke-emerald-400"
        strokeWidth="50" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
