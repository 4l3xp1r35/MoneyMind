"use client";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import { arcPath, midPoint, wheelSlices } from "@/lib/budgetPlans";

export interface WheelPlanItem { id: string; name: string; amount: number | null; note: string | null }

const SIZE = 320, C = SIZE / 2, R = 150, INNER = 88;
/** Share of the turn the "+" slice keeps once the plan has items */
const PLUS_SHARE = 0.09;

/**
 * The plan's wheel. Each slice is an item (tap to edit); the dashed "+" slice adds one.
 * An empty plan is a single "+" ring. Slices are keyboard-reachable buttons.
 */
export default function PlanWheel({ name, color, items, onEdit, onAdd }: {
  name: string;
  color: string;
  items: WheelPlanItem[];
  onEdit: (index: number) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const reserve = items.length ? PLUS_SHARE : 1;
  const { slices, total } = wheelSlices(items, color, reserve);
  const plusStart = slices.length ? slices[slices.length - 1].end : 0;
  const plusEnd = Math.PI * 2;
  const plusAt = items.length ? midPoint(C, C, (R + INNER) / 2, plusStart, plusEnd) : { x: C, y: C - (R + INNER) / 2 };

  const key = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); }
  };

  return (
    <div className="relative w-full max-w-[22rem] sm:max-w-[26rem] aspect-square mx-auto select-none">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full h-full overflow-visible" role="group" aria-label={name}>
        {slices.map((s) => {
          const it = items[s.index];
          return (
            <path
              key={it.id}
              d={arcPath(C, C, R, INNER, s.start, s.end)}
              fill={s.color}
              fillOpacity={s.faded ? 0.4 : 1}
              strokeWidth={2}
              className="stroke-[var(--background)] cursor-pointer transition-opacity hover:opacity-85 focus:outline-none focus-visible:opacity-70"
              role="button"
              tabIndex={0}
              aria-label={`${it.name}${it.amount ? `, ${formatMoney(it.amount)}` : ""}. ${t("Edit")}`}
              onClick={() => onEdit(s.index)}
              onKeyDown={key(() => onEdit(s.index))}
            >
              <title>{it.name}{it.amount ? ` · ${formatMoney(it.amount)}` : ""}{it.note ? `\n${it.note}` : ""}</title>
            </path>
          );
        })}

        {/* The "+" slice */}
        <g role="button" tabIndex={0} aria-label={t("Add an item")} onClick={onAdd} onKeyDown={key(onAdd)}
          className="cursor-pointer group focus:outline-none">
          <path
            d={arcPath(C, C, R - 2, INNER + 2, plusStart + (items.length ? 0.02 : 0), plusEnd - (items.length ? 0.02 : 0))}
            className="fill-slate-100 dark:fill-slate-800/70 stroke-slate-300 dark:stroke-slate-600 group-hover:fill-emerald-50 dark:group-hover:fill-emerald-950/40 group-focus-visible:stroke-emerald-600 group-hover:stroke-emerald-600 transition-colors"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          <circle cx={plusAt.x} cy={plusAt.y} r={13} className="fill-emerald-700 dark:fill-emerald-500" />
          <path d={`M${plusAt.x - 6} ${plusAt.y}h12M${plusAt.x} ${plusAt.y - 6}v12`} className="stroke-white dark:stroke-slate-950" strokeWidth={2.5} strokeLinecap="round" />
        </g>
      </svg>

      {/* Centre */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-[30%]">
        <p className="max-w-full truncate text-xs text-slate-500 dark:text-slate-400">{name}</p>
        {total > 0 ? (
          <p className={`font-semibold tabular-nums text-slate-900 dark:text-slate-100 ${formatMoney(total).length > 11 ? "text-sm" : "text-xl"}`}>{formatMoney(total)}</p>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-400">{items.length ? t("{n} items", { n: items.length }) : t("Tap + to start")}</p>
        )}
      </div>
    </div>
  );
}
