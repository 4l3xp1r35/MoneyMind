"use client";

import { SessionProvider } from "next-auth/react";
import { I18nProvider } from "@/components/I18nProvider";
import { NavBarProvider } from "@/components/NavBarProvider";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import type { Locale } from "@/lib/i18n/dictionaries";
import { useSystemThemeSync } from "@/components/useTheme";

export default function Providers({ children, locale, navBar }: { children: React.ReactNode; locale: Locale; navBar?: string }) {
  useSystemThemeSync();
  return (
    <SessionProvider>
      <I18nProvider initialLocale={locale}>
        <ConfirmProvider><NavBarProvider initial={navBar}>{children}</NavBarProvider></ConfirmProvider>
      </I18nProvider>
    </SessionProvider>
  );
}
