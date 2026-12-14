import type { ReactNode } from "react";

/**
 * A titled region of a page: hairline above, title (and optional one-line description) on the left,
 * an optional control on the right (a segmented toggle, a count, a link). No card, no fill.
 * Domain-free: dashboards of any workspace, module overviews and detail pages all use it.
 */
export default function Panel({ title, description, aside, className = "", children }: {
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`border-t border-slate-200 dark:border-slate-800 pt-5 pb-2 ${className}`}>
      <header className="flex items-center justify-between gap-2 mb-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** The space a Panel will take while its data loads: the hairline only, so the page doesn't jump. */
export function PanelPlaceholder({ className = "h-64" }: { className?: string }) {
  return <div aria-hidden className={`border-t border-slate-200 dark:border-slate-800 pt-5 ${className}`} />;
}
