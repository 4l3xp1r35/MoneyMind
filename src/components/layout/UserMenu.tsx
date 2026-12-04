"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { useTheme } from "@/components/useTheme";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/dictionaries";
import { forgetAccount, readKnownAccounts, rememberAccount, type KnownAccount } from "@/lib/knownAccounts";
import type { ThemePreference } from "@/lib/theme";

function Avatar({ label, small = false }: { label: string; small?: boolean }) {
  return (
    <span className={`${small ? "w-6 h-6 text-[10px]" : "w-8 h-8 text-xs"} shrink-0 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold flex items-center justify-center uppercase`}>
      {label.trim().charAt(0) || "?"}
    </span>
  );
}

const THEMES: { id: ThemePreference; icon: string }[] = [
  { id: "light", icon: "☀️" },
  { id: "dark", icon: "🌙" },
  { id: "system", icon: "💻" },
];

export default function UserMenu() {
  const { data: session } = useSession();
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [others, setOthers] = useState<KnownAccount[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  const email = session?.user?.email ?? "";
  const name = session?.user?.name ?? null;

  // Remember this account on the device for quick switching
  useEffect(() => {
    if (!email) return;
    rememberAccount({ email, name });
    setOthers(readKnownAccounts().filter((a) => a.email.toLowerCase() !== email.toLowerCase()));
  }, [email, name]);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  if (!session?.user) return null;

  const switchTo = (target?: string) =>
    signOut({ callbackUrl: target ? `/login?email=${encodeURIComponent(target)}` : "/login" });

  const itemCls = "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-700/60 hover:text-white transition-colors text-left";

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("menu.open")}
        className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-left transition-colors ${open ? "bg-slate-800" : "hover:bg-slate-800"}`}
      >
        <Avatar label={name ?? email} />
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-medium text-slate-200 truncate">{name ?? email}</span>
          <span className="block text-xs text-slate-500 truncate">{email}</span>
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}>
          <polyline points="18 15 12 9 6 15" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute bottom-full left-0 right-0 mb-2 z-50 rounded-xl border border-slate-700 bg-slate-800 shadow-xl p-1.5 space-y-1">
          <Link href="/settings?tab=account" onClick={() => setOpen(false)} className={itemCls} role="menuitem">
            <span aria-hidden>👤</span> {t("menu.profile")}
          </Link>

          {/* Theme */}
          <div className="px-3 pt-2 pb-1">
            <p className="text-[11px] uppercase tracking-wider text-slate-500 mb-1.5">{t("menu.theme")}</p>
            <div className="grid grid-cols-3 gap-1 bg-slate-900/60 rounded-lg p-0.5">
              {THEMES.map((th) => (
                <button key={th.id} onClick={() => setTheme(th.id)} title={t(`theme.${th.id}`)}
                  className={`py-1.5 rounded-md text-xs transition-colors ${theme === th.id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}>
                  <span aria-hidden>{th.icon}</span> <span className="sr-only sm:not-sr-only">{t(`theme.${th.id}`)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Language */}
          <div className="px-3 pt-1 pb-2">
            <p className="text-[11px] uppercase tracking-wider text-slate-500 mb-1.5">{t("menu.language")}</p>
            <div className="grid grid-cols-2 gap-1 bg-slate-900/60 rounded-lg p-0.5">
              {LOCALES.map((l) => (
                <button key={l} onClick={() => setLocale(l)}
                  className={`py-1.5 rounded-md text-xs transition-colors ${locale === l ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}>
                  {LOCALE_NAMES[l]}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-700 pt-1">
            <p className="px-3 pt-1.5 pb-1 text-[11px] uppercase tracking-wider text-slate-500">{t("menu.switchAccount")}</p>
            {others.map((a) => (
              <div key={a.email} className="group flex items-center">
                <button onClick={() => switchTo(a.email)} className={itemCls} role="menuitem">
                  <Avatar label={a.name ?? a.email} small />
                  <span className="min-w-0">
                    <span className="block text-xs truncate">{a.name ?? a.email}</span>
                    {a.name && <span className="block text-[11px] text-slate-500 truncate">{a.email}</span>}
                  </span>
                </button>
                <button
                  onClick={() => { forgetAccount(a.email); setOthers((o) => o.filter((x) => x.email !== a.email)); }}
                  title={t("menu.forget", { email: a.email })}
                  aria-label={t("menu.forget", { email: a.email })}
                  className="px-2 text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  ✕
                </button>
              </div>
            ))}
            <button onClick={() => switchTo()} className={itemCls} role="menuitem">
              <span className="w-6 h-6 rounded-full border border-dashed border-slate-500 flex items-center justify-center text-slate-400" aria-hidden>+</span>
              {t("menu.addAccount")}
            </button>
          </div>

          <div className="border-t border-slate-700 pt-1">
            <button onClick={() => signOut({ callbackUrl: "/login" })} className={itemCls} role="menuitem">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              {t("menu.signOut")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
