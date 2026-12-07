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

## Overview

**Creative North Star: "The Ledger Room"**

MoneyMind is a quiet room where the numbers are the content. A cool slate field holds every account, holding, debt and litre of fuel. Against it, one green says *this is healthy, this is income, this is the way forward*, and one red says *money left*. The chrome stays out of the way so that a balance, a cost basis or a monthly total can be read at a glance and trusted.

The ledger is soft, not severe. Corners are generously rounded, surfaces sit on gentle 1px borders with the faintest shadow, and controls feel approachable rather than institutional. That matters because MoneyMind is meant for people who did not build it. Density follows the device. Desktop is a review desk with tables, filters, charts and a dark sidebar. The phone is a capture tool with big, thumb-sized controls, bottom sheets and a bottom nav.

Light and dark are both first-class everywhere: a `dark` class on `<html>`, chosen as light / dark / system in Settings or the mobile account sheet. Desktop and `/mobile` follow the same preference.

**Key Characteristics:**
- Slate neutrals carry about 80% of all colour; emerald is the only brand accent.
- Colour encodes money direction: green in, red out, amber warning.
- Figures are set with tabular numerals, bold, and tight tracking.
- Soft, friendly geometry: 8–16px radii, pill chips, 24px sheet tops.
- Mostly flat: hairline borders plus `shadow-sm` at rest, real shadows only on overlays.
- Desktop reviews, the phone captures: the same system at two densities.

## Colors

A cool slate ledger with one green signal and a strict red/amber vocabulary for money and risk.

### Primary
- **Ledger Green** (emerald-500): the graphic shade, used for focus rings, progress bars, chart bars, legend dots and translucent selection tints (`/15`, `/20`). Never under or as text: white on it is only 2.5:1.
- **Ledger Green Deep** (emerald-700): the ink shade, used for every solid fill that carries white text (primary buttons, selected chips, the "M" monogram, checked boxes; 5.4:1) and for green text such as income amounts in light theme (≥4.7:1 even on tinted tiles).
- **Ledger Green Press** (emerald-800): hover and pressed state of Ledger Green Deep fills.
- **Ledger Green Chart** (emerald-600): income bars in charts and the sparkline, where emerald-500 would fall below the 3:1 needed for graphics on white.
- **Ledger Green Bright** (emerald-400): green text on dark surfaces, plus the active sidebar and bottom-nav item.

### Secondary
- **Outflow Red** (red-500): expenses, negative amounts, downward trends, over-budget, destructive actions. Like the green, it is split by job: red-500 for graphics (bars, dots), **Outflow Red Deep** (red-600, 4.8:1 under white; red-700 when pressed) for solid fills with white text such as the "− Expense" button, **Outflow Red Ink** (red-700) for red text in light theme, and **Outflow Red Bright** (red-400) for red text on dark.
- **Caution Amber** (amber-400 / amber-600): budget warnings, near-limit states, pending or attention-needed badges.

### Tertiary
- **Tag Indigo** (indigo-500): secondary categorisation such as category-group tags, transfer markers and the default chart series. Never a call to action.

### Neutral
- **Paper** (slate-50): light-theme desktop background behind cards; the mobile light theme sits one step deeper (slate-100) so borderless white cards still separate.
- **Surface** (white): cards, modals, inputs in light theme.
- **Hairline** (slate-200): card and input borders, dividers, neutral chip fill in light theme.
- **Quiet Text** (slate-400): table headers, uppercase labels, inactive nav, tertiary metadata.
- **Muted Text** (slate-500): secondary text, captions, trend labels.
- **Ink** (slate-800): primary text in light theme.
- **Night** (slate-950): dark-theme app background.
- **Night Surface** (slate-900): dark cards, modals, mobile sheets, and the desktop sidebar (which stays dark in both themes).
- **Night Raised** (slate-800): inputs and raised tiles on dark, dark-theme borders.
- **Night Hairline** (slate-700): modal and input borders in dark theme.
- **Night Ink** (slate-100): primary text in dark theme.

### Named Rules
**The One Green Rule.** Emerald is the only brand accent. If a new element needs to stand out, it gets green or it gets weight; it never gets a new hue.

**The Money Direction Rule.** Green means money in or on-track; red means money out or over. Never use red for a neutral action or green for a merely decorative highlight, because the user reads colour as a sign of the amount.

**The Ink Shade Rule.** A hue used for text or under white text is always its 700 (green) or 600/700 (red) shade in light theme and its 400 shade on dark. The 500 shades are for graphics only. A test: if a coloured element has words on or in it, it is not a 500.

**The Tag Is Not a Button Rule.** Indigo (and the wider chart palette) labels and distinguishes. It never marks an interactive primary action.

## Typography

**Display Font:** Geist (with ui-sans-serif, system-ui)
**Body Font:** Geist
**Label/Mono Font:** Geist Mono is loaded but almost unused (6 occurrences); numerals use Geist with tabular figures instead.

**Character:** One neutral grotesk throughout, so hierarchy comes from weight, size and case rather than from pairing. It is quiet enough to disappear behind the numbers.

Geist is loaded by `next/font`, which defines `--font-geist-sans` on `<body>`; `body` in `src/app/globals.css` references that variable directly.

### Hierarchy
- **Display** (700, 1.5rem, tight -0.025em): page titles and headline figures (balances, stat card values, net worth). Larger sizes (1.875–2.25rem) are reserved for a single hero amount on mobile.
- **Title** (600, 1.125rem): section headings, modal and sheet titles, card headers.
- **Body** (400–500, 0.875rem): the workhorse: table cells, form fields, list rows, buttons on desktop.
- **Label** (600, 0.75rem, 0.05em, UPPERCASE): stat card titles, table headers, section eyebrows, in Quiet or Muted Text.
- **Numeric** (600, tabular-nums): every amount in a column or list, so digits align and totals can be compared down a column.

### Named Rules
**The Tabular Figures Rule.** Any amount that sits near another amount uses `tabular-nums`. Proportional digits in a money column are a defect.

**The Mobile Step-Up Rule.** On phone surfaces every small size moves one step up (xs→sm, sm→base) and inputs are 16px, both for readability and to stop iOS zooming on focus. `.mobile-shell` enforces this for reused desktop pages.

## Layout

Desktop uses an app shell: a fixed 240px (`w-60`) always-dark sidebar on the left and a Paper-coloured content column on the right. Content is a vertical stack of cards and tables at 16–32px padding, with grids of stat cards (2–4 across) above charts and lists. Wide pages cap at `max-w-7xl`; modals at `max-w-sm` / `max-w-md`.

Mobile (`/mobile`) has no sidebar. It is a single column with a 16px side gutter, a fixed bottom nav (≥56px targets, safe-area aware), and bottom sheets for create and edit. The home header is deliberately compact so the ledger starts on the first screen (about 4 rows at 390×844): one row with the account pill (name + balance) and three 44px icon buttons (search, import, categories), the month switcher, then one balance card holding the month's net figure, income · expenses, and a 6-month sparkline. Desktop pages reused on mobile are wrapped in `.mobile-shell`, which turns tables into cards (`table.m-cards` with `data-label` cells), tabs into a sticky full-width segmented control (`.m-tabs`), and controls into ≥44px touch targets.

Spacing follows Tailwind's 4px grid. The most used steps are 8px (`gap-2`, `py-2`), 12px (`px-3`, `gap-3`), 16px (`px-4`) and 20px (`p-5`, card padding). Breakpoints are Tailwind defaults (`sm` 640, `md` 768, `lg` 1024), used sparingly. The phone/desktop split is by route, not by breakpoint.

## Elevation & Depth

The system is mostly flat with tonal layering. At rest, surfaces separate by background step (Paper → Surface, Night → Night Surface → Night Raised) plus a 1px hairline border and at most `shadow-sm`. Real shadows mean "this floats above the page" and are reserved for overlays.

### Shadow Vocabulary
- **Resting** (`box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`, i.e. `shadow-sm`): cards and stat cards.
- **Floating** (`box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)`, i.e. `shadow-xl`): modals and popovers.
- **Sheet** (`box-shadow: 0 25px 50px -12px rgb(0 0 0 / 0.25)`, i.e. `shadow-2xl`): mobile bottom sheets.
- **Sticky tabs** (`box-shadow: 0 6px 12px -10px rgb(0 0 0 / 0.4)`): the mobile segmented control while it is pinned.

Overlays sit on a `bg-black/50` scrim with a light `backdrop-blur-sm`; the mobile bottom nav uses a 95%-opaque Night with `backdrop-blur`.

### Named Rules
**The Float Means Overlay Rule.** Anything heavier than `shadow-sm` must be a modal, sheet or popover. A card never lifts itself to get attention.

## Shapes

The geometry is soft and friendly. Rounded rectangles at three sizes do nearly all the work: 8px (`rounded-lg`) for buttons, inputs and nav items; 12px (`rounded-xl`) for stat cards, tiles and icon wells; 16px (`rounded-2xl`) for content cards, modals and the big mobile buttons. Pills (`rounded-full`) are for chips, status badges, avatar initials, legend dots and progress tracks. Mobile bottom sheets open with a 24px (`rounded-t-3xl`) top and a 48×6px pill grabber.

Borders are always 1px hairlines and never decorative. There are no sharp corners and no mixed-radius silhouettes.

### Named Rules
**The Nesting Radius Rule.** An inner element's radius is one step smaller than its container's (16px card → 12px tile → 8px control), so nested corners stay concentric.

## Components

### Buttons
Friendly, solid and unmistakable. There is one green action per view.
- **Shape:** gently rounded (8px) on desktop; 16px and full-width on mobile.
- **Primary:** Ledger Green Deep fill (emerald-700), white text, 500–600 weight, 8px × 16px padding (desktop). On mobile: 16px vertical, bold 1.125rem, full width.
- **Hover / Active:** fills deepen to Ledger Green Press (emerald-800) with `transition-colors`; mobile uses `active:` instead of hover.
- **Disabled:** 50% opacity, `cursor-not-allowed`.
- **Secondary:** hairline-bordered neutral button (Surface / Night Raised fill, Ink text).
- **Destructive:** Outflow Red Ink text on a transparent ground, with a dark-red wash on press (mobile), or an Outflow Red Deep fill (red-600) for confirmations and the "− Expense" capture button.
- **Category colours:** fuel actions keep their amber-500 fill with amber-950 text (darkening amber turns it brown), and EV charging uses sky-700 under white.

### Chips
- **Style:** pill, 2px × 8px, 0.75rem, neutral fill (slate-100 / slate-800) with Muted Text.
- **Tinted variants:** emerald (selected filter or suggestion), indigo (category group), amber (warning). Each pairs a 50-level fill with 700-level text in light theme and a 950/30–40 fill with 300–400 text in dark.
- **Scrolling rows:** horizontal chip rows scroll with no visible scrollbar (`.no-scrollbar`).

### Cards / Containers
- **Corner Style:** 16px (content cards, modals), 12px (stat cards, tiles).
- **Background:** Surface on Paper (light); Night Surface on Night (dark); Night Raised at 60% for mobile summary tiles.
- **Shadow Strategy:** Resting (`shadow-sm`); see Elevation.
- **Border:** 1px Hairline (slate-200 / slate-800).
- **Internal Padding:** 20px standard, 32px for spacious empty states and forms.

### Stat Card (signature)
The dashboard's headline unit: a 12px-rounded tile washed in a tinted accent (emerald for income and net worth, red for expenses, blue or purple for neutral metrics) at the 50 level (light) or 950/30 (dark). It shows an uppercase Label title, a Display-weight tinted value, and an optional trend row with a chevron in green or red plus a Muted caption.

### Inputs / Fields
- **Style:** 1px Hairline border, Surface fill (Night Raised in dark), 8px radius, 8–10px × 12px padding, 0.875rem Ink text.
- **Focus:** outline removed and replaced by a 2px Ledger Green ring (sometimes at 50% with a green border).
- **Error:** red ring (`ring-red-500`) with red helper text beneath.
- **Mobile:** 16px text, ≥44px tall; checkboxes and radios at 22px.

### Navigation
- **Desktop sidebar:** 240px, always Night Surface. A 32px green "M" monogram tile plus the wordmark sits at the top. Items are 0.875rem medium with an icon and 8px radius; inactive items are Quiet Text and go slate-800 with Night Ink on hover; the active item gets a 20% Ledger Green wash with Ledger Green Bright text and icon.
- **Mobile bottom nav:** fixed, 95% Surface (light) or 95% Night (dark) with backdrop blur and a top hairline. Tabs are equal-width with a 24px stroked icon over a 0.875rem semibold label, ≥56px tall. Active is Ledger Green Deep (emerald-700) in light and Ledger Green Bright (emerald-400) on dark, per the Ink Shade Rule; inactive is slate-600 / slate-400. Labels step down to 12px below 400px wide so five Portuguese labels fit.

### Day Heading (mobile ledger)
Each date group opens with an h2: the day in uppercase Label style on the left and the day's net on the right in tabular figures (green when positive, Ink when negative, absent at zero; transfers excluded). It is the ledger's running rhythm: a glance down the list reads as a column of daily totals.

### Sparkline (mobile)
Six pairs of 6px bars (emerald-600 / red-500) inside the balance card, the viewed month at full strength and the rest at 50%. Built from plain elements, without the chart library. It is one button whose accessible name summarises the viewed month, and it opens the 12-month sheet (which loads the chart library on demand).

### Bottom Sheet (mobile signature)
It rises from the bottom on a blurred black scrim. Surface in light, Night Surface in dark, 24px top corners, a slate-700 pill grabber, a bold 1.125rem title, and at most 90vh with internal scroll. All create and edit flows on phone happen here, not in centred modals. Every sheet is a modal dialog for assistive tech (`useDialog`): named by its h2 title, focus moves inside and cycles there, Escape closes, and focus returns to what opened it. Toggle chips inside use `aria-pressed`.

### Notice (mobile)
A short message that floats just above the bottom bar's action row (`bottom: calc(10.5rem + safe-area)`), inset 16px each side. It is inverted against the page (Night Surface with white text in light theme, Night Ink with slate-900 text in dark), 16px radius, Floating shadow, at least 56px tall. It confirms what just happened ("Deleted “Galp”", "Saved on this phone…") and carries at most one action, an 44px-tall bold **Undo** in Ledger Green (emerald-400 on dark, emerald-700 on light). Plain notices leave after 4s; an Undo notice stays for the 6s undo window.

### Outbox Card (mobile)
Entries saved while offline sit above the ledger in a Caution Amber wash (amber-50 / amber-950 at 40%), 16px radius, with a heading that says whether they are waiting or sending and a line stating they are not yet in the totals. A refused entry shows its reason in red with **Try again** and **Discard**.

## Do's and Don'ts

### Do:
- **Do** keep Ledger Green as the only accent and spend it on the one primary action, active state or positive figure per region.
- **Do** colour amounts by direction: green for in, red for out. Leave neutral amounts in Ink.
- **Do** use the ink shades for anything with words: emerald-700 / red-700 text in light, 400 on dark, and emerald-700 / red-600 fills under white text.
- **Do** set every amount in a list, table or stat with `tabular-nums`.
- **Do** write every surface in both light and dark (`dark:` variant on every colour utility), including new mobile work.
- **Do** step radii down when nesting (16 → 12 → 8px) and keep borders at 1px Hairline.
- **Do** make phone controls at least 44px tall with 16px input text, and use bottom sheets for create and edit flows.
- **Do** use the uppercase 0.75rem Label style (0.05em tracking, Quiet Text) for stat titles and table headers.

### Don't:
- **Don't** put white text on emerald-500, red-500, amber-500 or orange-500.
- **Don't** introduce a second brand hue. Indigo and chart colours are for labelling, never for actions.
- **Don't** use red for anything that isn't an outflow, an over-limit state, an error or a destructive action.
- **Don't** put `shadow-md` or heavier on a card at rest; heavy shadows belong to overlays only.
- **Don't** use sharp (0px) corners or mix radii within one component.
- **Don't** set font-family anywhere except the Geist variable on `body`; no per-component font stacks.
- **Don't** hard-wire any screen to one theme; every colour utility ships with its `dark:` pair (the desktop sidebar is the one deliberate always-dark surface).
- **Don't** use 9–11px text on phone surfaces.
