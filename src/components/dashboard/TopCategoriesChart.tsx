"use client";

import { useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";

interface CategoryData {
  name: string;
  amount: number;
  percentage: number;
}

/** A slice of the "by group" view: a category group (with its categories) or a category without group. */
export interface GroupData extends CategoryData {
  color: string | null;
  isGroup: boolean;
  children: { name: string; amount: number }[];
}

interface Props {
  data: CategoryData[];
  groups?: GroupData[];
}

const COLORS = ["#f43f5e", "#f97316", "#facc15", "#a78bfa", "#38bdf8", "#34d399", "#fb7185", "#94a3b8"];

export default function TopCategoriesChart({ data, groups = [] }: Props) {
  const { t } = useI18n();
  // The "by group" view only makes sense once the user has grouped something
  const hasGroups = groups.some((g) => g.isGroup && g.name !== "Other");
  const [mode, setMode] = useState<"groups" | "categories">("groups");
  const [open, setOpen] = useState<string | null>(null);
  const byGroup = hasGroups && mode === "groups";

  const slices: (CategoryData & { color: string; children?: { name: string; amount: number }[]; isGroup?: boolean })[] = byGroup
    ? groups.map((g, i) => ({ ...g, name: g.name === "Other" ? t("Other") : g.name, color: g.color ?? COLORS[i % COLORS.length] }))
    : data.map((c, i) => ({ ...c, color: COLORS[i % COLORS.length] }));
  const isEmpty = slices.length === 0;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          {byGroup ? t("Spending by group") : t("Top Spending Categories")}
        </h2>
        {hasGroups && (
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5" role="tablist">
            {(["groups", "categories"] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setOpen(null); }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md ${mode === m ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm" : "text-slate-500"}`}>
                {m === "groups" ? t("Groups") : t("Categories")}
              </button>
            ))}
          </div>
        )}
      </div>
      {isEmpty ? (
        <div className="h-52 flex items-center justify-center text-sm text-slate-400">
          {t("No expense data yet")}
        </div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={slices} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="amount" nameKey="name"
                onClick={(_, index) => { const s = slices[index]; if (s?.children && s.children.length > 1) setOpen(open === s.name ? null : s.name); }}>
                {slices.map((s, index) => (
                  <Cell key={index} fill={s.color} stroke={open === s.name ? "#0f172a" : undefined} style={{ cursor: s.children && s.children.length > 1 ? "pointer" : undefined }} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value, name) => [formatMoney(Number(value)), String(name)]}
                contentStyle={{ borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12px" }}
              />
            </PieChart>
          </ResponsiveContainer>

          <ul className="mt-2 space-y-1">
            {slices.map((item, i) => {
              const expandable = !!item.children && item.children.length > 1;
              const isOpen = open === item.name;
              return (
                <li key={i}>
                  <button type="button" disabled={!expandable} onClick={() => setOpen(isOpen ? null : item.name)}
                    className={`w-full flex items-center justify-between gap-2 text-xs py-1 rounded ${expandable ? "hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer" : "cursor-default"}`}>
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                      <span className={`truncate ${item.isGroup ? "font-semibold text-slate-700 dark:text-slate-200" : "text-slate-600 dark:text-slate-400"}`}>{item.name}</span>
                      {expandable && <span className="text-slate-400">{isOpen ? "▾" : "▸"}</span>}
                    </span>
                    <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400 shrink-0">
                      <span className="tabular-nums">{formatMoney(item.amount)}</span>
                      <span className="text-slate-400 w-8 text-right">{item.percentage}%</span>
                    </span>
                  </button>
                  {isOpen && item.children && (
                    <ul className="ml-5 mb-1 pl-2 border-l-2 space-y-0.5" style={{ borderColor: item.color }}>
                      {[...item.children].sort((a, b) => b.amount - a.amount).map((c) => (
                        <li key={c.name} className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 py-0.5">
                          <span className="truncate">{c.name}</span>
                          <span className="tabular-nums">{formatMoney(c.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
