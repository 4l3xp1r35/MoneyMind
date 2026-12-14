export default function ReportLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-white dark:bg-slate-950">
      {children}
    </div>
  );
}
