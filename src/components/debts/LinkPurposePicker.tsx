"use client";

import { useI18n } from "@/components/I18nProvider";
import { balanceAfterLink, type DebtKind, type DebtSummary, type LinkPurpose } from "@/lib/debts";
import { formatMoney } from "@/lib/money";

/** Wording of the counting purposes depends on who owes whom. */
function countLabels(kind: DebtKind) {
  return kind === "I_OWE"
    ? { INCREASE: "I borrowed more", DECREASE: "I paid" }
    : { INCREASE: "I lent more", DECREASE: "I received" };
}

/**
 * What a transaction linked to an existing debt does: proof only, replace the starting amount, add or pay down.
 * Nothing is preselected, so the balance never changes without the user choosing how (F03).
 * Each option says what the balance becomes, for this transaction alone.
 */
export default function LinkPurposePicker({ id, debt, amount, value, onChange, large }: {
  id: string;
  debt: Pick<DebtSummary, "kind" | "remaining" | "initialAmount">;
  /** Part of the transaction that would count toward the debt */
  amount: number;
  value: LinkPurpose | null;
  onChange: (p: LinkPurpose) => void;
  large?: boolean;
}) {
  const { t } = useI18n();
  const l = countLabels(debt.kind);
  const after = (purpose: LinkPurpose) => formatMoney(balanceAfterLink(debt, [{ purpose, amount }]));

  const options: { purpose: LinkPurpose; icon: string; title: string; hint: string }[] = [
    { purpose: "EVIDENCE", icon: "📎", title: t("Link as proof"), hint: t("The debt stays at {amount}.", { amount: formatMoney(debt.remaining) }) },
    ...(debt.initialAmount > 0 ? [{
      purpose: "REPLACE" as const, icon: "⇄", title: t("Replace the starting amount"),
      hint: t("The starting {initial} is replaced by this transaction: the debt becomes {amount}.", { initial: formatMoney(debt.initialAmount), amount: after("REPLACE") }),
    }] : []),
    { purpose: "INCREASE", icon: "↑", title: `${t(l.INCREASE)} · ${t("add to the debt")}`, hint: t("The debt becomes {amount}.", { amount: after("INCREASE") }) },
    { purpose: "DECREASE", icon: "↓", title: `${t(l.DECREASE)} · ${t("pays down the debt")}`, hint: t("The debt becomes {amount}.", { amount: after("DECREASE") }) },
  ];

  const titleCls = large ? "text-base" : "text-sm";
  const hintCls = large ? "text-sm" : "text-xs";
  return (
    <fieldset className="space-y-1.5">
      <legend className={`${hintCls} font-medium mb-1 ${value ? "text-slate-500 dark:text-slate-400" : "text-amber-700 dark:text-amber-400"}`}>
        {t("What does this transaction do to the debt?")}
      </legend>
      {options.map((o) => {
        const checked = value === o.purpose;
        return (
          <label key={o.purpose}
            className={`flex items-start gap-3 rounded-xl border cursor-pointer ${large ? "px-3 py-3" : "px-3 py-2"} ${checked
              ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-500"
              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
            <input type="radio" name={id} value={o.purpose} checked={checked} onChange={() => onChange(o.purpose)}
              className={`${large ? "w-5 h-5" : "w-4 h-4"} mt-0.5 accent-emerald-600 shrink-0`} />
            <span className="min-w-0">
              <span className={`block ${titleCls} font-medium text-slate-800 dark:text-slate-100`}><span aria-hidden className="mr-1">{o.icon}</span>{o.title}</span>
              <span className={`block ${hintCls} tabular-nums text-slate-500 dark:text-slate-400`}>{o.hint}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
