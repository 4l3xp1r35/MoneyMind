"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/I18nProvider";
import { flushOutbox } from "@/lib/outbox";

/** Sends entries saved offline as soon as a connection is available, on any mobile screen. */
export default function OutboxSync() {
  const { t } = useI18n();
  useEffect(() => {
    const send = () => { void flushOutbox({ refused: t("The server didn't accept this entry. Its account or category may have been deleted.") }); };
    send();
    window.addEventListener("online", send);
    const onVisible = () => { if (document.visibilityState === "visible") send(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener("online", send); document.removeEventListener("visibilitychange", onVisible); };
  }, [t]);
  return null;
}
