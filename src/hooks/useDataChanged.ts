"use client";

import { useEffect, useRef } from "react";

const EVENT = "mm:data-changed";

/** Tells the open screen that an entry was added from outside it (the bar's "+"). */
export const notifyDataChanged = () => window.dispatchEvent(new Event(EVENT));

/** Runs `reload` when an entry was added from the bar's "+" while this screen is open. */
export function useDataChanged(reload: () => void) {
  const latest = useRef(reload);
  useEffect(() => { latest.current = reload; });
  useEffect(() => {
    const run = () => latest.current();
    window.addEventListener(EVENT, run);
    return () => window.removeEventListener(EVENT, run);
  }, []);
}
