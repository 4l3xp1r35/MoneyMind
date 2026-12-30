"use client";

export const dynamic = "force-dynamic";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isMobilePath } from "@/lib/mobileRoutes";
import SetupChecklist from "@/components/onboarding/SetupChecklist";
import DeleteAccount from "@/components/settings/DeleteAccount";
import ProfileSettings from "@/components/settings/ProfileSettings";
import { AddRow, EditableRow } from "@/components/settings/RowEditors";
import CategoryManager from "@/components/settings/CategoryManager";
import RulesManager from "@/components/settings/RulesManager";
import MatchToleranceSettings from "@/components/settings/MatchToleranceSettings";
import IntegrationsSettings from "@/components/settings/IntegrationsSettings";
import NavigationBarSettings from "@/components/settings/NavigationBarSettings";
import { useKeptState } from "@/hooks/useKeptState";
import { useI18n } from "@/components/I18nProvider";
import BackToClose from "@/components/BackToClose";

interface ConnectedPlatform {
  id: string;
  name: string;
  label: string;
  isEnabled: boolean;
  extra: Record<string, string> | null;
}

const PLATFORM_OPTIONS = [
  { value: "bybit",      label: "Bybit",           needsSecret: true,  extraMode: false },
  { value: "mexc",       label: "MEXC",             needsSecret: true,  extraMode: false },
  { value: "trading212", label: "Trading 212",      needsSecret: false, extraMode: true  },
];

const PLATFORM_META: Record<string, { color: string; icon: string }> = {
  bybit:       { color: "#f7a600", icon: "B" },
  mexc:        { color: "#00b897", icon: "M" },
  trading212:  { color: "#1de9b6", icon: "T" },
};

interface Category {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE" | "BOTH";
}

interface TxType {
  id: string;
  name: string;
  appliesTo: "INCOME" | "EXPENSE" | "BOTH";
}

function SettingsContent() {
  const searchParams = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [types, setTypes] = useState<TxType[]>([]);
  const [platforms, setPlatforms] = useState<ConnectedPlatform[]>([]);
  const TABS = ["setup", "categories", "rules", "types", "platforms", "integrations", "navigation", "account"] as const;
  type Tab = (typeof TABS)[number];
  // The bottom bar exists only in the phone app
  const phone = isMobilePath(usePathname());
  const tabs = TABS.filter((tb) => phone || tb !== "navigation");
  const { t } = useI18n();
  const tabParam = searchParams.get("tab");
  const initialTab: Tab | null = (tabs as readonly string[]).includes(tabParam ?? "") ? (tabParam as Tab) : null;
  const [tab, setTab] = useKeptState<Tab>("settings.tab", initialTab ?? "categories");
  // An address that names a section wins over the one left open
  useEffect(() => { if (initialTab) setTab(initialTab); }, [initialTab, setTab]);
  const [newTypeAppliesTo, setNewTypeAppliesTo] = useState<"INCOME" | "EXPENSE" | "BOTH">("BOTH");

  // Connect platform modal state
  const [showConnect, setShowConnect] = useState(false);
  const [connectForm, setConnectForm] = useState({ name: "bybit", label: "", apiKey: "", apiSecret: "", mode: "live" });
  const [connectSaving, setConnectSaving] = useState(false);
  const [connectError, setConnectError] = useState("");
  const apiKeyRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [catRes, typeRes, platRes] = await Promise.all([
      fetch("/api/category"),
      fetch("/api/type"),
      fetch("/api/platforms"),
    ]);
    if (catRes.ok) setCategories(await catRes.json());
    if (typeRes.ok) setTypes(await typeRes.json());
    if (platRes.ok) setPlatforms(await platRes.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setConnectSaving(true);
    setConnectError("");
    const selected = PLATFORM_OPTIONS.find(p => p.value === connectForm.name)!;
    const body: Record<string, unknown> = {
      name: connectForm.name,
      label: connectForm.label || selected.label,
      apiKey: connectForm.apiKey,
    };
    if (selected.needsSecret) body.apiSecret = connectForm.apiSecret;
    if (selected.extraMode) body.extra = { mode: connectForm.mode };

    const res = await fetch("/api/platforms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      setConnectError((await res.json()).error ?? "Failed to connect");
      setConnectSaving(false);
      return;
    }
    setShowConnect(false);
    setConnectForm({ name: "bybit", label: "", apiKey: "", apiSecret: "", mode: "live" });
    setConnectSaving(false);
    await load();
  }

  async function disconnectPlatform(id: string) {
    await fetch(`/api/platforms/${id}`, { method: "DELETE" });
    await load();
  }

  // Types
  async function addType(name: string): Promise<string | null> {
    const res = await fetch("/api/type", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, appliesTo: newTypeAppliesTo }) });
    if (!res.ok) return (await res.json()).error ?? "Failed";
    await load(); return null;
  }

  async function renameType(id: string, name: string): Promise<string | null> {
    const res = await fetch("/api/type", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name }) });
    if (!res.ok) return (await res.json()).error ?? "Failed";
    await load(); return null;
  }

  async function deleteType(id: string) {
    await fetch(`/api/type?id=${id}`, { method: "DELETE" });
    await load();
  }


  const appliesToBadge = (a: "INCOME" | "EXPENSE" | "BOTH") => {
    if (a === "INCOME") return { badge: "Income", color: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300" };
    if (a === "EXPENSE") return { badge: "Expense", color: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300" };
    return { badge: "Both", color: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400" };
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-3xl mx-auto">
      <div className="mb-5">
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("settings.title")}</h1>
      </div>

      {/* Tabs */}
      {/* Sections: every one visible (they wrap on a phone instead of hiding off-screen) */}
      <nav aria-label={t("settings.title")} className="flex flex-wrap gap-x-1 gap-y-1 mb-6 pb-3 border-b border-slate-200 dark:border-slate-800">
        {tabs.map((tb) => (
          <button key={tb} onClick={() => setTab(tb)} aria-current={tab === tb ? "page" : undefined}
            className={`px-3 min-h-10 [@media(pointer:coarse)]:min-h-11 text-sm rounded-lg whitespace-nowrap transition-colors ${tab === tb ? "bg-slate-200/80 dark:bg-white/[0.08] text-slate-900 dark:text-slate-100 font-semibold" : "font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"}`}>
            {t(`settings.tab.${tb}`)}
          </button>
        ))}
      </nav>

      {tab === "setup" && <SetupChecklist />}

      {tab === "account" && (
        <div className="space-y-5">
          <ProfileSettings />
          <DeleteAccount />
        </div>
      )}

      {tab === "categories" && (
        <div>
          <CategoryManager categories={categories} onChange={setCategories} hideNames={["Transfer"]} />
        </div>
      )}

      {tab === "rules" && <><RulesManager /><MatchToleranceSettings /></>}

      {tab === "navigation" && <NavigationBarSettings />}

      {tab === "integrations" && <IntegrationsSettings />}

      {tab === "types" && (
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">{t("Transaction Types")}</h2>
          <p className="text-[13px] text-slate-600 dark:text-slate-400 mb-4">{t("Optional labels like \"Fixed\", \"Variable\", \"One-off\"")}</p>
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {types.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 py-3">{t("No types yet.")}</p>}
            {types.map((t) => {
              const { badge, color } = appliesToBadge(t.appliesTo);
              return (
                <EditableRow key={t.id} label={t.name} badge={badge} badgeColor={color}
                  onSave={(name) => renameType(t.id, name)}
                  onDelete={() => deleteType(t.id)}
                />
              );
            })}
          </div>
          {/* Add type with appliesTo selector */}
          <div className="mt-3 space-y-2">
            <div className="flex gap-1">
              {(["BOTH", "INCOME", "EXPENSE"] as const).map((a) => (
                <button key={a} type="button" onClick={() => setNewTypeAppliesTo(a)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors ${newTypeAppliesTo === a ? "bg-slate-900 dark:bg-slate-100 border-transparent text-white dark:text-slate-900" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                  {a === "BOTH" ? t("Both") : a === "INCOME" ? t("Income") : t("Expense")}
                </button>
              ))}
            </div>
            <AddRow onAdd={addType} placeholder={t("New type name…")} />
          </div>
        </div>
      )}

      {tab === "platforms" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("API keys are encrypted before being stored.")}</p>
            <button
              onClick={() => { setShowConnect(true); setConnectError(""); setTimeout(() => apiKeyRef.current?.focus(), 80); }}
              className="flex items-center gap-2 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              {t("Connect Platform")}
            </button>
          </div>

          {platforms.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
              <p className="text-2xl mb-2">🔌</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">{t("No platforms connected yet")}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Connect Bybit, MEXC or Trading 212 to track your portfolio")}</p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
              {platforms.map((p) => {
                const meta = PLATFORM_META[p.name] ?? { color: "#6366f1", icon: "?" };
                return (
                  <div key={p.id} className="flex items-center gap-3 px-5 py-4">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-semibold text-sm shrink-0" style={{ backgroundColor: meta.color }}>
                      {meta.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{t(p.label)}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{p.name}{p.extra?.mode ? ` · ${p.extra.mode}` : ""}</p>
                    </div>
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded-full">{t("Connected")}</span>
                    <button
                      onClick={() => disconnectPlatform(p.id)}
                      className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors ml-1"
                      title={t("Disconnect")}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Connect Platform Modal */}
      {showConnect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setShowConnect(false)}>
      <BackToClose onClose={() => setShowConnect(false)} />
          <div className="absolute inset-0 bg-black/45" />
          <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("Connect Platform")}</h2>
              <button onClick={() => setShowConnect(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-600 transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <form onSubmit={handleConnect} className="px-6 py-5 space-y-4">
              {/* Platform picker */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">{t("Platform")}</label>
                <div className="grid grid-cols-3 gap-2">
                  {PLATFORM_OPTIONS.map((opt) => {
                    const m = PLATFORM_META[opt.value];
                    return (
                      <button key={opt.value} type="button"
                        onClick={() => setConnectForm(f => ({ ...f, name: opt.value }))}
                        className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border-2 transition-colors ${connectForm.name === opt.value ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20" : "border-slate-200 dark:border-slate-700 hover:border-slate-300"}`}
                      >
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-semibold text-sm" style={{ backgroundColor: m.color }}>{m.icon}</div>
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{t(opt.label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Label */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Label")}{" "}<span className="text-slate-500 dark:text-slate-400 font-normal">{t("(optional)")}</span></label>
                <input type="text" placeholder={t("e.g. {0} Main", { 0: PLATFORM_OPTIONS.find(p => p.value === connectForm.name)?.label ?? "" })}
                  value={connectForm.label} onChange={(e) => setConnectForm(f => ({ ...f, label: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
                />
              </div>

              {/* API Key */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {connectForm.name === "trading212" ? t("API Key") : t("API Key")}
                </label>
                <input ref={apiKeyRef} type="password" placeholder={t("Paste your API key…")}
                  value={connectForm.apiKey} onChange={(e) => setConnectForm(f => ({ ...f, apiKey: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
                  required
                />
              </div>

              {/* API Secret (not for T212) */}
              {PLATFORM_OPTIONS.find(p => p.value === connectForm.name)?.needsSecret && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("API Secret")}</label>
                  <input type="password" placeholder={t("Paste your API secret…")}
                    value={connectForm.apiSecret} onChange={(e) => setConnectForm(f => ({ ...f, apiSecret: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
                    required
                  />
                </div>
              )}

              {/* T212 mode */}
              {PLATFORM_OPTIONS.find(p => p.value === connectForm.name)?.extraMode && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">{t("Account type")}</label>
                  <div className="flex gap-2">
                    {(["live", "demo"] as const).map((m) => (
                      <button key={m} type="button" onClick={() => setConnectForm(f => ({ ...f, mode: m }))}
                        className={`flex-1 py-2 text-sm font-medium rounded-lg border transition-colors capitalize ${connectForm.mode === m ? "bg-emerald-700 border-emerald-500 text-white" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {connectError && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{connectError}</p>}

              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setShowConnect(false)} className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">{t("Cancel")}</button>
                <button type="submit" disabled={connectSaving} className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">
                  {connectSaving ? t("Connecting…") : t("Connect")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsContent />
    </Suspense>
  );
}
