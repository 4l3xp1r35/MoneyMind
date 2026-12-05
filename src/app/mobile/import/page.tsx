"use client";

import ImportPage from "@/app/transactions/import/page";

// Mobile entry point for the import flow — same wizard, no desktop sidebar.
export default function MobileImportPage() {
  return (
    <div
      className="mobile-shell min-h-screen bg-slate-50 dark:bg-slate-950"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ImportPage />
    </div>
  );
}
