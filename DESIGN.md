---
name: MoneyMind
description: A Personal Life OS. Finance first, with household and life modules alongside, in one quiet workspace.
colors:
  brand: "#0d7a58"
  brand-lit: "#52c999"
  brand-deep: "#0b6048"
  money-in: "#0d7a58"
  money-in-lit: "#52c999"
  money-out: "#b91c1c"
  money-out-lit: "#f87171"
  money-out-fill: "#dc2626"
  canvas-dark: "#0e0f11"
  surface-dark: "#151618"
  raised-dark: "#1d1e21"
  hairline-dark-strong: "#2c2d31"
  ink-dark: "#ececee"
  ink-dark-secondary: "#9d9ea6"
  canvas-light: "#f7f7f8"
  surface-light: "#ffffff"
  fill-light: "#efeff1"
  hairline-light: "#e4e4e7"
  ink-light: "#151618"
  ink-light-secondary: "#5b5c64"
  ink-muted: "#75767e"
  mod-overview: "#5f6068"
  mod-overview-lit: "#a2a3aa"
  mod-accounts: "#4b6282"
  mod-accounts-lit: "#8ea3bf"
  mod-transactions: "#3d7457"
  mod-transactions-lit: "#86b89d"
  mod-budget: "#866621"
  mod-budget-lit: "#cba765"
  mod-goals: "#2f7579"
  mod-goals-lit: "#72b5b9"
  mod-debts: "#9a5244"
  mod-debts-lit: "#cd8e80"
  mod-investments: "#5d52a0"
  mod-investments-lit: "#a59bd9"
  mod-vehicles: "#2d6896"
  mod-vehicles-lit: "#74a9d6"
  mod-shopping: "#92506f"
  mod-shopping-lit: "#d093b2"
  chart-grid-light: "#ececef"
  chart-grid-dark: "#222327"
  chart-ink-dark: "#8b8c94"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "44px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.04em"
    fontFeature: "\"ss01\" on, \"tnum\" on"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.025em"
  figure:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "-0.025em"
    fontFeature: "\"ss01\" on, \"tnum\" on"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.55
    letterSpacing: "-0.025em"
  body-desktop:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "-0.006em"
    fontFeature: "\"ss01\" on"
  body-phone:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.006em"
    fontFeature: "\"ss01\" on"
  nav:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 2
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
    letterSpacing: "-0.006em"
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  control: "6px"
  field: "8px"
  button: "10px"
  group: "12px"
  panel: "16px"
  sheet: "20px"
  full: "9999px"
spacing:
  hair: "1px"
  xs: "4px"
  sm: "8px"
  row-y: "10px"
  md: "12px"
  page-phone: "16px"
  group-gap: "20px"
  page-tablet: "24px"
  page-desktop: "32px"
  sidebar: "232px"
  touch: "44px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.surface-light}"
    typography: "{typography.title}"
    rounded: "{rounded.button}"
    padding: "12px 16px"
  button-primary-active:
    backgroundColor: "{colors.brand-deep}"
  button-expense:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.money-out-lit}"
    typography: "{typography.title}"
    rounded: "{rounded.button}"
    padding: "12px 16px"
  button-quiet:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    height: "44px"
    padding: "0 16px"
  button-destructive:
    backgroundColor: "{colors.money-out-fill}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.button}"
    height: "44px"
  input-sheet:
    backgroundColor: "{colors.raised-dark}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.body-phone}"
    rounded: "{rounded.button}"
    padding: "12px 16px"
  input-desktop:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.body-desktop}"
    rounded: "{rounded.field}"
    height: "36px"
  nav-item:
    textColor: "{colors.ink-dark-secondary}"
    typography: "{typography.nav}"
    rounded: "{rounded.control}"
    height: "32px"
    padding: "0 10px"
  nav-item-active:
    backgroundColor: "{colors.raised-dark}"
    textColor: "{colors.ink-dark}"
  list-group:
    backgroundColor: "{colors.surface-dark}"
    rounded: "{rounded.group}"
  list-row:
    textColor: "{colors.ink-dark}"
    typography: "{typography.body-phone}"
    padding: "10px 12px"
  sheet:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.sheet}"
    padding: "16px"
  sidebar:
    backgroundColor: "{colors.surface-dark}"
    width: "{spacing.sidebar}"
---

# Design System: MoneyMind

## Overview

**Creative North Star: "Quiet Workspace"**

MoneyMind is a quiet workspace, not a dashboard. Content sits directly on the canvas as rows and hairline-divided groups; a container appears only where grouping needs one. The figures the user came for (the balance, the month's net, the day's entries) are the loudest things on screen, set large in tabular Geist on a neutral graphite ground. Everything else, the chrome, the nav, the controls, steps back into tone.

The world is dark-first and neutral: graphite surfaces with no blue cast, separated by tone and one-pixel hairlines rather than shadows or borders around every block. Emerald is the single brand accent and it is rationed. Each module owns one muted hue, worn only on its icon and small markers, so a growing set of personal, household and business modules stays recognisable without turning the interface into a paint chart. Density is compact but comfortable: 13.5–14px UI text on desktop, every small size one step up on phone, 44px touch targets.

This system turns the user-pinned design principles in PRODUCT.md (Brand Commitments, 2026-12-10) into tokens and rules. It refuses what those principles name: the banking app, the fintech dashboard of tinted stat cards and gradient hero banners, the accounting grid, the generic SaaS template with a card around everything.

**Key Characteristics:**
- Neutral graphite, dark by default; light theme fully supported.
- Content on the canvas; containers only where grouping needs them.
- Emerald rationed to action, focus, selection, active state and money-in.
- One muted hue per module, on its icon and small markers only.
- Geist with tabular figures; font-semibold is the heaviest weight.
- Flat surfaces; depth from tone; shadows only on overlays.
- Modules join nav groups; the shell never grows new top-level chrome.

## Colors

A graphite neutral ramp carries the whole interface; one quiet emerald and the money-direction pair are the only saturated colour, and module hues are muted to the point of being read as ink.

The neutral and emerald ramps are Tailwind's `slate-*` and `emerald-*` names re-pointed in `src/app/globals.css`, so every `slate-*` utility in the codebase already speaks this palette. The token names above are the roles; the ramps are in the sidecar.

### Primary
- **Quiet Emerald** (brand, emerald-700): the one brand accent. Primary action fill (+ Income, sign-in), the active-item dot in the mobile menu, the "Today" link, the text caret. White text on it holds 5.3:1.
- **Lit Emerald** (brand-lit, emerald-400): the same accent on dark surfaces: focus outlines, focus rings on inputs, selection tint (26% alpha), caret, row highlight ring. It is also the stroke of the "M" mark.
- **Pressed Emerald** (brand-deep, emerald-800): the active/pressed state of a primary fill.

### Secondary
- **Money In** (money-in / money-in-lit): income amounts, positive nets, up-trend arrows, the in-series of charts (`--chart-in`, #13946a light). Same hue as the brand on purpose; green means money in.
- **Money Out** (money-out / money-out-lit): expense amounts, negative balances and nets, down-trend arrows, the out-series of charts (`--chart-out`), error text and destructive actions. **Money Out Fill** (money-out-fill, red-600) is the background of a confirmed destructive button.

### Tertiary: module hues
Each module owns one muted pair, defined as `--mod-<name>` in `globals.css` and exposed as `text-mod-<name>` (or `moduleHue(id)` from `lib/modules.ts` where the module is data): the ink shade in light (all measured at 5.3:1 or better on white) and the lit shade in dark (6.7:1 or better on the dark surface). Current pairs: Overview and Settings (graphite), Accounts (steel slate), Transactions (sage), Budget (ochre), Goals (teal), Debts (clay), Investments (lavender, also `--chart-invest`), Vehicles (steel blue), Shopping (mauve).

Inside a module, `<ModuleScope>` sets `--module-hue` and `data-module` on the frame, so shared components can say "this module's colour" with `text-module` / `border-module` / `bg-module/10` without knowing which module they are in. Outside any module, `module` falls back to the graphite overview hue.

### Neutral
- **Graphite Canvas** (canvas-dark, slate-950): the dark page ground, the mobile bottom bar (90% with blur).
- **Graphite Surface** (surface-dark, slate-900): the sidebar, grouped lists, sheets, quiet buttons, the chart tooltip (`--chart-surface`).
- **Raised Graphite** (raised-dark, slate-800): fields inside sheets, the active nav item, hover, and also the dark hairline (borders and dividers on dark are slate-800).
- **Strong Hairline** (hairline-dark-strong, slate-700): drag handles, avatar fills, scrollbar thumb, the dark ring around overlays.
- **Bone Ink** (ink-dark, `--foreground`) and **Ash Ink** (ink-dark-secondary, slate-400): primary and secondary text on dark.
- **Mist Canvas** (canvas-light, slate-50) with **White Surface** (surface-light) and **Mist Fill** (fill-light, slate-100): the light theme's ground, surfaces, and active/field fill. **Light Hairline** (hairline-light, slate-200) for dividers and borders.
- **Graphite Ink** (ink-light, slate-900) and **Slate Ink** (ink-light-secondary, slate-600): primary and secondary text on light.
- **Muted Ink** (ink-muted, slate-500): chart axis text, placeholders, chevrons, the sidebar's group headings. It measures 4.5:1 on white but only 4.0–4.2:1 on the canvases, so it is not a small-text colour on either canvas (see Do's and Don'ts).
- Charts use their own variables (`--chart-grid`, `--chart-ink`, `--chart-surface`) so gridlines and axis text stay one step quieter than UI hairlines.

### Named Rules
**The Rationed Emerald Rule.** Emerald appears only on the primary action, focus, selection, the active state, and money-in. It is never a background wash, a section tint, a decorative stroke, or a module's colour.

**The Money Direction Rule.** Green means money in; red means money out. Red is also the colour of errors and destructive actions, and nothing else. In dense lists (the activity feed) only money in takes colour: money out is primary ink with a minus sign, so a page of expenses is not a wall of red; red returns where a figure stands alone (a debt owed, an over-budget total). Neutral figures (a portfolio value, a count) are plain ink, never blue or purple.

**The Module Hue Rule.** A new module gets exactly one muted hue pair, `--mod-<name>`: a light ink shade at 5:1 or better on white and a lit shade for dark, added to `:root`, `.dark` and the `@theme inline` block. It is used only on that module's icon and small markers (a dot, a chart series that is the module itself). Never on fills, headers, buttons or text runs.

## Typography

**Display Font:** Geist (with ui-sans-serif, system-ui)
**Body Font:** Geist, the same family; stylistic set `ss01` on and a hair of negative tracking (-0.006em) across the body.
**Label/Mono Font:** Geist Mono, loaded for code-like strings only.

**Character:** One neutral grotesque doing everything, with hierarchy carried by size and the step from 400 to 500 to 600, never by a second display face. Figures are tabular wherever they are amounts, so columns of money align.

### Hierarchy
- **Display** (600, 44px, 1.05, -0.04em, tabular): the account balance on the mobile home. The cents and trailing currency step down to 22px in secondary ink so the euros lead.
- **Headline** (600, 22px, tight): desktop page titles.
- **Figure** (600, 24px, tight, tabular): summary figures on the dashboard, the month net on mobile, the portfolio value.
- **Title** (600, 18px, tight): sheet titles, the primary bottom-bar actions, empty-state headings.
- **Body** (400 or 500, 14px desktop; 16px phone): rows, form text, descriptions. Row titles take 500; their meta line is 14px in secondary ink.
- **Nav** (400, 13.5px; 500 when active): sidebar items. Mobile menu items are 16px.
- **Label** (500, 14px, sentence case, secondary ink): field labels, sidebar and menu group headings, the "Balance" label. Labels are never uppercase and never tracked out.

### Named Rules
**The Semibold Ceiling Rule.** font-semibold (600) is the heaviest weight in the system. Bold and heavier do not exist here; emphasis comes from size and ink.

**The Tabular Money Rule.** Every amount, total, delta and count that can sit next to another number is set with tabular figures (`tabular-nums`).

**The Phone Step-Up Rule.** On phone surfaces each small size steps up once (10–11px to 13px, 12px to 14px, 14px to 16px), and every text input, select and textarea is 16px so iOS never zooms on focus. `.mobile-shell` enforces this for desktop pages reused on phone.

## Layout

**Desktop** is a 232px sidebar on the surface tone, divided from the content by one hairline, and a content column capped at 1280px (`max-w-7xl`) with 16 / 24 / 32px padding at phone / tablet / desktop widths. The page opens with a 22px title and its controls on one line, then content directly on the canvas. Summary figures sit in a strip (two columns, four from 1024px) separated by hairline verticals, not cards. Chart sections are separated by a top hairline with 20px above the content; side-by-side sections use a 40px column gap and 32px row gap.

**Phone** (`/mobile`) has no sidebar. A flat header on the bare canvas (account chip plus 44px icon buttons), the display balance, a month switcher, then day groups: a 15px semibold day header with the day net, over one rounded group of rows divided by hairlines. Groups stack 20px apart; page padding is 16px. A fixed bottom bar holds the menu button and the screen's quick actions; content leaves room for it plus the safe-area inset. A right swipe from the left edge opens the menu.

**Rhythm:** a 4px base. Rows are 10px vertical by 12px horizontal; menu rows are 52px tall; touch targets are 44px minimum on phone. Nav items are 32px tall on desktop with 1px between them and 20px between groups.

### Named Rules
**The Canvas-First Rule.** Content is rows and hairline-divided groups on the canvas. A container (a rounded surface group) appears only where grouping needs one: a day's entries, a menu section, a sheet. Never wrap a single figure, a chart, or a whole page section in a bordered card.

**The Nav Group Rule.** A new domain joins a family in the module registry (`lib/modules.ts`: Overview, Finance, Life, System today; a new family such as Business is a new entry in `moduleFamilies`) with a module entry carrying its `family` and `workspaces`. It never adds top-level chrome: no new bars, tabs, or header rows. The same grouping drives the sidebar and the mobile menu.

## Elevation & Depth

Depth is tone, not shadow. The canvas is the lowest layer, surfaces sit one step lighter in dark (one step whiter in light), and fields and active states one step further. Resting surfaces carry at most a near-invisible lift; real shadows belong only to things that float over the page: sheets, the menu, modals, popovers, toasts, chart tooltips. In dark, floating layers also get a 6%-white hairline ring so they separate from a dark canvas without a heavy glow.

### Shadow Vocabulary
- **Rest** (`box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.04)`): the redefined `shadow-sm`; barely there.
- **Lift** (`box-shadow: 0 2px 6px -1px rgb(0 0 0 / 0.08)`): the redefined `shadow-md`; small popovers.
- **Overlay, dark** (`box-shadow: 0 0 0 1px rgb(255 255 255 / 0.06), 0 24px 48px -12px rgb(0 0 0 / 0.6)`): every `shadow-lg`, `shadow-xl` and `shadow-2xl` under `.dark`.
- **Tooltip** (`box-shadow: 0 8px 24px -8px rgb(0 0 0 / 0.25)`): chart tooltips, with a 1px chart-grid border.

### Named Rules
**The Flat Surface Rule.** Surfaces at rest are flat. Shadows mark only layers that float above the page, and backdrops dim the page under them (black at 40–65%).

**The No Gradient Rule.** No decorative gradients anywhere: not on heroes, buttons, cards or backgrounds. The only translucent fill is a chart area tinted at 6%.

## Shapes

Corners are tightened and consistent: 6px on small controls (nav items), 8px on desktop fields and buttons, 10px on phone buttons and inputs, 12px on grouped lists and the few containers, 16px on larger panels, 20px on the top corners of bottom sheets, and full rounds for avatars, icon discs, dots and drag handles. Borders are one hairline, used for structural division (sidebar edge, bottom bar top, chart section tops, figure verticals, list dividers), not as outlines around content. Row icons sit in 36px circles on the raised tone.

## Components

### Buttons
Restrained and touch-generous; colour says what the button does, not how important the screen is.
- **Shape:** gently rounded (10px on phone, 8px on desktop toolbars).
- **Primary:** Quiet Emerald fill with white 18px semibold text, 12px vertical padding; pressed turns Pressed Emerald. Only one per view.
- **Expense / money-out action:** surface fill with money-out text, the visual twin of the primary so − Expense and + Income sit as an equal pair.
- **Quiet:** surface (or raised) fill, primary ink, 44px tall; pressed steps one tone. Used for Try again, Cancel, the menu button.
- **Destructive confirm:** Money Out Fill with white text; its ghost form is money-out text on no fill, pressing to a faint red wash.
- **Desktop toolbar:** 36px tall, 8px radius, surface fill with a hairline border, hover to the fill tone.
- **Focus:** a 2px outline in brand (brand-lit on dark), set globally on `:focus-visible`.

### Chips
- **Style:** quick-pick chips in sheets are 44px tall, 10px radius, on the raised tone with secondary ink.
- **State:** a selected neutral chip (an account) inverts to primary-ink fill with canvas text; a selected category chip takes the entry's direction colour (money-out fill for an expense, brand fill for income) with white text. Rows of chips scroll horizontally without a visible scrollbar.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** the surface tone on the canvas; no border in the new world.
- **Shadow Strategy:** none at rest (see Elevation).
- **Internal Padding:** rows carry their own padding (10 / 12px); the group itself has none and clips its rows.
- Status notices (offline outbox, an active account filter) are the one tinted container: amber or emerald at 50 / 950-40% with matching ink, no border on phone.

### Inputs / Fields
- **Style:** filled, not outlined. In sheets, raised fill (Mist Fill in light), 10px radius, 12 by 16px padding, 16px text, secondary-ink placeholders. On desktop, 36px tall with 8px radius.
- **Focus:** a 2px brand ring (brand-lit on dark); the caret is brand too.
- **Labels:** 14px medium secondary ink above the field (`sheetLabelCls`).
- **Error:** message in money-out text below, with `role="alert"`.

### Navigation
- **Sidebar (desktop):** 232px on the surface tone, the "M" mark and wordmark at 15px semibold at the top, grouped items, the account menu at the foot behind a hairline. Group headings are 12px medium in muted ink, sentence case. Items are 32px tall, 13.5px, with a 16px icon in the module's hue; hover takes a faint fill; active takes the raised fill, primary ink and weight 500. Icons are 1.75-stroke line drawings.
- **Mobile bottom bar:** permanent on every main phone screen (`MobileShell`, mounted once in the `/mobile` layout; hidden in the import wizard and vehicle management). Fixed, canvas at 90% with backdrop blur and a top hairline, safe-area padding. Five 56px positions: two modules, the "+", one module, More (four positions when there is no "+"). Each tab is a 22px line icon over an 11px label; the active one takes its module hue, primary ink and a faint pill behind the icon. A module that isn't in the bar lights up More. The three modules are the user's choice (Settings → Navigation Bar; `lib/navBar.ts`, one cookie per user); More never moves.
- **Screen actions:** a screen's own actions sit in a row on top of the tabs (`<MobileNav>` renders into the bar), built from `barPrimary` (filled brand, one per screen), `barSecondary` (raised surface, text colour carries meaning) and `barDanger` (selection-mode delete). All 48px, one 12px radius. With the keyboard open only this row stays.
- **"+":** 48px filled brand, 16px radius, the only filled control among the tabs. It creates what belongs to the screen on show (`useAddActions`, `components/mobile/AddActions.tsx`): one action opens its form at once, several open a small menu above it (`.mm-quick`; on Transactions: Expense, Income, Transfer). A view with nothing to create (Dashboard, More, Settings, an open shopping list, which has its add field in the bar) has no "+" and the tabs spread evenly. A screen with create actions must be listed in `routeHasAdd` (`lib/navBar.ts`) so the "+" is there from the first frame.
- **Leaving and coming back:** the bar returns to a module as it was left: open item and scroll (`MobileShell`), month, filters and tab (`useKeptState`). Tapping the active tab goes to its first screen, then to the top.
- **Overlays not built on Sheet** (desktop modals) start with `<BackToClose>`: it makes the overlay a modal dialog (role and name from its heading, focus moved inside and trapped, Escape and Back close, focus returns to the opener). Close buttons use the drawn `close` icon, never a ✕ character.
- **Touch size:** every control is at least 44px on touch screens. Desktop-density controls (the ⋯ menu, header buttons) keep 36px for a mouse and grow with `[@media(pointer:coarse)]`.
- **Primary action placement:** on the phone a screen's creating actions live in the bar's "+", not in a button of their own; on desktop they stay in the page header, wrapped in `<DesktopOnly>`. Empty states keep their call to action on both.
- **More page (`/mobile/more`):** a page, not an overlay. The profile header first (`ProfileHeader`: avatar, name, email, opens the account sheet; the Settings gear at the right; a hairline below), then every module by family (General, Finances, Personal) as a two-column grid of 56px cards, 12px radius, hued 22px icon and 15px label. The module the user came from has a slate border and semibold label. It always lists every module, whatever the bar holds.
- **Narrow desktop windows:** the sidebar gives way to a slim top bar whose menu button opens the module sheet (`MobileDrawer`). The bottom bar, More, and Settings → Navigation Bar belong to the phone app only.

### Bottom Sheet (signature)
The phone's one overlay form. Dimmed backdrop (black 45%), surface panel rising from the bottom with 20px top corners, a 36 by 4px drag handle that drags to close, 18px semibold title, 16px padding and safe-area padding at the foot. It is a modal dialog: named by its title, focus kept inside, Escape closes. It rises from the bottom edge over 240ms and falls back over 180ms (`.mm-sheet`, `useSheetClose`), starting from wherever a drag left it; it unmounts when the exit animation ends. While open the page behind does not scroll (`useScrollLock`, counted for nested sheets) and the panel contains its own overscroll. Every sheet, including the import review sheets, uses these same pieces; none carries its own timings. Under `.mobile-shell`, desktop centred modals become bottom sheets below 640px with the same entrance.

### Lists of things (goals, accounts, lists, debts)
Hairline rows on the canvas, not cards: an emoji or icon at the left, a 16px semibold title with a 12–14px meta line, the figure right-aligned in tabular ink, and row actions behind one "⋯" `MoreMenu` (never a pencil + trash pair). Summary figures above a list are a bare strip of label-over-value pairs, not a grid of stat tiles. On the phone, `.m-cards` tables follow the same rule (hairline-split rows, no container chrome).

### Icons
Chrome icons are line drawings from `components/Icon.tsx` (24 grid, 2px stroke, currentColor): trash, folder, upload, camera, paperclip, sun, moon, monitor, user, fuel, bolt, road. Emoji are user content only (account, goal and list icons the user picked).

### Activity Feed (signature)
The phone Transactions screen. Rows sit on the canvas, never in a card per day. Each day opens with a quiet header: weekday and date at 13px semibold, muted, and the day net right-aligned in the same muted ink. Rows are 52px: a 32px neutral disc with the category's line icon (`CategoryGlyph`, read from the category name in EN/PT; an unrecognised name shows its initial, a transfer shows two-way arrows), a 15px medium title and a 13px meta line (category, then debt, then account, so truncation drops the least telling part), and the amount right-aligned in one tabular column. Hairlines are inset past the icon. Money out is primary ink with a minus sign; money in is green with a plus; transfers are muted. Delete lives behind the row: swipe left to reveal it (`SwipeRow`; keyboard focus reveals it too), or "Delete transaction" in the edit sheet; plain entries get Undo, transfers confirm inline. The bar holds one quiet split control (Expense | Income, small red and green glyph discs, neutral labels), not two coloured slabs. The month switcher is borderless: ‹ Month ›, left-aligned.

### The "M" Mark
A graphite rounded tile with an emerald-400 "M" polyline (`BrandMark.tsx`, same drawing as `public/icon.svg`). It stays; it is the one place the lit emerald is used decoratively.

## Modules & Workspaces

The interface is a shell that hosts modules; finance is the first set of them, not the frame. Everything that names, routes, colours or places a module reads one registry.

- **Registry (`src/lib/modules.ts`).** One entry per module: `id`, label key, `family` (Overview, Finances, Personal, System), `workspaces` it belongs to, desktop `href`, phone route and whether the phone screen is `own` (a phone-specific page under `/mobile`) or `shared` (the desktop page inside `<MobileScreen>`). It is plain data so the middleware can read the routes; each module's line glyph sits beside it in `components/layout/ModuleIcon.tsx`. The sidebar, the phone bar and More page, phone routing (`lib/mobileRoutes.ts`), the module scope and the dashboard all derive from it.
- **Workspaces (`components/workspace.tsx`).** `useWorkspace()` returns the active workspace's kind, modules and families. Today there is one, `personal`, and no provider is mounted. A business workspace is a new `WorkspaceKind`, modules listing it, and a `WorkspaceProvider` near the root; navigation and the dashboard follow without changes. No switcher UI exists until a second workspace does.
- **Families, not bars.** A new domain (business operations: inventory, clients, suppliers, invoices, projects, equipment) is a new family heading in the sidebar and the More page, never a new navigation bar or tab row.
- **Frames.** Desktop module routes use `<AppShell>` (`components/layout/AppShell.tsx`: sidebar plus content, module-scoped); a route layout is one line, plus any server guard. The phone has its own frames: `own` screens build their page under `/mobile`, `shared` screens get `<MobileScreen>` (phone type scale, table→card rules, bottom bar). Desktop and phone therefore evolve independently per module: a module can start `shared` and move to `own` without touching its desktop page.
- **Domain-free primitives (`components/ui`, plus `ConfirmDialog`, `MoreMenu`, `mobile/Sheet`, `mobile/SwipeRow`, `mobile/AddActions`).** They speak in roles, never in finance: `<Panel title description aside>` is a titled region; `<Figure label value note tone>` is a headline number whose `tone` is `positive` / `negative` / `neutral` (money in/out today, stock in/out or paid/overdue tomorrow); `<PanelGrid>` lays panels out on six columns. `<LoadError title onRetry>` is the one failed-load state (what failed, that nothing was lost, Try again; offline worded apart): a failed load never renders as zeros or as an empty state. `MonthSwitcher` is the one month control (phone feed, dashboard, budget). Finance-specific pieces (`TransactionSheet`, `BigAmount`, `CategoryGlyph`, charts) live in their module folders.
- **Overview pages are lists of panels.** The dashboard passes `<PanelGrid>` a list of slots `{ id, module, span, node }` (`narrow` 2/6, `half` 3/6, `wide` 4/6, `full`). A slot names the module whose data it shows and is dropped when the active workspace lacks that module; cross-module slots (net worth) name none. Any kind of content can be a slot: a chart, a list, a figure strip, a progress list.
- **Context actions.** The screen owns its actions, not the shell. A screen declares its creating actions with `useAddActions` (the phone bar's "+") and keeps its desktop button in `<DesktopOnly>`. Swipe and ⋯ menus carry row actions. So a new module brings its own "New invoice" without the shell knowing invoices exist.

**Adding a module:** routes under `src/app/<module>` with a one-line `<AppShell>` layout (and `/mobile/<module>`, or a `shared` entry in `app/mobile/(sections)`); one registry entry and its glyph in `ModuleIcon`; its `--mod-<id>` hue pair in `:root`, `.dark` and `@theme inline` (see the Module Hue Rule); its `nav.<id>` label in the dictionaries. Nothing else in the shell changes.

## Motion

Motion explains; it never decorates. Tokens and classes live in `src/app/globals.css` under "Motion".

- **Timing:** press 120ms, routine state 160ms, sheets in 240ms, anything leaving 180ms. Exits are quicker than entrances. Nothing waits on a delay.
- **Easing:** arrivals decelerate (`--ease-out`, cubic-bezier(0.22, 1, 0.36, 1)), departures accelerate (`--ease-in`). No bounce, no elastic, no stagger.
- **Where things come from:** sheets from the bottom edge (`.mm-sheet`), menus out of their ⋯ button (`.mm-menu`), dialogs settle 8px (`.mm-dialog`, `.mm-adaptive` for sheet-on-phone dialogs), revealed content eases 4px down from its trigger (`.mm-reveal`). Route changes only fade (`.mm-page`, via `app/template.tsx`), so moving between modules never feels slower.
- **Lists:** a removed row collapses its own height (`.mm-collapse`) so the list closes the gap; a new or restored row fades in where it lands (`.mm-row-in`).
- **Feedback:** bar buttons give 3% under the thumb (`.mm-press`); a two-way choice has one thumb that slides to the chosen side; progress fills glide 250ms (`.mm-progress`).
- **Haptics** (`lib/haptics.ts`, touch screens that support it): `tap` when a threshold is crossed (swipe action armed, item ticked, toggle changed), `success` when something is saved, `warning` when something is removed. Never on navigation or scrolling.
- **Reduced motion:** spatial movement becomes a fade of 160ms or less; the page fade, press scale, progress glide and skeleton pulse stop. Spinners keep turning, because they mean "working".

## Do's and Don'ts

### Do:
- **Do** put content on the canvas as rows and hairline-divided groups; use a 12px surface group only where the rows belong together.
- **Do** keep emerald to the primary action, focus, selection, the active state and money-in.
- **Do** colour amounts by direction: money-in green (#0d7a58 / #52c999), money-out red (#b91c1c / #f87171); use red also for errors and destructive actions.
- **Do** set every amount with tabular figures.
- **Do** give a new module one muted `--mod-<name>` pair (ink at 5:1 or better on white, lit shade for dark) and use it only on the module's icon and small markers.
- **Do** add a new domain as a module in `lib/modules.ts`, creating a new family for a new set of modules.
- **Do** step small sizes up once on phone, use 16px text in every phone input, and keep touch targets at 44px.
- **Do** support light and dark in every change, with dark as the default.
- **Do** keep the "M" mark as drawn.
- **Do** use 1.75-stroke inline SVG line icons, 16px in nav and 18–20px on phone.

### Don't:
- **Don't** wrap figures, charts or page sections in bordered cards, or tint stat tiles.
- **Don't** use decorative gradients anywhere.
- **Don't** use tracked-uppercase labels or eyebrows; labels are sentence case.
- **Don't** use emoji as interface icons. User-chosen emoji for accounts, categories and goals are data and stay.
- **Don't** go heavier than font-semibold.
- **Don't** use emerald as a background wash, a module colour or a decorative accent.
- **Don't** colour neutral figures blue or purple; they are plain ink.
- **Don't** add top-level chrome (bars, tab strips, header rows) for a new module.
- **Don't** use muted ink (#75767e) for small text on either canvas; it falls below 4.5:1 there.
- **Don't** put shadows on resting surfaces.
