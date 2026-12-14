---
version: 1
slug: "src-app-mobile-page-tsx"
primary_target: "src/app/mobile/page.tsx"
related_targets: ["src/components/mobile/MobileNav.tsx","src/components/mobile/MobileDrawer.tsx","src/components/layout/Sidebar.tsx","src/app/globals.css"]
---

# App shell + Mobile home (/mobile): the app-wide world

Mode: Operate. Phone first (390px), desktop shell (sidebar + pages) inherits the same world.
Audience: one person (later: other people) running their money, household, vehicles and, in future, business modules from one place, many times a day, often one-handed, often in the evening.
Job: see where things stand in a module at a glance and act (log, review, adjust) in seconds.
Constraints (user-pinned, 2026-12-10): MoneyMind is becoming a modular Personal Life OS; must NOT look like a banking app, fintech dashboard, accounting tool or generic SaaS template. Calm, minimal, mobile-first, native feel. Green in / red out stays for money direction only. Light theme still selectable; MoneyMind name and "M" mark stay. Preserve all behaviour, data and APIs; no speculative features.

## Direction contract

THESIS: A quiet workspace, not a dashboard. Content sits directly on the canvas as rows and hairline-divided groups; containers appear only where grouping needs them. Refuses the fintech default of tinted stat cards, gradient hero banners and a card around everything.

OWN-WORLD: Neutral graphite, dark-first: canvas #0e0f11, surface #151618, raised #1c1d20, hairline #232428/#2c2d31, text #ececee / #a2a3aa / #74757d. Emerald is the single brand accent (primary action, focus, selection, active state); money direction keeps green/red. Each module owns one muted hue (sage, ochre, steel-blue, clay, lavender, copper…) used only on its icon and small markers. Geist, tabular figures, 13-14px UI text on desktop, one step up on phone. Radii tightened (8/10/12px); flat surfaces, no decorative gradients, shadows only on overlays.

STORY: Opening the app you read the balance and the month's net in one glance, scan the day's entries as plain rows, and log an expense from the bottom bar; the menu groups modules (Finance, Life) so new ones slot in without redesign.

FIRST VIEWPORT: Mobile: account chip + search/categories/import icons on the bare canvas; "Balance" label, balance ~44px; month switcher; net + in/out beside the 6-month bars; then day headers (day name, day net) over flat rows divided by hairlines inside one rounded group per day. Bottom bar fixed: menu, − Expense, + Income. Desktop: 232px sidebar on the surface tone with grouped, module-tinted nav; page title 22px semibold; content directly on canvas.

FORM: seed: none (pinned) — world: "Neutral dark surfaces with subtle depth and strong readability. Restrained use of emerald green as a brand accent… Muted contextual colors for different modules… inspired by the design philosophy of Linear, Notion, Things 3, Apple Reminders and Raycast"; first surface: "Mobile-first, with a native application feel" and "Preserve all existing functionality… Focus on the visual identity, layout and user experience" (the existing screens are the surfaces; no new surface is introduced).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
