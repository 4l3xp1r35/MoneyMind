"use client";
// TEMPORARY audit harness (synthetic data, no auth). Delete after the audit.
import { SessionProvider } from "next-auth/react";

const W = [
  { id: "w1", name: "Main account", icon: "🏦", color: "#64748b", isDefault: true, balance: 3482.17 },
  { id: "w2", name: "Savings", icon: "💶", color: "#10b981", isDefault: false, balance: 12850 },
  { id: "w3", name: "Revolut", icon: "💳", color: "#6366f1", isDefault: false, balance: -42.3 },
];
const tx = (id: string, d: string, amount: number, direction: "INCOME" | "EXPENSE", description: string | null, cat: string, extra = {}) =>
  ({ id, amount, direction, description, occurredAt: `${d}T12:00:00.000Z`, category: { id: cat, name: cat }, wallet: W[0], _count: { attachments: 0 }, ...extra });
const TXS = [
  tx("t1", "2026-12-10", 42.6, "EXPENSE", "Continente Colombo — weekly groceries", "Groceries"),
  tx("t2", "2026-12-10", 3.2, "EXPENSE", "Café", "Eating out"),
  tx("t3", "2026-12-09", 1850, "INCOME", "Salary December", "Salary"),
  tx("t4", "2026-12-09", 61.4, "EXPENSE", "Galp", "Fuel"),
  tx("t6", "2026-12-08", 12.99, "EXPENSE", "Spotify", "Subscriptions"),
];
const months = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DASH = {
  currentMonth: { income: 1850, expenses: 434.59, savings: 1415.41, savingsRate: 76.5 },
  monthlyChart: months.map((m, i) => ({ month: m, key: `2026-${String(7 + i).padStart(2, "0")}`, income: 1850 + (i % 2) * 120, expenses: 1200 + i * 90, savings: 500 })),
  portfolioChart: months.map((m, i) => ({ month: m, invested: 4000 + i * 300 })),
  netWorthChart: months.map((m, i) => ({ month: m, netWorth: 18000 + i * 650 })),
  topCategories: [{ name: "Groceries", amount: 312, percentage: 34 }, { name: "Fuel", amount: 180, percentage: 20 }, { name: "Electricity", amount: 90, percentage: 10 }],
  topGroups: [],
  insights: [{ category: "Eating out", current: 84, previous: 60, delta: 40 }, { category: "Fuel", current: 180, previous: 210, delta: -14 }],
  recentTransactions: TXS.map((t) => ({ id: t.id, description: t.description ?? "", amount: t.amount, direction: t.direction, category: t.category.name, occurredAt: t.occurredAt })),
};
const CATS = ["Groceries", "Eating out", "Fuel", "Electricity", "Subscriptions", "Salary"].map((n) => ({ id: n, name: n, direction: n === "Salary" ? "INCOME" : "EXPENSE", groupId: null, icon: null }));
const BUDGET = { items: [
  { categoryId: "Groceries", categoryName: "Groceries", groupId: "g1", groupName: "Home", groupColor: "#10b981", budgetId: "b1", limit: 400, spent: 312, remaining: 88, percentage: 78, status: "ok" },
  { categoryId: "Eating out", categoryName: "Eating out", groupId: "g2", groupName: "Leisure", groupColor: "#f59e0b", budgetId: "b2", limit: 80, spent: 84, remaining: -4, percentage: 105, status: "over" },
  { categoryId: "Fuel", categoryName: "Fuel", groupId: "g3", groupName: "Transport", groupColor: "#6366f1", budgetId: "b3", limit: 200, spent: 180, remaining: 20, percentage: 90, status: "warning" },
  { categoryId: "Electricity", categoryName: "Electricity", groupId: "g1", groupName: "Home", groupColor: "#10b981", budgetId: null, limit: null, spent: 90, remaining: null, percentage: null, status: "unset" },
] };
const GOALS = [
  { id: "g1", name: "Emergency fund", emoji: "🛟", targetAmount: 10000, savedAmount: 6400, deadline: "2027-06-30", color: "#10b981" },
  { id: "g2", name: "Japan trip", emoji: "🗾", targetAmount: 4500, savedAmount: 900, deadline: null, color: "#6366f1" },
];
const DEBTS = [
  { id: "d1", name: "Car loan", kind: "I_OWE", initialAmount: 12000, notes: null, increased: 0, decreased: 4200, remaining: 7800, entries: 14, lastActivity: "2026-12-01", createdAt: "2025-10-01" },
  { id: "d2", name: "Rui — concert tickets", kind: "OWED_TO_ME", initialAmount: 120, notes: null, increased: 0, decreased: 40, remaining: 80, entries: 1, lastActivity: "2026-11-20", createdAt: "2026-11-01" },
];
const LISTS = [
  { id: "l1", name: "Groceries", icon: "🛒", pending: 7, total: 12, estimate: 48.3, createdAt: "2026-11-01" },
  { id: "l2", name: "Christmas presents for the family", icon: "🎁", pending: 3, total: 3, estimate: 210, createdAt: "2026-11-15" },
];
const VEHICLES = [
  { id: "v1", name: "Tesla Model 3", energy: "ELECTRIC", kwhPrice: 0.16, sessions: 38, totalKwh: 1240, totalMinutes: 4100, totalChargingCost: 198.4, refuels: 0, totalLiters: 0, totalFuelCost: 0 },
  { id: "v2", name: "Honda PCX", energy: "GASOLINE", kwhPrice: 0, sessions: 0, totalKwh: 0, totalMinutes: 0, totalChargingCost: 0, refuels: 11, totalLiters: 62, totalFuelCost: 112.5 },
];
const HOLDINGS = [
  { id: "h1", symbol: "VWCE", name: "Vanguard FTSE All-World", assetClass: "ETF", currency: "EUR", quantity: 42, avgCost: 108.2, platform: "trading212", priceSymbol: "VWCE.DE", leverage: null },
  { id: "h2", symbol: "BTC", name: "Bitcoin", assetClass: "CRYPTO", currency: "EUR", quantity: 0.05, avgCost: 52000, platform: "bybit", priceSymbol: null, leverage: null },
];
const Q = typeof window !== "undefined" ? location.search : "";
const LONG = Q.includes("long"), EMPTY = Q.includes("empty"), ERR = Q.includes("error"), SLOW = Q.includes("slow");
if (LONG) {
  const LD = "Supermercado Continente Colombo Centro Comercial — compras semanais da família inteira e produtos de limpeza";
  W[0].name = "Conta à ordem principal Caixa Geral de Depósitos — ordenado"; W[0].balance = 12345678.9; W[1].balance = 987654321.12; W[2].balance = -9876543.21;
  TXS.forEach((t, i) => { t.description = i === 1 ? "Ć" : LD; t.amount = t.amount * 100000 + 0.99; t.category = { id: t.category.id, name: "Despesas domésticas e manutenção geral da casa" }; t.wallet = W[0]; });
  DASH.currentMonth = { income: 185000000.55, expenses: 43459999.99, savings: 141540000.56, savingsRate: 76.5 };
  DASH.topCategories = DASH.topCategories.map((c) => ({ ...c, name: "Despesas domésticas e manutenção geral da casa " + c.name, amount: c.amount * 100000 }));
  DASH.insights = DASH.insights.map((x) => ({ ...x, category: "Restaurantes, cafés e refeições fora de casa", current: x.current * 100000, previous: x.previous * 100000 }));
  DASH.recentTransactions = TXS.map((t) => ({ id: t.id, description: t.description ?? "", amount: t.amount, direction: t.direction, category: t.category.name, occurredAt: t.occurredAt }));
  BUDGET.items.forEach((b) => { b.categoryName = "Despesas domésticas e manutenção geral " + b.categoryName; if (b.limit) { b.limit *= 10000; b.spent *= 10000; b.remaining = (b.remaining ?? 0) * 10000; } else b.spent *= 10000; });
  GOALS.forEach((g) => { g.name = "Fundo de emergência para seis meses de despesas da família " + g.name; g.targetAmount *= 10000; g.savedAmount *= 10000; });
  DEBTS.forEach((d) => { d.name = "Empréstimo automóvel Cetelem contrato número 4567-8890-12 " + d.name; d.initialAmount *= 10000; d.remaining *= 10000; d.decreased *= 10000; });
  LISTS.forEach((l) => { l.name = "Compras de Natal para a família toda, incluindo avós e primos " + l.name; l.estimate *= 10000; l.pending = 1234; l.total = 2345; });
  VEHICLES.forEach((v) => { v.name = "Volkswagen ID.Buzz Pro Long Wheelbase 86 kWh 2025 " + v.name; v.totalChargingCost *= 10000; v.totalFuelCost *= 10000; });
  HOLDINGS.forEach((h) => { h.name = "iShares Core MSCI World UCITS ETF USD (Acc) — Xetra " + h.name; h.quantity *= 10000; });
}
const EMPTY_DASH = { currentMonth: { income: 0, expenses: 0, savings: 0, savingsRate: 0 }, monthlyChart: months.map((m) => ({ month: m, income: 0, expenses: 0, savings: 0 })), portfolioChart: months.map((m) => ({ month: m, invested: 0 })), netWorthChart: months.map((m) => ({ month: m, netWorth: 0 })), topCategories: [], topGroups: [], insights: [], recentTransactions: [] };
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
const SESSION = { user: { id: "demo", name: "Alex Demo", email: "demo@example.com" }, expires: "2099-01-01T00:00:00.000Z" };
if (typeof window !== "undefined" && location.search.includes("light")) { document.documentElement.classList.remove("dark"); document.documentElement.style.colorScheme = "light"; }
if (typeof window !== "undefined" && !(window as unknown as { __mock?: boolean }).__mock) {
  (window as unknown as { __mock?: boolean }).__mock = true;
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!u.includes("/api/")) return real(input, init);
    const p = u.replace(/^https?:\/\/[^/]+/, "");
    if (p.startsWith("/api/auth/session")) return json(SESSION);
    if (SLOW) return new Promise<Response>(() => {});
    if (ERR) return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500, headers: { "content-type": "application/json" } });
    if (EMPTY) {
      if (p.startsWith("/api/transactions")) return json({ transactions: [], total: 0, totalPages: 0, summary: { income: 0, expenses: 0 } });
      if (p.startsWith("/api/dashboard")) return json(EMPTY_DASH);
      if (p.startsWith("/api/budget")) return json({ items: [] });
      if (p.startsWith("/api/users")) return json({ email: "demo@example.com", name: "Alex Demo", hasPassword: true });
      if (p.startsWith("/api/onboarding")) return json({ steps: [], done: true, dismissed: true });
      if (p.startsWith("/api/wallets")) return json({ wallets: [] });
      return json([]);
    }
    if (p.startsWith("/api/transactions")) return json({ transactions: TXS, total: TXS.length, totalPages: 1, summary: { income: 1850, expenses: 120.19 } });
    if (p.startsWith("/api/wallets")) return json({ wallets: W });
    if (p.startsWith("/api/category-groups")) return json([]);
    if (p.startsWith("/api/category-rules")) return json([]);
    if (p.startsWith("/api/category")) return json(CATS);
    if (p.startsWith("/api/dashboard")) return json(DASH);
    if (p.startsWith("/api/holdings")) return json(HOLDINGS);
    if (p.startsWith("/api/budget")) return json(BUDGET);
    if (p.startsWith("/api/goals")) return json(GOALS);
    if (p.startsWith("/api/debts")) return json(DEBTS);
    if (p.startsWith("/api/shopping/lists")) return json(LISTS);
    if (p.startsWith("/api/shopping")) return json([]);
    if (p === "/api/vehicles") return json(VEHICLES);
    if (p.startsWith("/api/vehicles")) return json([]);
    if (p.startsWith("/api/users")) return json({ email: "demo@example.com", name: "Alex Demo", hasPassword: true });
    if (p.startsWith("/api/type")) return json([]);
    if (p.startsWith("/api/platforms")) return json([]);
    if (p.startsWith("/api/trades")) return json([]);
    if (p.startsWith("/api/onboarding")) return json({ steps: [], done: true, dismissed: true });
    return json({});
  };
  const mm = window.matchMedia.bind(window);
  window.matchMedia = (q: string) => q.includes("prefers-reduced-motion") ? ({ ...mm(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : mm(q);
  const st = document.createElement("style"); st.textContent = "nextjs-portal{display:none!important}"; document.head.appendChild(st);
}
export default function Mock({ children }: { children: React.ReactNode }) {
  return <SessionProvider session={SESSION}>{children}</SessionProvider>;
}
