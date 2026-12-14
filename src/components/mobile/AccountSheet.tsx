"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { clearDeviceData } from "@/lib/outbox";
import { useI18n } from "@/components/I18nProvider";
import { useTheme } from "@/components/useTheme";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/dictionaries";
import { forgetAccount, readKnownAccounts, rememberAccount, type KnownAccount } from "@/lib/knownAccounts";
import type { ThemePreference } from "@/lib/theme";
import Sheet from "@/components/mobile/Sheet";
import Icon, { type IconName } from "@/components/Icon";

function Avatar({ label, size = "md" }: { label: string; size?: "sm" | "md" | "lg" }) {
  const cls = size === "lg" ? "w-14 h-12 text-lg" : size === "sm" ? "w-10 h-10 text-sm" : "w-11 h-11 text-base";
  return (
    <span className={`${cls} shrink-0 rounded-full bg-brand/15 text-brand dark:text-brand-lit font-semibold flex items-center justify-center uppercase`}>
      {label.trim().charAt(0) || "?"}
    </span>
  );
}

const THEMES: { id: ThemePreference; icon: IconName }[] = [
  { id: "light", icon: "sun" },
  { id: "dark", icon: "moon" },
  { id: "system", icon: "monitor" },
];

/** After signing in again, come back to the phone screens. */
const loginUrl = (email?: string) => `/login?callbackUrl=${encodeURIComponent("/mobile")}${email ? `&email=${encodeURIComponent(email)}` : ""}`;

/**
 * The user's menu on the phone: who is signed in, switch to another account used on
 * this device (or add one), theme, language, desktop version and sign out.
 */
export default function AccountSheet({ onClose }: { onClose: () => void }) {
  const { data: session } = useSession();
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const [others, setOthers] = useState<KnownAccount[]>([]);
  const email = session?.user?.email ?? "";
  const name = session?.user?.name ?? null;

  useEffect(() => {
    if (!email) return;
    rememberAccount({ email, name });
    setOthers(readKnownAccounts().filter((a) => a.email.toLowerCase() !== email.toLowerCase()));
  }, [email, name]);

  const switchTo = (target?: string) => void clearDeviceData().finally(() => signOut({ callbackUrl: loginUrl(target) }));
  const row = "w-full flex items-center gap-3 px-4 min-h-12 py-2 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 text-left text-base text-slate-800 dark:text-slate-200 active:bg-slate-300/60 dark:active:bg-slate-700/70";
  const label = "text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2 px-1";

  return (
    <Sheet onClose={onClose}>
      <div className="space-y-6">
        {/* Signed in as */}
        <div className="flex items-center gap-4">
          <Avatar label={name ?? email} size="lg" />
          <div className="min-w-0">
            <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">{name ?? email}</p>
            {name && <p className="text-sm text-slate-600 dark:text-slate-400 truncate">{email}</p>}
          </div>
        </div>

        {/* Switch account */}
        <div>
          <p className={label}>{t("menu.switchAccount")}</p>
          <div className="space-y-2">
            {others.map((a) => (
              <div key={a.email} className="flex gap-2">
                <button onClick={() => switchTo(a.email)} className={`${row} flex-1 min-w-0`}>
                  <Avatar label={a.name ?? a.email} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate">{a.name ?? a.email}</span>
                    {a.name && <span className="block text-sm text-slate-600 dark:text-slate-400 truncate">{a.email}</span>}
                  </span>
                </button>
                <button onClick={() => { forgetAccount(a.email); setOthers((o) => o.filter((x) => x.email !== a.email)); }}
                  aria-label={t("menu.forget", { email: a.email })}
                  className="w-14 shrink-0 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-lg active:bg-red-50 dark:active:bg-red-950/50 active:text-red-600 dark:active:text-red-400"><Icon name="close" size={16} /></button>
              </div>
            ))}
            <button onClick={() => switchTo()} className={row}>
              <span className="w-10 h-10 rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-lg text-slate-600 dark:text-slate-400 shrink-0" aria-hidden>+</span>
              {t("menu.addAccount")}
            </button>
          </div>
        </div>

        {/* Theme */}
        <div>
          <p id="acct-theme" className={label}>{t("menu.theme")}</p>
          <div role="group" aria-labelledby="acct-theme" className="grid grid-cols-3 gap-2">
            {THEMES.map((th) => (
              <button key={th.id} onClick={() => setTheme(th.id)} aria-pressed={theme === th.id}
                className={`h-11 rounded-xl text-base font-semibold ${theme === th.id ? "bg-brand text-white" : "bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
                <Icon name={th.icon} /> {t(`theme.${th.id}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Language */}
        <div>
          <p id="acct-language" className={label}>{t("menu.language")}</p>
          <div role="group" aria-labelledby="acct-language" className="grid grid-cols-2 gap-2">
            {LOCALES.map((l) => (
              <button key={l} onClick={() => setLocale(l)} aria-pressed={locale === l}
                className={`h-11 rounded-xl text-base font-semibold ${locale === l ? "bg-brand text-white" : "bg-slate-200/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-300/70 dark:active:bg-slate-700"}`}>
                {LOCALE_NAMES[l]}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Link href="/settings?tab=account" onClick={onClose} className={row}>
            <span className="w-10 flex justify-center"><Icon name="user" size={20} /></span> {t("menu.profile")}
          </Link>
          <a href="/dashboard?view=desktop" onClick={onClose} className={row}>
            <span className="w-10 flex justify-center"><Icon name="monitor" size={20} /></span> {t("Desktop version")}
          </a>
        </div>

        <button onClick={() => void clearDeviceData().finally(() => signOut({ callbackUrl: loginUrl() }))}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-red-500/15 text-red-700 dark:text-red-400 text-lg font-semibold active:bg-red-500/25">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          {t("menu.signOut")}
        </button>
      </div>
    </Sheet>
  );
}
