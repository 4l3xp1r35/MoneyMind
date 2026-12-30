"use client";

import Link from "next/link";
import { useI18n } from "@/components/I18nProvider";
import { useWorkspace } from "@/components/workspace";
import { MOBILE_NAV_PADDING } from "@/components/mobile/MobileNav";
import { useMobileShell } from "@/components/mobile/MobileShell";
import ProfileHeader from "@/components/mobile/ProfileHeader";
import ModuleIcon from "@/components/layout/ModuleIcon";
import { moduleHue } from "@/lib/modules";

/** Every module of the app, whatever the user keeps in the bottom bar. The one they came from is marked. */
export default function MorePage() {
  const { t } = useI18n();
  const { families } = useWorkspace();
  const shell = useMobileShell();

  return (
    <div className="mm-page min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      style={{ paddingTop: "calc(0.5rem + env(safe-area-inset-top))", paddingBottom: MOBILE_NAV_PADDING }}>
      <h1 className="sr-only">{t("More")}</h1>
      <ProfileHeader />
      <nav aria-label={t("Sections")} className="px-4 pt-4 space-y-5">
        {families.filter((f) => f.id !== "system").map((f) => (
          <section key={f.id}>
            <h2 className="px-1 pb-2 text-[13px] font-medium text-slate-500 dark:text-slate-400">{t(f.label ?? "General")}</h2>
            <ul className="grid grid-cols-2 gap-2">
              {f.modules.map((m) => {
                const active = shell?.lastModule === m.id;
                return (
                  <li key={m.id}>
                    <Link href={m.mobile.href} scroll={false} onClick={(e) => shell?.openModule(m, e)} aria-current={active || undefined}
                      className={`flex items-center gap-3 h-14 px-3.5 rounded-xl border bg-white dark:bg-slate-900 active:bg-slate-100 dark:active:bg-slate-800 focus-visible:outline-2 focus-visible:outline-brand ${active ? "border-slate-400 dark:border-slate-600" : "border-transparent"}`}>
                      <span aria-hidden className="shrink-0 [&>svg]:w-[22px] [&>svg]:h-[22px]" style={{ color: moduleHue(m.id) }}><ModuleIcon id={m.id} /></span>
                      <span className={`min-w-0 truncate text-[15px] ${active ? "font-semibold" : "font-medium text-slate-700 dark:text-slate-200"}`}>{t(m.label)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}
