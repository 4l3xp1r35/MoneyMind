import BrandMark from "@/components/layout/BrandMark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <BrandMark size={32} />
          <span className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            MoneyMind
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}
