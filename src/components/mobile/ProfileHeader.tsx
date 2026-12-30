"use client";

import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { useWorkspace } from "@/components/workspace";
import AccountSheet from "@/components/mobile/AccountSheet";
import ModuleIcon from "@/components/layout/ModuleIcon";

/** Who is signed in (opens the account sheet) and, on the right, Settings. */
export default function ProfileHeader() {
  const { t } = useI18n();
  const { data: session } = useSession();
  const [accountOpen, setAccountOpen] = useState(false);
  const name = session?.user?.name ?? null;
  const email = session?.user?.email ?? "";
  const settings = useWorkspace().modules.find((m) => m.family === "system");
  const focusRing = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

  return (
    <div className="flex items-center gap-1 px-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
      <button onClick={() => setAccountOpen(true)} aria-haspopup="dialog"
        className={`flex-1 min-w-0 flex items-center gap-3 h-14 px-2 rounded-xl text-left active:bg-slate-200/70 dark:active:bg-slate-800 ${focusRing}`}>
        <span aria-hidden className="w-9 h-9 shrink-0 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 text-base font-semibold flex items-center justify-center uppercase">
          {(name ?? email).trim().charAt(0) || "?"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold truncate">{name ?? email}</span>
          {name && <span className="block text-sm text-slate-500 dark:text-slate-400 truncate">{email}</span>}
        </span>
      </button>
      {settings && (
        <Link href={settings.mobile.href} aria-label={t(settings.label)}
          className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5 text-slate-600 dark:text-slate-300 active:bg-slate-200/70 dark:active:bg-slate-800 ${focusRing}`}>
          <ModuleIcon id={settings.id} />
        </Link>
      )}
      {accountOpen && <AccountSheet onClose={() => setAccountOpen(false)} />}
    </div>
  );
}
