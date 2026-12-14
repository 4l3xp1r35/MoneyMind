"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import Icon from "@/components/Icon";

const ICONS = ["🏦", "💳", "💰", "🏧", "📈", "💵", "🏠", "🚗", "✈️", "🎯", "🛒"];
const COLORS = ["#10b981", "#6366f1", "#f59e0b", "#ef4444", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#64748b"];

interface NewAccount { name: string; icon: string; color: string }

export default function AccountsStep({
  onDone, existing = [],
}: {
  onDone: () => void;
  existing?: { name: string; icon: string }[];
}) {
  const { t } = useI18n();
  const hasExisting = existing.length > 0;
  const [accounts, setAccounts] = useState<NewAccount[]>([]);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState(ICONS[0]);
  const [color, setColor] = useState(COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function add() {
    const n = name.trim();
    if (!n) return;
    if ([...accounts, ...existing].some((a) => a.name.toLowerCase() === n.toLowerCase())) {
      setError(t("onb.acc.duplicate"));
      return;
    }
    setError("");
    setAccounts([...accounts, { name: n, icon, color }]);
    setName("");
    setIcon(ICONS[(accounts.length + 1) % ICONS.length]);
    setColor(COLORS[(accounts.length + 1) % COLORS.length]);
  }

  async function submit(skip: boolean) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/wallets/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accounts: skip ? [] : accounts }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `${t("common.unknownError")} (${res.status})`);
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.unknownError"));
      setSaving(false);
    }
  }

  return (
    <>
      <p className="text-sm text-slate-500 dark:text-slate-400 text-center">
        {hasExisting ? t("onb.acc.introMore") : t("onb.acc.intro")}
      </p>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        {hasExisting && (
          <div className="flex flex-wrap gap-2">
            {existing.map((a) => (
              <span key={a.name} title={t("onb.alreadyAdded")}
                className="px-3 py-1.5 rounded-full text-sm border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
                ✓ {a.icon} {a.name}
              </span>
            ))}
          </div>
        )}
        {accounts.length > 0 && (
          <ul className="space-y-2">
            {accounts.map((a, i) => (
              <li key={a.name} className="flex items-center gap-3 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                <span className="w-9 h-9 rounded-lg flex items-center justify-center text-lg" style={{ backgroundColor: a.color + "22" }}>{a.icon}</span>
                <span className="text-sm text-slate-800 dark:text-slate-100">{a.name}</span>
                {i === 0 && !hasExisting && <span className="text-[10px] uppercase font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">{t("onb.acc.main")}</span>}
                <button
                  type="button"
                  onClick={() => setAccounts(accounts.filter((_, j) => j !== i))}
                  className="ml-auto text-slate-500 dark:text-slate-400 hover:text-red-500 text-sm px-2"
                  aria-label={t("onb.acc.remove", { name: a.name })}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("onb.acc.name")}</label>
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
              placeholder={t("onb.acc.placeholder")}
              maxLength={100}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              onClick={add}
              disabled={!name.trim()}
              className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200 disabled:opacity-50"
            >
              {t("onb.add")}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ICONS.map((ic) => (
            <button key={ic} type="button" onClick={() => setIcon(ic)}
              className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center border-2 ${icon === ic ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30" : "border-transparent bg-slate-100 dark:bg-slate-800"}`}>
              {ic}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Color ${c}`}
              className={`w-7 h-7 rounded-full border-2 ${color === c ? "border-slate-800 dark:border-white" : "border-transparent"}`}
              style={{ backgroundColor: c }} />
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-700 dark:text-red-400 text-center">{error}</p>}

      <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-between sm:items-center">
        <button type="button" onClick={() => submit(true)} disabled={saving}
          className="text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-50">
          {hasExisting ? t("onb.acc.skipKeep") : t("onb.acc.skip")}
        </button>
        <button type="button" onClick={() => submit(false)} disabled={saving || accounts.length === 0}
          className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium disabled:opacity-50">
          {saving ? t("onb.saving") : t(hasExisting ? "onb.acc.add" : "onb.acc.finish", { n: accounts.length })}
        </button>
      </div>
    </>
  );
}
