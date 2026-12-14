"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import CategoriesStep from "./CategoriesStep";
import AccountsStep from "./AccountsStep";
import ImportStep from "./ImportStep";
import { useI18n } from "@/components/I18nProvider";
import type { MessageKey } from "@/lib/i18n/dictionaries";

type Step = "categories" | "accounts" | "import";
const STEPS: { id: Step; label: MessageKey }[] = [
  { id: "categories", label: "onb.step.categories" },
  { id: "accounts", label: "onb.step.accounts" },
  { id: "import", label: "onb.step.import" },
];

export default function OnboardingWizard({
  initialStep, restart = false, existingCategories = [], existingAccounts = [],
}: {
  initialStep: Exclude<Step, "import">;
  restart?: boolean;
  existingCategories?: { name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }[];
  existingAccounts?: { name: string; icon: string }[];
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [step, setStep] = useState<Step>(initialStep);
  const current = STEPS.findIndex((s) => s.id === step);

  function goTo(path: string) {
    router.replace(path);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <div className="w-10 h-10 mx-auto mb-3 rounded-xl bg-emerald-700 flex items-center justify-center text-white font-semibold shadow-md">M</div>
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{restart ? t("onb.setup") : t("onb.welcome")}</h1>
        <ol className="flex items-center justify-center gap-3 mt-3 text-xs">
          {STEPS.map((s, i) => (
            <li key={s.id} className={`flex items-center gap-1.5 ${i <= current ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500"}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center font-semibold ${i <= current ? "bg-emerald-700 text-white" : "bg-slate-200 dark:bg-slate-800"}`}>{i + 1}</span>
              {t(s.label)}
              {i < STEPS.length - 1 && <span className="text-slate-300 dark:text-slate-400 ml-1.5">—</span>}
            </li>
          ))}
        </ol>
      </div>

      {step === "categories" && <CategoriesStep existing={existingCategories} onDone={() => setStep("accounts")} />}
      {step === "accounts" && <AccountsStep existing={existingAccounts} onDone={() => setStep("import")} />}
      {step === "import" && (
        <ImportStep onImport={() => goTo("/transactions/import")} onSkip={() => goTo("/")} />
      )}

      {restart && (
        <div className="text-center">
          <button type="button" onClick={() => goTo("/settings?tab=setup")} className="text-xs text-slate-500 dark:text-slate-400 hover:underline">
            {t("onb.exit")}
          </button>
        </div>
      )}
    </div>
  );
}
