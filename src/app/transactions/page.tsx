"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import TransactionModal, { TransactionFormData } from "@/components/transactions/TransactionModal";
import TransactionFilters, {
  defaultFilters,
  UNCATEGORIZED_FILTER,
  Filters,
  periodLabel,
  periodParams,
} from "@/components/transactions/TransactionFilters";
import TransactionList, { Transaction } from "@/components/transactions/TransactionList";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
interface Category {
  id: string;
  name: string;
  direction: "INCOME" | "EXPENSE" | "BOTH";
  archivedAt?: string | null;
}

interface Wallet {
  id: string;
  name: string;
  icon: string;
  isDefault: boolean;
}

interface ApiResponse {
  transactions: Transaction[];
  total: number;
  page: number;
  totalPages: number;
  summary: { income: number; expenses: number };
  /** Transactions still in the "Unknown" bucket (all time, every account) */
  uncategorizedCount?: number;
}

function fmt(n: number) {
  return formatMoney(n);
}

export default function TransactionsPage() {
  const { t } = useI18n();
  const [data, setData] = useState<ApiResponse | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [walletFilter, setWalletFilter] = useState("");
  const [filters, setFilters] = useState<Filters>(defaultFilters());
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editForm, setEditForm] = useState<TransactionFormData | null>(null);

  // Fetch categories, wallets + trigger recurring processor once on mount
  useEffect(() => {
    // Archived categories stay filterable (their transactions keep them)
    fetch("/api/category?archived=include").then((r) => r.json()).then((x) => setCategories(Array.isArray(x) ? x : [])).catch(() => {});
    fetch("/api/wallets").then((r) => r.json()).then((d) => setWallets(d.wallets ?? [])).catch(() => {});
    fetch("/api/transactions/process-recurring", { method: "POST" }).catch(() => {});
  }, []);

  /** Query params for the current filters (no paging) — also used by "delete matching". */
  const filterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.search) params.set("search", filters.search);
    if (filters.direction) params.set("direction", filters.direction);
    if (filters.categoryId === UNCATEGORIZED_FILTER) params.set("uncategorized", "true");
    else if (filters.categoryId) params.set("categoryId", filters.categoryId);
    for (const [k, v] of Object.entries(periodParams(filters))) params.set(k, v);
    if (walletFilter) params.set("walletId", walletFilter);
    return params;
  }, [filters, walletFilter]);

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    const params = filterParams();
    params.set("page", String(page));
    params.set("limit", "20");

    try {
      const res = await fetch(`/api/transactions?${params}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [filterParams, page]);

  // Re-fetch when filters or page change (debounce search)
  useEffect(() => {
    const id = setTimeout(fetchTransactions, filters.search ? 300 : 0);
    return () => clearTimeout(id);
  }, [fetchTransactions, filters.search]);

  /** The transactions still in "Unknown" (e.g. left there by an import), all time. */
  function showUncategorized() {
    setFilters({ ...defaultFilters(), categoryId: UNCATEGORIZED_FILTER, period: "all" });
    setPage(1);
  }

  // /transactions?uncategorized=1 (from the end of an import) opens that list
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("uncategorized")) showUncategorized();
  }, []);

  function handleFiltersChange(f: Filters) {
    setFilters(f);
    setPage(1);
  }

  function openAdd() {
    setEditForm(null);
    setModalOpen(true);
  }

  function openEdit(form: TransactionFormData) {
    setEditForm(form);
    setModalOpen(true);
  }

  const savings = (data?.summary.income ?? 0) - (data?.summary.expenses ?? 0);

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Transactions")}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {data ? t(data.total === 1 ? "{n} record · {period}" : "{n} records · {period}", { n: data.total, period: periodLabel(filters) }) : t("Loading…")}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {wallets.length > 1 && (
            <select
              aria-label={t("Account")}
              value={walletFilter}
              onChange={(e) => { setWalletFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            >
              <option value="">{t("All accounts")}</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.icon} {w.name}</option>
              ))}
            </select>
          )}
          <Link
            href="/transactions/import"
            className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
            {t("Import")}
          </Link>
          <button
            onClick={openAdd}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors shadow-sm"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t("Add Transaction")}
          </button>
        </div>
      </div>

      {/* Summary strip: bare figures on the canvas, Net is plain ink */}
      {data && (
        <dl className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 mb-6">
          <div className="pr-5">
            <dt className="text-sm text-slate-600 dark:text-slate-400">{t("Income")}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">{fmt(data.summary.income)}</dd>
          </div>
          <div className="px-5">
            <dt className="text-sm text-slate-600 dark:text-slate-400">{t("Expenses")}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400 mt-0.5">{fmt(data.summary.expenses)}</dd>
          </div>
          <div className="pl-5">
            <dt className="text-sm text-slate-600 dark:text-slate-400">{t("Net")}</dt>
            <dd className={`text-2xl font-semibold tabular-nums mt-0.5 ${savings >= 0 ? "text-slate-900 dark:text-slate-100" : "text-red-700 dark:text-red-400"}`}>{fmt(savings)}</dd>
          </div>
        </dl>
      )}

      {/* Imported but not categorized yet: they already count above; sorting them out is optional */}
      {!!data?.uncategorizedCount && filters.categoryId !== UNCATEGORIZED_FILTER && (
        <div className="mb-4 flex items-center justify-between gap-3 flex-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-4 py-2.5 text-sm">
          <span className="text-slate-600 dark:text-slate-300">
            {t(data.uncategorizedCount === 1 ? "{n} transaction still to categorize" : "{n} transactions still to categorize", { n: data.uncategorizedCount })}
          </span>
          <button onClick={showUncategorized} className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline">
            {t("Categorize now")} →
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="pb-4 mb-2 border-b border-slate-200 dark:border-slate-800">
        <TransactionFilters
          filters={filters}
          categories={categories}
          onChange={handleFiltersChange}
          onReset={() => { setFilters(defaultFilters()); setPage(1); }}
        />
      </div>

      {/* Table */}
      <div>
        <TransactionList
          transactions={data?.transactions ?? []}
          loading={loading}
          categories={categories}
          total={data?.total ?? 0}
          filterQuery={filterParams().toString()}
          onEdit={openEdit}
          onDeleted={fetchTransactions}
        />

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-sm">
            <span className="text-slate-500 dark:text-slate-400 text-xs">
              {t("Page {page} of {total}", { page: data.page, total: data.totalPages })}
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {t("Previous")}
              </button>
              <button
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                disabled={page >= data.totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {t("Next")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      <TransactionModal
        open={modalOpen}
        initial={editForm}
        onClose={() => setModalOpen(false)}
        onSaved={fetchTransactions}
      />
    </div>
  );
}
