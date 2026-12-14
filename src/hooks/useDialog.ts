"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open dialogs, innermost last: only the top one reacts to Escape and Tab. */
const stack: symbol[] = [];

// ── The phone's Back button closes the top dialog ─────────────────────────────
// Each open dialog adds one history entry (same URL, Next's own state kept), so Back pops
// that entry instead of leaving the screen. Closing a dialog any other way removes its entry
// again with history.back(); those programmatic pops are counted and ignored below.

interface Entry { id: symbol; marker: string; pushed: boolean; popped: boolean; navigated: boolean; close: () => void }
const entries: Entry[] = [];
let pendingBacks = 0;
const waiting: (() => void)[] = [];
let listening = false;

function onPopState() {
  if (pendingBacks > 0) {
    pendingBacks--;
    if (pendingBacks === 0) waiting.splice(0).forEach((fn) => fn());
    return;
  }
  // A real Back: close the innermost dialog whose entry is no longer the current one
  const current = (window.history.state as { mmDialog?: string } | null)?.mmDialog;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (!e.pushed || e.popped) continue;
    if (e.marker === current) return;
    e.popped = true;
    e.close();
    return;
  }
}

function pushEntry(e: Entry) {
  const run = () => {
    if (!entries.includes(e)) return; // closed before its entry was added
    try {
      window.history.pushState({ ...(window.history.state ?? {}), mmDialog: e.marker }, "");
      e.pushed = true;
    } catch { /* history unavailable: Back keeps its default behaviour */ }
  };
  // Wait for earlier dialogs' entries to be removed first, so Back never pops the wrong one
  if (pendingBacks > 0) waiting.push(run); else setTimeout(run, 0);
}

function removeEntry(e: Entry) {
  const i = entries.indexOf(e);
  if (i >= 0) entries.splice(i, 1);
  // Still on its own entry (closed by a button, Escape, a tap outside): step back off it.
  // Not when a link inside the dialog started a navigation, which would otherwise be undone.
  const current = (window.history.state as { mmDialog?: string } | null)?.mmDialog;
  if (e.pushed && !e.popped && !e.navigated && current === e.marker) {
    pendingBacks++;
    window.history.back();
  }
}

/**
 * Makes a sheet behave as a modal dialog for keyboards, screen readers and the phone's Back button:
 * focus moves inside (unless something inside already took it, e.g. autoFocus),
 * Tab cycles within it, Escape or Back closes it, and focus returns to what opened it.
 * Put the returned ref on the dialog element, together with tabIndex={-1}.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const id = Symbol("dialog");
    stack.push(id);
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const el = ref.current;
    // Focus moves inside: the dialog itself when it is focusable (tabIndex={-1}), else its first control
    const focusInside = () => {
      if (!el) return;
      if (el.hasAttribute("tabindex")) { el.focus({ preventScroll: true }); return; }
      el.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    };
    if (el && !el.contains(document.activeElement)) focusInside();

    if (!listening) { window.addEventListener("popstate", onPopState); listening = true; }
    const entry: Entry = { id, marker: Math.random().toString(36).slice(2), pushed: false, popped: false, navigated: false, close: () => closeRef.current() };
    entries.push(entry);
    pushEntry(entry);

    // A link inside the dialog that leaves the page: keep its navigation, don't step back
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (a && a.origin === window.location.origin && a.pathname !== window.location.pathname) entry.navigated = true;
    };
    el?.addEventListener("click", onClick, true);

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === "Escape") { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (items.length === 0) { e.preventDefault(); el.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (!el.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
      if (e.shiftKey && (active === first || active === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      el?.removeEventListener("click", onClick, true);
      removeEntry(entry);
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, []);

  return ref;
}
