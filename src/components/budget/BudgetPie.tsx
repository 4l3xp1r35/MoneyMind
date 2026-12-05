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

const PALETTE = ["#6366f1", "#f43f5e", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#0ea5e9", "#a855f7", "#ec4899", "#64748b"];
const NO_GROUP = "__none__";
const fmt = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

/** Lighter / darker variant of a hex colour, so categories of one group share its hue. */
function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amount > 0 ? (255 - v) * amount : v * amount))));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * Budget planner donut: inner ring = groups ("master" categories), outer ring = categories.
 * Slice size = budget, or what was spent while there's no budget yet (shown faded).
 * Clicking a category opens its budget editor; clicking a group lists its categories.
 */
export default function BudgetPie({ items, onEditCategory }: { items: PieBudgetItem[]; onEditCategory: (categoryId: string) => void }) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<string | null>(null);

  const { inner, outer, equal } = useMemo(() => {
    // Nothing budgeted nor spent yet → equal slices, so every category can still be clicked
    const equal = items.every((i) => !(i.limit ?? 0) && !i.spent);
    const value = (i: PieBudgetItem) => (equal ? 1 : (i.limit ?? 0) || i.spent);

    const groups = new Map<string, { id: string; name: string; color: string; items: PieBudgetItem[] }>();
    let paletteIdx = 0;
    for (const i of items) {
      if (!value(i)) continue;
      const id = i.groupId ?? NO_GROUP;
      if (!groups.has(id)) {
        groups.set(id, {
          id,
          name: i.groupName ?? t("No group"),
          color: i.groupId ? (i.groupColor ?? PALETTE[paletteIdx++ % PALETTE.length]) : "#94a3b8",
          items: [],
        });
      }
      groups.get(id)!.items.push(i);
    }
    // Groups (biggest first), "No group" last; categories inside in the same order on both rings
    const ordered = [...groups.values()].sort((a, b) =>
      Number(a.id === NO_GROUP) - Number(b.id === NO_GROUP) || b.items.reduce((s, x) => s + value(x), 0) - a.items.reduce((s, x) => s + value(x), 0));
    const inner = ordered.map((g) => ({ id: g.id, name: g.name, color: g.color, value: g.items.reduce((s, x) => s + value(x), 0) }));
    const outer = ordered.flatMap((g) => g.items.sort((a, b) => value(b) - value(a)).map((i, k) => ({
      id: i.categoryId, groupId: g.id, name: i.categoryName, value: value(i), item: i,
      // Ungrouped categories each get their own colour; grouped ones a shade of the group colour
      color: g.id === NO_GROUP ? PALETTE[(k + 3) % PALETTE.length] : shade(g.color, (k % 4) * 0.18 - 0.1),
      faded: !equal && !i.limit,
    })));
    return { inner, outer, equal };
  }, [items, t]);

  const totalLimit = items.reduce((s, i) => s + (i.limit ?? 0), 0);
  const totalSpent = items.reduce((s, i) => s + i.spent, 0);
  const selectedGroup = inner.find((g) => g.id === selected);
  const listed = selected ? items.filter((i) => (i.groupId ?? NO_GROUP) === selected) : [];
  const hidden = items.filter((i) => !equal && !(i.limit ?? 0) && !i.spent);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 mb-6">
      <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("Budget by group and category")}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{t("Click a category (outer ring) to set its budget, or a group (inner ring) to see its categories.")}</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-indigo-500" /> {t("Budget")}</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-indigo-500 opacity-30" /> {t("No budget yet (spent)")}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-6 items-center">
        <div className="relative h-80">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={inner} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="30%" outerRadius="52%" paddingAngle={1}
                onClick={(_, index) => setSelected(inner[index]?.id === selected ? null : inner[index]?.id ?? null)}>
                {inner.map((g) => (
                  <Cell key={g.id} fill={g.color} stroke={selected === g.id ? "#0f172a" : "#fff"} strokeWidth={selected === g.id ? 3 : 1} style={{ cursor: "pointer" }} />
                ))}
              </Pie>
              <Pie data={outer} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="55%" outerRadius="80%" paddingAngle={1}
                onClick={(_, index) => { const o = outer[index]; if (o) onEditCategory(o.id); }}>
                {outer.map((o) => (
                  <Cell key={o.id} fill={o.color} fillOpacity={o.faded ? 0.3 : selected && o.groupId !== selected ? 0.35 : 1}
                    stroke="#fff" strokeWidth={1} style={{ cursor: "pointer" }} />
                ))}
              </Pie>
              <Tooltip
                formatter={(_v, name, entry) => {
                  const p = entry?.payload as { item?: PieBudgetItem; value: number } | undefined;
                  if (p?.item) return [`${t("Budget")}: ${p.item.limit !== null ? fmt(p.item.limit) : "—"} · ${t("Spent")}: ${fmt(p.item.spent)}`, String(name)];
                  return [equal ? "" : fmt(Number(p?.value ?? 0)), String(name)];
                }}
                contentStyle={{ borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12px" }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <p className="text-xs text-slate-400">{t("Budget")}</p>
            <p className="text-lg font-bold text-slate-800 dark:text-slate-100 tabular-nums">{fmt(totalLimit)}</p>
            <p className="text-xs text-slate-400 tabular-nums">{t("Spent")} {fmt(totalSpent)}</p>
          </div>
        </div>

        {/* Side panel: the selected group's categories, or the groups overview */}
        <div className="space-y-2">
          {selectedGroup ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: selectedGroup.color }} /> {selectedGroup.name}
                </p>
                <button onClick={() => setSelected(null)} className="text-xs text-slate-500 hover:underline">{t("All groups")}</button>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {listed.map((i) => (
                  <li key={i.categoryId}>
                    <button onClick={() => onEditCategory(i.categoryId)} className="w-full flex items-center justify-between gap-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1">
                      <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{i.categoryName}</span>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {fmt(i.spent)} / <span className={i.limit !== null ? "font-semibold text-slate-700 dark:text-slate-200" : "text-emerald-600"}>{i.limit !== null ? fmt(i.limit) : t("Set")}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <ul className="space-y-1.5">
              {inner.map((g) => {
                const its = items.filter((i) => (i.groupId ?? NO_GROUP) === g.id);
                const lim = its.reduce((s, i) => s + (i.limit ?? 0), 0);
                const sp = its.reduce((s, i) => s + i.spent, 0);
                return (
                  <li key={g.id}>
                    <button onClick={() => setSelected(g.id)} className="w-full flex items-center justify-between gap-2 py-1.5 px-1 rounded text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                        <span className="text-sm text-slate-700 dark:text-slate-200 truncate">{g.name}</span>
                        <span className="text-xs text-slate-400">{its.length}</span>
                      </span>
                      <span className={`text-xs tabular-nums shrink-0 ${lim && sp > lim ? "text-red-500 font-semibold" : "text-slate-500"}`}>{fmt(sp)} / {lim ? fmt(lim) : "—"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {hidden.length > 0 && !selected && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs text-slate-400 mb-1.5">{t("Not in the chart yet (no budget, nothing spent):")}</p>
              <div className="flex flex-wrap gap-1.5">
                {hidden.map((i) => (
                  <button key={i.categoryId} onClick={() => onEditCategory(i.categoryId)}
                    className="px-2.5 py-1 text-xs rounded-full border border-dashed border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600">
                    + {i.categoryName}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
