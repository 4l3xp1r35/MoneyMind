"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { useTheme } from "@/components/useTheme";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/dictionaries";
import type { ThemePreference } from "@/lib/theme";

interface Me { email: string; name: string | null; hasPassword: boolean }

const inputCls =
  "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60";
const cardCls = "bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 space-y-4";
const btnCls = "px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50";
const labelCls = "block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1";

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex gap-1 bg-slate-100 dark:bg-slate-800 rounded-lg p-1">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)}
          className={`px-3 py-1.5 text-sm rounded-md transition-colors ${value === o.id ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function ProfileSettings() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { update } = useSession();
  const [me, setMe] = useState<Me | null>(null);

  const [name, setName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/users").then((r) => (r.ok ? r.json() : null)).then((u: Me | null) => {
      setMe(u);
      setName(u?.name ?? "");
    }).catch(() => {});
  }, []);

  async function patch(body: Record<string, unknown>): Promise<Me> {
    const res = await fetch("/api/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t("common.unknownError"));
    return data as Me;
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true); setNameMsg(null);
    try {
      const u = await patch({ name });
      setMe(u);
      await update({ name: u.name });
      setNameMsg({ ok: true, text: t("profile.saved") });
    } catch (err) {
      setNameMsg({ ok: false, text: err instanceof Error ? err.message : t("common.unknownError") });
    } finally { setSavingName(false); }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPw !== confirmPw) return setPwMsg({ ok: false, text: t("profile.passwordMismatch") });
    if (newPw.length < 8 || new TextEncoder().encode(newPw).length > 72) return setPwMsg({ ok: false, text: t("profile.passwordLength") });
    setSavingPw(true);
    try {
      const u = await patch({ currentPassword: currentPw || undefined, newPassword: newPw });
      setMe(u);
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
      setPwMsg({ ok: true, text: t("profile.passwordChanged") });
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof Error ? err.message : t("common.unknownError") });
    } finally { setSavingPw(false); }
  }

  const msg = (m: { ok: boolean; text: string } | null) =>
    m && <span className={`text-xs ${m.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{m.text}</span>;

  return (
    <div className="space-y-5">
      {/* Preferences */}
      <div className={cardCls}>
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("prefs.title")}</h2>
        <div>
          <p className={labelCls}>{t("menu.theme")}</p>
          <Segmented<ThemePreference>
            value={theme}
            onChange={setTheme}
            options={[{ id: "light", label: t("theme.light") }, { id: "dark", label: t("theme.dark") }, { id: "system", label: t("theme.system") }]}
          />
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("prefs.themeHint")}</p>
        </div>
        <div>
          <p className={labelCls}>{t("menu.language")}</p>
          <Segmented value={locale} onChange={setLocale} options={LOCALES.map((l) => ({ id: l, label: LOCALE_NAMES[l] }))} />
        </div>
      </div>

      {/* Profile */}
      <form onSubmit={saveName} className={cardCls}>
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("profile.title")}</h2>
        <div>
          <label htmlFor="profile-name" className={labelCls}>{t("profile.name")}</label>
          <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} disabled={!me} className={inputCls} />
        </div>
        <div>
          <label htmlFor="profile-email" className={labelCls}>{t("profile.email")}</label>
          <input id="profile-email" value={me?.email ?? ""} disabled className={inputCls} />
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("profile.emailHint")}</p>
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={!me || savingName || name.trim() === (me?.name ?? "")} className={btnCls}>
            {savingName ? t("profile.saving") : t("profile.save")}
          </button>
          {msg(nameMsg)}
        </div>
      </form>

      {/* Password */}
      {me && (
        <form onSubmit={savePassword} className={cardCls}>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t("profile.password")}</h2>
          {!me.hasPassword && <p className="text-xs text-slate-500 dark:text-slate-400">{t("profile.noPasswordHint")}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {me.hasPassword && (
              <div>
                <label htmlFor="pw-current" className={labelCls}>{t("profile.currentPassword")}</label>
                <input id="pw-current" type="password" autoComplete="current-password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} className={inputCls} required />
              </div>
            )}
            <div>
              <label htmlFor="pw-new" className={labelCls}>{t("profile.newPassword")}</label>
              <input id="pw-new" type="password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} className={inputCls} required />
            </div>
            <div>
              <label htmlFor="pw-confirm" className={labelCls}>{t("profile.confirmPassword")}</label>
              <input id="pw-confirm" type="password" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} className={inputCls} required />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" disabled={savingPw || !newPw} className={btnCls}>
              {savingPw ? t("profile.saving") : me.hasPassword ? t("profile.changePassword") : t("profile.setPassword")}
            </button>
            {msg(pwMsg)}
          </div>
        </form>
      )}
    </div>
  );
}
