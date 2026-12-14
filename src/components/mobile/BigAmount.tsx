import { formatMoney } from "@/lib/money";

/** The balance at display size; the cents (and a trailing currency sign) step down so the euros lead. */
export default function BigAmount({ value }: { value: number }) {
  const text = formatMoney(value);
  const m = text.match(/^(.*\d)([.,]\d{2}\D*)$/);
  return (
    <p className={`mt-0.5 text-[44px] leading-[1.05] font-semibold tracking-[-0.04em] tabular-nums whitespace-nowrap ${value < 0 ? "text-red-700 dark:text-red-400" : "text-slate-900 dark:text-white"}`}>
      {m ? <>{m[1]}<span className="text-[22px] tracking-[-0.02em] font-semibold text-slate-600 dark:text-slate-400">{m[2]}</span></> : text}
    </p>
  );
}
