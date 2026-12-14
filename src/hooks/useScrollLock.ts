"use client";

import { useEffect } from "react";

let locks = 0;
let saved = "";

/**
 * Keeps the page behind an open sheet or dialog from scrolling. Counted, so nested sheets
 * (a category sheet over a transaction sheet) release the page only when the last one closes.
 */
export function useScrollLock() {
  useEffect(() => {
    if (locks++ === 0) { saved = document.body.style.overflow; document.body.style.overflow = "hidden"; }
    return () => { if (--locks === 0) document.body.style.overflow = saved; };
  }, []);
}
