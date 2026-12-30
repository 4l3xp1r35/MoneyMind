"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useI18n } from "@/components/I18nProvider";
import { useNavBar } from "@/components/NavBarProvider";
import BottomBar from "@/components/mobile/BottomBar";
import { AddActionsProvider, useAddActionsHost, type AddAction } from "@/components/mobile/AddActions";
import { QuickMenu, QuickTransfer, TRANSACTION_ACTIONS } from "@/components/mobile/QuickAdd";
import { moduleForPath, type ModuleDef } from "@/lib/modules";
import { routeHasAdd } from "@/lib/navBar";

type AddHandler = (direction: "EXPENSE" | "INCOME") => void;
interface Shell {
  /** Where a screen's own actions go: a row on top of the tabs (see <MobileNav>). */
  slot: HTMLElement | null;
  setAddHandler: (fn: AddHandler | null) => void;
  /** Goes to a module as it was left (open item, scroll position). */
  openModule: (m: ModuleDef, e: React.MouseEvent) => void;
  /** The module last on screen, for the highlight in More. */
  lastModule: string | null;
}
const ShellContext = createContext<Shell | null>(null);
export const useMobileShell = () => useContext(ShellContext);

/** The transactions list opens its own entry sheet for the bar's "+" (its month, account and undo). */
export function useQuickAddHandler(fn: AddHandler) {
  const set = useMobileShell()?.setAddHandler;
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => {
    if (!set) return;
    set((d) => latest.current(d));
    return () => set(null);
  }, [set]);
}

/** Step-by-step screens with their own way out: no bar. */
const isFocused = (p: string) => p.startsWith("/mobile/import") || p.startsWith("/mobile/vehicles/manage");

/** Scrolls to `y` once the page is tall enough (its data may still be loading); any touch cancels it. */
function restoreScroll(y: number): () => void {
  window.scrollTo(0, 0);
  if (y <= 0) return () => {};
  const until = performance.now() + 4000;
  let frame = 0;
  const events = ["touchstart", "wheel", "keydown"] as const;
  const stop = () => { cancelAnimationFrame(frame); events.forEach((e) => window.removeEventListener(e, stop)); };
  const step = () => {
    if (document.documentElement.scrollHeight - window.innerHeight >= y) { window.scrollTo(0, y); stop(); return; }
    if (performance.now() > until) { stop(); return; }
    frame = requestAnimationFrame(step);
  };
  events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
  step();
  return stop;
}

/** Frame of every phone screen: the permanent bottom bar, its "+" and what each module looked like when it was left. */
export default function MobileShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const { status } = useSession();
  const { items } = useNavBar();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const closeMenu = useRef<(() => void) | null>(null);
  const addHandler = useRef<AddHandler | null>(null);
  const setAddHandler = useCallback((fn: AddHandler | null) => { addHandler.current = fn; }, []);

  const current = moduleForPath(pathname)?.id ?? null;
  const [lastModule, setLastModule] = useState<string | null>(current);
  useEffect(() => { if (current) setLastModule(current); }, [current]);
  useEffect(() => { setMenuOpen(false); setTransfer(false); }, [pathname]);
  const visible = !isFocused(pathname) && status !== "unauthenticated";

  // ── Each module as it was left ──
  const places = useRef(new Map<string, { url: string; y: number }>());
  const target = useRef<number | null>(null);
  useEffect(() => {
    // Any link out of a screen: note where it was (capture: before the navigation starts)
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.("a[href]") || isFocused(window.location.pathname)) return;
      const m = moduleForPath(window.location.pathname);
      if (m) places.current.set(m.id, { url: window.location.pathname + window.location.search, y: window.scrollY });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  useLayoutEffect(() => {
    const y = target.current;
    target.current = null;
    if (y !== null) return restoreScroll(y);
    if (pathname === "/mobile/more") window.scrollTo(0, 0);
  }, [pathname]);

  const openModule = useCallback((m: ModuleDef, e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const root = m.mobile.href;
    if (moduleForPath(window.location.pathname)?.id === m.id) {
      // Already there: back to the module's first screen, or to the top of it
      if (window.location.pathname !== root) router.push(root);
      else if (window.location.search) {
        // Screens with ?v= / ?list= follow the address on popstate
        window.history.pushState(null, "", root);
        window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
        window.scrollTo(0, 0);
      } else {
        window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      return;
    }
    const place = places.current.get(m.id);
    target.current = place?.y ?? 0;
    router.push(place?.url ?? root, { scroll: false });
  }, [router]);

  // ── Bar height, so screens end above it whatever row it shows ──
  const nav = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const el = nav.current;
    if (!visible || !el) return;
    const measure = () => {
      root.style.setProperty("--mm-nav-h", `${el.offsetHeight}px`);
      root.style.setProperty("--mm-tabs-h", `${tabs.current?.offsetHeight ?? 0}px`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => { ro.disconnect(); root.style.removeProperty("--mm-nav-h"); root.style.removeProperty("--mm-tabs-h"); };
  }, [visible]);

  // On-screen keyboard (it resizes the page): only the screen's own row, like the lists' quick add, stays above it
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    let width = window.innerWidth, tallest = window.innerHeight;
    const onResize = () => {
      if (window.innerWidth !== width) { width = window.innerWidth; tallest = window.innerHeight; }
      tallest = Math.max(tallest, window.innerHeight);
      const typing = !!document.activeElement?.matches("input, textarea");
      setKeyboard(typing && window.innerHeight < tallest - 150);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // ── The "+": what the screen on show can create ──
  const { register, actions: registered } = useAddActionsHost(pathname);
  const actions: AddAction[] | null = pathname !== "/mobile" ? registered : TRANSACTION_ACTIONS.map((a) => ({
    ...a, label: t(a.label),
    run: () => (a.id === "TRANSFER" ? setTransfer(true) : addHandler.current?.(a.id)),
  }));
  const several = (actions?.length ?? 0) > 1;
  const showMenu = menuOpen && several;
  useEffect(() => { if (!several) setMenuOpen(false); }, [several]);
  const add = actions === null
    ? (routeHasAdd(pathname) ? { label: t("Add") } : null)
    : actions.length === 0 ? null
    : {
        label: several ? t("Quick add") : actions[0].label,
        run: !several ? actions[0].run : () => (showMenu ? closeMenu.current?.() : setMenuOpen(true)),
      };

  // A module that isn't in the bar is reached through More
  const activeId = current && items.some((m) => m.id === current) ? current : "more";
  const shell = useMemo<Shell>(() => ({ slot, setAddHandler, openModule, lastModule }), [slot, setAddHandler, openModule, lastModule]);

  return (
    <ShellContext.Provider value={shell}>
      <AddActionsProvider value={register}>{children}</AddActionsProvider>
      {visible && (
        <>
          <nav ref={nav} aria-label={t("Menu")}
            className="fixed bottom-0 left-0 right-0 z-30 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800">
            {/* The screen's own actions */}
            <div ref={setSlot} data-slot="actions" className="flex gap-2 px-4 pt-2.5 empty:hidden" />
            <div ref={tabs} className={keyboard ? "invisible h-2.5 overflow-hidden" : "pt-1"}
              style={keyboard ? undefined : { paddingBottom: "calc(0.25rem + env(safe-area-inset-bottom))" }}>
              <BottomBar items={items} activeId={activeId} add={add} addOpen={showMenu} onModule={openModule} />
            </div>
          </nav>
          {showMenu && <QuickMenu actions={actions!} closeRef={closeMenu} onClose={() => setMenuOpen(false)} />}
          <QuickTransfer open={transfer} onClose={() => setTransfer(false)} />
        </>
      )}
    </ShellContext.Provider>
  );
}
