"use client";

import Link from "next/link";
import { useI18n } from "@/components/I18nProvider";
import ModuleIcon from "@/components/layout/ModuleIcon";
import { moduleHue, type ModuleDef } from "@/lib/modules";

const TAB = "flex-1 basis-0 min-w-0 h-14 flex flex-col items-center justify-center gap-0.5 rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

function TabFace({ icon, label, active, hue }: { icon: React.ReactNode; label: string; active: boolean; hue?: string }) {
  return (
    <>
      <span aria-hidden style={active && hue ? { color: hue } : undefined}
        className={`w-12 h-7 rounded-full flex items-center justify-center transition-colors duration-150 [&>svg]:w-[22px] [&>svg]:h-[22px] ${active ? "bg-slate-200/80 dark:bg-white/[0.08] text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}`}>
        {icon}
      </span>
      {/* rem sizes: the phone type scale enlarges text-[11px] */}
      <span className={`max-w-full truncate text-[0.6875rem] leading-4 font-medium tracking-tight ${active ? "text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-400"}`}>{label}</span>
    </>
  );
}

const MoreGlyph = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.75" /><circle cx="12" cy="12" r="1.75" /><circle cx="19" cy="12" r="1.75" /></svg>
);

/**
 * The tabs of the bottom bar: two modules, "+", one module, More.
 * `add: null` (a screen with nothing to create) leaves the "+" out and the others spread evenly.
 * Without `onModule` it is an inert picture of the bar (the preview in Settings).
 */
export default function BottomBar({ items, activeId, add, addOpen = false, onModule }: {
  items: ModuleDef[];
  /** Module id, or "more". */
  activeId: string | null;
  /** What "+" does here; without `run` the screen is still getting ready. */
  add?: { label: string; run?: () => void } | null;
  addOpen?: boolean;
  onModule?: (m: ModuleDef, e: React.MouseEvent) => void;
}) {
  const { t } = useI18n();
  const live = !!onModule;

  const tab = (m: ModuleDef) => {
    const active = m.id === activeId;
    const face = <TabFace icon={<ModuleIcon id={m.id} />} label={t(m.label)} active={active} hue={moduleHue(m.id)} />;
    return live
      ? <Link key={m.id} href={m.mobile.href} scroll={false} onClick={(e) => onModule?.(m, e)} aria-current={active ? "page" : undefined} className={TAB}>{face}</Link>
      : <span key={m.id} className={TAB}>{face}</span>;
  };

  const plus = (
    <span aria-hidden className="w-12 h-12 rounded-2xl bg-brand text-white flex items-center justify-center">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"
        className={`transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${addOpen ? "rotate-45" : ""}`}><path d="M12 5v14M5 12h14" /></svg>
    </span>
  );
  const more = <TabFace icon={MoreGlyph} label={t("More")} active={activeId === "more"} />;

  return (
    <div className="flex items-center px-1 max-w-lg mx-auto">
      {items.slice(0, 2).map(tab)}
      {!live ? <span className={TAB}>{plus}</span> : add && (
        <button type="button" onClick={add.run} aria-disabled={!add.run || undefined} aria-haspopup="dialog" aria-expanded={addOpen}
          aria-label={addOpen ? t("Close") : add.label} className={`${TAB} mm-press`}>{plus}</button>
      )}
      {items.slice(2).map(tab)}
      {live
        ? <Link href="/mobile/more" scroll={false} aria-current={activeId === "more" ? "page" : undefined} className={TAB}>{more}</Link>
        : <span className={TAB}>{more}</span>}
    </div>
  );
}
