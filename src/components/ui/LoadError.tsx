"use client";

import { useI18n } from "@/components/I18nProvider";

/**
 * What a screen shows when its data couldn't be loaded: what failed, that nothing was lost,
 * and a way to try again. Offline gets its own wording (it resolves on its own once reconnected).
 */
export default function LoadError({ title, offline, onRetry }: { title: string; offline?: boolean; onRetry: () => void }) {
  const { t } = useI18n();
  const isOffline = offline ?? (typeof navigator !== "undefined" && !navigator.onLine);
  return (
    <div role="alert" className="text-center py-16 px-4">
      <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{isOffline ? t("You're offline") : title}</p>
      <p className="text-base text-slate-600 dark:text-slate-400 mt-1">
        {isOffline ? t("They'll load as soon as you reconnect.") : t("Your data is safe. This is a connection or server problem.")}
      </p>
      <button type="button" onClick={onRetry}
        className="mt-5 min-h-11 px-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-base font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200/60 dark:active:bg-slate-800">
        {t("Try again")}
      </button>
    </div>
  );
}
