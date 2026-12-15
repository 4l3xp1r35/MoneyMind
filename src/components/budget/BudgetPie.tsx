"use client";

import { useMemo, useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";

export interface PieBudgetItem {
  categoryId: string;
  categoryName: string;
  groupId: string | null;
  groupName: string | null;
  groupColor: string | null;
  limit: number | null;
  spent: number;
  status: "ok" | "warning" | "over" | "unset";
}

const PALETTE = ["#a59bd9", "#cd8e80", "#c99a6e", "#cba765", "#86b89d", "#72b5b9", "#74a9d6", "#b49ad0", "#d093b2", "#9d9ea6"];
const NO_GROUP = "__none__";
const NO_GROUP_COLOR = "#75767e";
const fmt = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

/** Lighter / darker variant of a hex colour, so categories of one group share its hue. */
function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amount > 0 ? (255 - v) * amount : v * amount))));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
const shadeFor = (base: string, k: number) => shade(base, [0, 0.28, -0.22, 0.48, -0.38, 0.14][k % 6]);

interface Group { id: string; name: string; color: string; items: PieBudgetItem[]; value: number; limit: number; spent: number }

/**
 * Budget planner donut.
 * Overview: inner ring = groups, outer ring = their categories. Click a group to expand it
 * (the chart then shows only that group's categories); click a category to set its budget.
 * Slice size = budget, or what was spent while there's no budget yet (shown faded).
 */
export default function BudgetPie({ items, onEditCategory }: { items: PieBudgetItem[]; onEditCategory: (categoryId: string) => void }) {
  const { t } = useI18n();
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  // Nothing budgeted nor spent yet → equal slices, so every category can still be clicked
  const equal = items.every((i) => !(i.limit ?? 0) && !i.spent);
  const value = (i: PieBudgetItem) => (equal ? 1 : (i.limit ?? 0) || i.spent);

  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const i of items) {
      const id = i.groupId ?? NO_GROUP;
      if (!map.has(id)) map.set(id, { id, name: i.groupName ?? t("No group"), color: i.groupColor ?? "", items: [], value: 0, limit: 0, spent: 0 });
      const g = map.get(id)!;
      g.items.push(i);
      g.value += value(i);
      g.limit += i.limit ?? 0;
      g.spent += i.spent;
    }
    const list = [...map.values()].filter((g) => g.value > 0)
      .sort((a, b) => Number(a.id === NO_GROUP) - Number(b.id === NO_GROUP) || b.value - a.value);
    // Distinct colours: keep the group's own colour unless another group already uses it
    const used = new Set<string>();
    let p = 0;
    for (const g of list) {
      if (g.id === NO_GROUP) { g.color = NO_GROUP_COLOR; continue; }
      if (!g.color || used.has(g.color.toLowerCase())) {
        while (used.has(PALETTE[p % PALETTE.length]) && p < PALETTE.length * 2) p++;
        g.color = PALETTE[p++ % PALETTE.length];
      }
      used.add(g.color.toLowerCase());
    }
    list.forEach((g) => g.items.sort((a, b) => value(b) - value(a)));
    return list;
  }, [items, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = openGroup ? groups.find((g) => g.id === openGroup) : undefined;

  // Slices for the outer (categories) ring — only the open group's when expanded
  const catSlices = (current ? [current] : groups).flatMap((g) => g.items.filter((i) => value(i) > 0).map((i, k) => ({
    id: i.categoryId, name: i.categoryName, value: value(i), item: i, groupId: g.id,
    color: g.id === NO_GROUP ? PALETTE[(k + 4) % PALETTE.length] : shadeFor(g.color, k),
    faded: !equal && !i.limit,
  })));
  const groupSlices = groups.map((g) => ({ id: g.id, name: g.name, value: g.value, color: g.color }));

  const totalLimit = current ? current.limit : items.reduce((s, i) => s + (i.limit ?? 0), 0);
  const totalSpent = current ? current.spent : items.reduce((s, i) => s + i.spent, 0);
  const hidden = items.filter((i) => !equal && !(i.limit ?? 0) && !i.spent);

  const tooltip = (
    <Tooltip
      formatter={(_v, name, entry) => {
        const p = entry?.payload as { item?: PieBudgetItem; id?: string } | undefined;
        if (p?.item) return [`${t("Budget")}: ${p.item.limit !== null ? fmt(p.item.limit) : "—"} · ${t("Spent")}: ${fmt(p.item.spent)}`, String(name)];
        const g = groups.find((x) => x.id === p?.id);
        return [g ? `${t("Budget")}: ${fmt(g.limit)} · ${t("Spent")}: ${fmt(g.spent)}` : "", String(name)];
      }}
      contentStyle={{ borderRadius: "8px", border: "1px solid var(--chart-grid)", fontSize: "12px" }}
    />
  );

  return (
    <section className="mb-8 pb-6 border-b border-slate-200 dark:border-slate-800">
      <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
        <div>
          {current ? (
            <div className="flex items-center gap-2 text-sm">
              <button onClick={() => setOpenGroup(null)} className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">← {t("All groups")}</button>
              <span className="text-slate-300">/</span>
              <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: current.color }} /> {current.name}
              </span>
            </div>
          ) : (
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t("Budget by group and category")}</h2>
          )}
          <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
            {current ? t("Choose a category to set its budget.") : t("Tap a group to open it.")}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-500 dark:bg-slate-400" /> {t("Budget")}</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-500/30 dark:bg-slate-400/30" /> {t("No budget yet (spent)")}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-6 items-center">
        <div className="relative h-[24rem] sm:h-[28rem] lg:h-[32rem]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              {!current && (
                <Pie data={groupSlices} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="30%" outerRadius="54%" paddingAngle={1}
                  onClick={(_, index) => { const g = groupSlices[index]; if (g) setOpenGroup(g.id); }} isAnimationActive={false}>
                  {groupSlices.map((g) => <Cell key={g.id} fill={g.color} stroke="#fff" strokeWidth={2} style={{ cursor: "pointer" }} />)}
                </Pie>
              )}
              <Pie data={catSlices} dataKey="value" nameKey="name" cx="50%" cy="50%"
                innerRadius={current ? "42%" : "57%"} outerRadius={current ? "88%" : "86%"} paddingAngle={1}
                label={current ? ({ name, percent }) => (percent ?? 0) > 0.04 ? `${name}` : "" : undefined}
                labelLine={!!current}
                onClick={(_, index) => { const c = catSlices[index]; if (c) onEditCategory(c.id); }}>
                {catSlices.map((c) => (
                  <Cell key={c.id} fill={c.color} fillOpacity={c.faded ? 0.3 : 1} stroke="#fff" strokeWidth={1.5} style={{ cursor: "pointer" }} />
                ))}
              </Pie>
              {tooltip}
            </PieChart>
          </ResponsiveContainer>
          {/* Inside the hole: long amounts step down a size so they never cross the ring */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
            <p className="max-w-[7.5rem] truncate text-xs text-slate-500 dark:text-slate-400">{current ? current.name : t("Budget")}</p>
            <p className={`font-semibold text-slate-800 dark:text-slate-100 tabular-nums ${fmt(totalLimit).length > 12 ? "text-xs" : fmt(totalLimit).length > 8 ? "text-sm sm:text-lg" : "text-2xl"}`}>{fmt(totalLimit)}</p>
            <p className={`tabular-nums ${fmt(totalSpent).length > 8 ? "text-[10px] sm:text-xs" : "text-sm"} ${totalLimit && totalSpent > totalLimit ? "text-red-700 dark:text-red-400 font-semibold" : "text-slate-600 dark:text-slate-400"}`}>{t("Spent")} {fmt(totalSpent)}</p>
          </div>
        </div>

        {/* Side panel: the open group's categories, or the list of groups */}
        <div className="space-y-2">
          {current ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {current.items.map((i, k) => (
                <li key={i.categoryId}>
                  <button onClick={() => onEditCategory(i.categoryId)} className="w-full flex flex-wrap items-center justify-between gap-x-2 py-2.5 px-1 text-left rounded hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className="flex flex-1 basis-32 items-center gap-2 min-w-0">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: current.id === NO_GROUP ? PALETTE[(k + 4) % PALETTE.length] : shadeFor(current.color, k) }} />
                      <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{i.categoryName}</span>
                    </span>
                    <span className="ml-auto text-sm text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {fmt(i.spent)} / <span className={i.limit !== null ? "font-semibold text-slate-700 dark:text-slate-200" : "text-emerald-700 dark:text-emerald-400"}>{i.limit !== null ? fmt(i.limit) : t("Set")}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="space-y-1">
              {groups.map((g) => (
                <li key={g.id}>
                  <button onClick={() => setOpenGroup(g.id)} className="w-full flex flex-wrap items-center justify-between gap-x-2 py-2 px-1 rounded text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className="flex flex-1 basis-32 items-center gap-2 min-w-0">
                      <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{g.name}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{g.items.length}</span>
                    </span>
                    <span className={`ml-auto text-sm tabular-nums shrink-0 ${g.limit && g.spent > g.limit ? "text-red-700 dark:text-red-400 font-semibold" : "text-slate-600 dark:text-slate-400"}`}>
                      {fmt(g.spent)} / {g.limit ? fmt(g.limit) : "—"} <span className="text-slate-300">›</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hidden.length > 0 && !current && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">{t("Not in the chart yet (no budget, nothing spent):")}</p>
              <div className="flex flex-wrap gap-1.5">
                {hidden.map((i) => (
                  <button key={i.categoryId} onClick={() => onEditCategory(i.categoryId)}
                    className="px-2 py-1 text-xs rounded-md text-slate-600 dark:text-slate-300 underline decoration-slate-300 dark:decoration-slate-600 underline-offset-2 hover:text-slate-900 dark:hover:text-slate-100">
                    + {i.categoryName}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
