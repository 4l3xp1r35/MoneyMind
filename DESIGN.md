---
name: MoneyMind
description: Personal finance and investment tracker — every account, holding and cost in one calm ledger.
colors:
  ledger-green: "#10b981"
  ledger-green-deep: "#047857"
  ledger-green-press: "#065f46"
  ledger-green-bright: "#34d399"
  ledger-green-chart: "#059669"
  outflow-red: "#ef4444"
  outflow-red-deep: "#dc2626"
  outflow-red-ink: "#b91c1c"
  outflow-red-bright: "#f87171"
  caution-amber: "#fbbf24"
  caution-amber-deep: "#d97706"
  tag-indigo: "#6366f1"
  paper: "#f8fafc"
  surface: "#ffffff"
  hairline: "#e2e8f0"
  quiet-text: "#94a3b8"
  muted-text: "#64748b"
  ink: "#1e293b"
  night-hairline: "#334155"
  night-raised: "#1e293b"
  night-surface: "#0f172a"
  night: "#020617"
  night-ink: "#f1f5f9"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.55
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.05em"
  numeric:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  sm: "0.375rem"
  md: "0.5rem"
  lg: "0.75rem"
  xl: "1rem"
  sheet: "1.5rem"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.ledger-green-deep}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.ledger-green-press}"
    textColor: "{colors.surface}"
  button-primary-mobile:
    backgroundColor: "{colors.ledger-green-deep}"
    textColor: "{colors.surface}"
    typography: "{typography.title}"
    rounded: "{rounded.xl}"
    padding: "16px"
    width: "100%"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "20px"
  stat-card:
    rounded: "{rounded.lg}"
    padding: "20px"
  chip:
    backgroundColor: "{colors.hairline}"
    textColor: "{colors.muted-text}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  nav-item-active:
    textColor: "{colors.ledger-green-bright}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  sheet:
    backgroundColor: "{colors.night-surface}"
    textColor: "{colors.night-ink}"
    rounded: "{rounded.sheet}"
    padding: "16px 20px"
---

# Design System: MoneyMind

<!-- impeccable:design-map -->
Name: MoneyMind
Colors: primary: ledger-green #10b981; secondary: outflow-red #ef4444; tertiary: tag-indigo #6366f1; neutral: paper #f8fafc; primary: ledger-green-deep #047857; primary: ledger-green-bright #34d399 (+17 more in the sidecar)
Fonts: Geist (display, title, body, label, numeric)
Spacing: 1 4px, 2 8px, 3 12px, 4 16px, 5 20px, 8 32px
Radius: sm 0.375rem, md 0.5rem, lg 0.75rem, xl 1rem, sheet 1.5rem, full 9999px
North Star: "The Ledger Room"
Rules:
- The One Green Rule. Emerald is the only brand accent.
- The Money Direction Rule. Green means money in or on-track; red means money out or over.
- The Ink Shade Rule. A hue used for text or under white text is always its 700 (green) or 600/700 (red) shade in light theme and its 400 shade on dark.
- The Tag Is Not a Button Rule. Indigo (and the wider chart palette) labels and distinguishes.
- The Tabular Figures Rule. Any amount that sits near another amount uses `tabular-nums`.
- The Mobile Step-Up Rule. On phone surfaces every small size moves one step up (xs→sm, sm→base) and inputs are 16px, both for readability and to stop iOS zooming on focus.
- The Float Means Overlay Rule. Anything heavier than `shadow-sm` must be a modal, sheet or popover.
- (+1 more)
Elevation:
- Resting: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)
- Floating: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)
- Sheet: 0 25px 50px -12px rgb(0 0 0 / 0.25)
- Sticky tabs: 0 6px 12px -10px rgb(0 0 0 / 0.4)
Don't:
- Don't put white text on emerald-500, red-500, amber-500 or orange-500.
- Don't introduce a second brand hue.
- Don't use red for anything that isn't an outflow, an over-limit state, an error or a destructive action.
- Don't put `shadow-md` or heavier on a card at rest; heavy shadows belong to overlays only.
- Don't use sharp (0px) corners or mix radii within one component.
- Don't set font-family anywhere except the Geist variable on `body`; no per-component font stacks.
- Don't hard-wire any screen to one theme; every colour utility ships with its `dark:` pair (the desktop sidebar is the one deliberate always-dark surface).
- Don't use 9–11px text on phone surfaces.
Map: src/app/globals.css
Full: .impeccable/design-full.md (read a section when you need its detail)
