"use client";

import { SessionProvider } from "next-auth/react";
import { I18nProvider } from "@/components/I18nProvider";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import type { Locale } from "@/lib/i18n/dictionaries";
import { useSystemThemeSync } from "@/components/useTheme";

export default function Providers({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  useSystemThemeSync();
  return (
    <SessionProvider>
      <I18nProvider initialLocale={locale}>
        <ConfirmProvider>{children}</ConfirmProvider>
      </I18nProvider>
    </SessionProvider>
  );
}
