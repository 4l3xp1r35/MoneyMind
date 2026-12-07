"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { flushOutbox } from "@/lib/outbox";

/**
 * On every mobile screen: registers the service worker (the app opens without a connection) and
 * sends this user's entries saved offline as soon as a connection is available.
 */
export default function OutboxSync() {
  const { t } = useI18n();
  const { data: session } = useSession();
  const userId = session?.user?.id;

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => { /* unsupported or blocked: the app simply needs a connection */ });
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const send = () => { void flushOutbox({ refused: t("The server didn't accept this entry. Its account or category may have been deleted.") }, userId); };
    send();
    window.addEventListener("online", send);
    const onVisible = () => { if (document.visibilityState === "visible") send(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener("online", send); document.removeEventListener("visibilitychange", onVisible); };
  }, [t, userId]);
  return null;
}
