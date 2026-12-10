---
version: 1
slug: "src-app-mobile-page-tsx"
primary_target: "src/app/mobile/page.tsx"
related_targets: ["src/components/mobile/MobileNav.tsx","src/components/mobile/MobileDrawer.tsx"]
---

# Mobile Transactions home (/mobile) and the app-wide world

Mode: Operate. Phone first (390px), then the desktop app inherits the same world.
Audience: one person tracking their own money in Portugal, many times a day, often one-handed.
Job: see this month's balance and where it went, log an expense or income in seconds.
Constraints (user-pinned): green in / red out; light and dark; numbers easy to read; the MoneyMind name and "M" mark stay. Avoid: crypto look, slow on phone, less information per screen, generic.

## Direction contract

THESIS: The balance leads, set at display size on a white-concrete sky band; the month sits under it as net + in/out beside the 6-month income/expense bars (user correction 2026-12-09: the per-day rib chart was rejected, the month chart stays). Refuses the generic stacked same-size cards.

OWN-WORLD: Estação do Oriente / Expo 98. White concrete ground (#f7f8fa) with a white-to-cool sky band at the top, deep night-teal ink (#0b1f2a), brand green (#047857; dark #34d399) as the main accent (user correction 2026-12-09: the main colour stays green, not blue), steel hairlines (#dbe4ea), muted steel text (#55707f). Green #047857 / red #b91c1c only for money direction. Dark: night ground #071319, raised #0d1f28. Rows are white slabs with 1px hairline, 18px radius. Geist, tabular numerals everywhere.

STORY: Opening the app, you read the balance, see how this month compares with the last ones, and log a new expense from the bottom bar.

FIRST VIEWPORT: Account chip + search/categories/import icons; "Saldo" label, balance ~44px with smaller cents; month switcher; month net (24px, green/red) with in/out under it, 6-month paired bars on the right (tap → 12 months). Below: day groups with bold day name and day total right-aligned, rows as white slabs. Bottom bar fixed: menu, − Despesa (red), + Receita (green).

FORM: Oriente, position 1 on the ordered list (picked over assigned #3), seed:ce04b94590ef370f

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
