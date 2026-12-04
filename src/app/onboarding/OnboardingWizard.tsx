"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import CategoriesStep from "./CategoriesStep";
import AccountsStep from "./AccountsStep";
import ImportStep from "./ImportStep";

type Step = "categories" | "accounts" | "import";
const STEPS: { id: Step; label: string }[] = [
  { id: "categories", label: "Categories" },
  { id: "accounts", label: "Accounts" },
  { id: "import", label: "Import" },
];

export default function OnboardingWizard({ initialStep }: { initialStep: Exclude<Step, "import"> }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(initialStep);
  const current = STEPS.findIndex((s) => s.id === step);

  function goTo(path: string) {
    router.replace(path);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <div className="w-10 h-10 mx-auto mb-3 rounded-xl bg-emerald-500 flex items-center justify-center text-white font-bold shadow-md">M</div>
        <h1 className="text-2xl font-semibold text-slate-800 dark:text-slate-100">Welcome to MoneyMind</h1>
        <ol className="flex items-center justify-center gap-3 mt-3 text-xs">
          {STEPS.map((s, i) => (
            <li key={s.id} className={`flex items-center gap-1.5 ${i <= current ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center font-semibold ${i <= current ? "bg-emerald-500 text-white" : "bg-slate-200 dark:bg-slate-800"}`}>{i + 1}</span>
              {s.label}
              {i < STEPS.length - 1 && <span className="text-slate-300 dark:text-slate-700 ml-1.5">—</span>}
            </li>
          ))}
        </ol>
      </div>

      {step === "categories" && <CategoriesStep onDone={() => setStep("accounts")} />}
      {step === "accounts" && <AccountsStep onDone={() => setStep("import")} />}
      {step === "import" && (
        <ImportStep onImport={() => goTo("/transactions/import")} onSkip={() => goTo("/dashboard")} />
      )}
    </div>
  );
}
