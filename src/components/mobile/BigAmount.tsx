import { formatMoney } from "@/lib/money";

/**
 * The balance at display size; the cents (and a trailing currency sign) step down so the euros lead.
 * Long amounts (millions and up) step the size down so the whole figure always fits a 320px screen.
 */
export default function BigAmount({ value }: { value: number }) {
  const text = formatMoney(value);
  const m = text.match(/^(.*\d)([.,]\d{2}\D*)$/);
  const size = Math.max(26, Math.min(44, 44 - (text.length - 10) * 3.5));
  return (
    <p style={{ fontSize: size }} className={`mt-0.5 leading-[1.05] font-semibold tracking-[-0.04em] tabular-nums whitespace-nowrap ${value < 0 ? "text-red-700 dark:text-red-400" : "text-slate-900 dark:text-white"}`}>
      {m ? <>{m[1]}<span style={{ fontSize: Math.round(size / 2) }} className="tracking-[-0.02em] font-semibold text-slate-600 dark:text-slate-400">{m[2]}</span></> : text}
    </p>
  );
}
