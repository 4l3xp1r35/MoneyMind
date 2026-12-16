/**
 * Colour of a transaction amount, the same everywhere a transaction is listed:
 * money in green, money out red, transfers between own accounts neutral grey.
 */
export function amountTone(direction: string, isTransfer = false): string {
  if (isTransfer) return "text-slate-500 dark:text-slate-400";
  return direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400";
}
