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

THESIS: The month is a nave of ribs. Each day is one structural rib whose height is what you spent that day; today is lit. Refuses the category default of a hero card with an area sparkline and a stack of same-size cards.

OWN-WORLD: Estação do Oriente / Expo 98. White concrete ground (#f7f8fa) with a white-to-cool sky band at the top, deep night-teal ink (#0b1f2a), Oriente teal (#0e7490) as the only structural accent, steel hairlines (#dbe4ea), muted steel text (#55707f). Green #047857 / red #b91c1c only for money direction. Dark: night ground #071319, raised #0d1f28, teal lifts to #22d3ee-ish cyan for the lit rib. Ribs are rounded-top, translucent teal glass with a 1px teal edge; future days are dashed stubs. Rows are white slabs with 1px hairline, 18px radius. Geist, tabular numerals everywhere.

STORY: Opening the app, you read the balance, see in one glance which days were heavy, tap a rib to jump to that day, and log a new expense from the bottom bar.

FIRST VIEWPORT: Top sky band: month + "saldo" label, balance at ~52px with smaller cents, in/out line under it, then the rib nave (~120px) with a day axis 1/8/15/22/end. Below: day groups, each header with day name and its net total right-aligned, then transaction rows. Bottom bar fixed: menu button, − Despesa (red), + Receita (green).

FORM: Oriente, position 1 on the ordered list (picked over assigned #3), seed:ce04b94590ef370f

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
