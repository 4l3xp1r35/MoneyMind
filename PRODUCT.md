# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Today: the owner, running a self-hosted instance. Direction: a public product offered to other people later, so every surface should work for someone who did not build it (accounts, onboarding wizard, and setup checklist already exist for that reason).

The primary user manages their whole financial life personally: bank accounts, cards, investments and crypto, debts, vehicles, and household shopping. They are detail-oriented about money and want exact numbers, not estimates.

## Product Purpose

MoneyMind puts every part of a person's finances in one place and tracks what things really cost. Success means the user can answer "where did my money go, what am I worth, and what does this actually cost me?" from one app, with figures they trust.

## Positioning

- **Everything in one place:** bank transactions, wallets/accounts, budgets, savings goals, debts, investments (stocks, ETFs, crypto), vehicles (fuel, EV charging, odometer, expenses), and shopping lists in one product, instead of a budgeting app plus a portfolio tracker plus a car log.
- **Real cost tracking:** exact cost basis (AVG/FIFO) on trades, true per-vehicle and EV charging costs with tariffs, actual net worth across every holding and account.

## Operating Context

- **Desktop for review and analysis:** dashboard, monthly reports, transaction lists and filters, budgets, investments.
- **Phone for quick entry on the go:** dedicated phone-first `/mobile` views (transactions home, vehicles, statement import, debts, shopping) with bottom navigation and bottom sheets; installable as a PWA.
- Data enters by bank statement import (CSV/XLSX/PDF, with Portuguese banks such as ActivoBank plus Revolut), with duplicate detection and auto-category/transfer rules; by exchange/broker sync (Bybit, MEXC, Trading212); by live prices (CoinGecko, Yahoo, MEXC); by OCR of receipts; and by manual entry.
- A monthly review ritual: per-month reports and month-by-month navigation.

## Capabilities and Constraints

- Next.js 15 (App Router) + React 19, Tailwind v4, Prisma/PostgreSQL, NextAuth; Recharts for charts. Separate services for prices, OCR and a worker; deployed with Docker Compose (currently self-hosted on a Raspberry Pi).
- Bilingual: English and Portuguese (`src/lib/i18n`); all copy must exist in both.
- Light and dark themes, user-selectable.
- Multi-currency with EUR as the default.
- Terminology in use: wallets/accounts, transactions, transfers, categories and category groups, category rules, budgets, goals, debts, holdings, trades, platforms/integrations, vehicles, fuel entries, charging sessions, tariffs, odometer readings, shopping lists.
- Open: monetisation, hosting model for the public version (hosted vs self-hosted per user), and target markets beyond Portugal are undecided.

## Brand Commitments

- Name: MoneyMind.

## Evidence on Hand

- A working product with real feature depth (see routes under `src/app`).
- No testimonials, user counts, press, or pricing exist. Do not invent any.

## Product Principles

1. **Trustworthy numbers first.** Every figure should be exact and explainable; never round away or hide how a total was reached.
2. **One place, not one more app.** New domains join the same model (accounts, categories, transactions) rather than living as silos.
3. **Review on desktop, capture on phone.** Desktop surfaces optimise for analysis and scanning; mobile surfaces optimise for fast, one-handed entry.
4. **Built for someone else.** Design as if the user did not build it: clear onboarding, plain labels, no developer assumptions, both languages complete.
