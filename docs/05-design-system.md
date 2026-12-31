# Mostrar ERP + CRM: Design System (UI)

| | |
|---|---|
| Version | 0.1 |
| Date | 17 Nov 2026 |
| Reference app | **Mostrar Inventory**: https://mostrar-inventory.onrender.com (React + Radix UI + CSS Modules + Lucide icons). It is a **design showcase only**: we take its look, not its data or code. Tokens below were read from its live stylesheet; the screen patterns in section 5.8 were taken from its signed-in pages. |
| Related | [01-project-brief.md](01-project-brief.md) · [03-modules-spec.md](03-modules-spec.md) · [../CLAUDE.md](../CLAUDE.md) |

**The ERP must look and feel like Mostrar Inventory: production quality, calm, premium, jewellery-house.** Every screen uses the tokens and components in this document. No screen uses raw colours, raw font sizes or one-off components.

---

## 1. Design principles
1. **Quiet luxury.** Warm ivory canvas, deep navy ink, gold used sparingly as the one accent (active nav marker, selected tab, highlights). There are no gradients, no loud colours, and no decoration that does not carry meaning.
2. **Display serif for voice, sans for work.** The Marcellus serif is used for page titles and brand (stat numbers use IBM Plex Sans 500: Marcellus's round zero reads as "O", owner 29 Nov 2026). IBM Plex Sans is used for everything you read and type. IBM Plex Mono, small and uppercase, is used for labels, table headers and codes.
3. **Data first.** Tables, forms and numbers are the product. Numbers use tabular figures and align right. Status is a badge with a word, never colour alone.
4. **One clear action per area.** At most one primary (navy) button per page section; the rest are secondary or ghost.
5. **Works on a phone.** Every screen works at 375 px. Tables turn into flat rows of 2–3 lines, the sidebar becomes a drawer, and dialogs fit the screen.
6. **Light and dark.** Both themes ship from day one (user choice, defaulting to the system setting). In dark mode the accent becomes gold.
7. **Accessible.** Visible focus rings, a skip link, keyboard-usable everything (Radix primitives), WCAG AA contrast, and reduced-motion support.

---

## 2. Tokens

All tokens are CSS custom properties on `:root`. Dark values sit on `:root[data-theme="dark"]` and under `@media (prefers-color-scheme: dark)` when no theme is chosen.

### 2.1 Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f7f4ee` | `#0e131c` | Page canvas (warm ivory) |
| `--surface` | `#fff` | `#161d29` | Cards, tables, inputs |
| `--surface-raised` | `#fff` | `#1c2432` | Dialogs, menus, toasts |
| `--sunken` | `#f0ece4` | `#121823` | Table header, row hover, wells |
| `--line` | `#e3ddd2` | `#29323f` | Default borders and dividers |
| `--line-strong` | `#c5bdae` | `#434e5f` | Secondary button border |
| `--line-control` | `#8f8676` | `#6b7789` | Borders of inputs, selects and tick chips: at least 3:1 on `--bg`, `--surface` and `--sunken` (task H.5) |
| `--ink` | `#1a2130` | `#e9ebef` | Main text |
| `--ink-2` | `#525a68` | `#aab1bd` | Secondary text, labels |
| `--ink-3` | `#646c79` | `#8b93a1` | Hints, placeholders (reference `#6b7280` darkened for WCAG AA on `--bg`) |
| `--accent` | `#1c2638` | `#dcb766` | Primary buttons, links (navy in light, gold in dark) |
| `--accent-hover` | `#2b374e` | `#e8ca85` | Primary hover |
| `--accent-ink` | `#fff` | `#1a1408` | Text on accent |
| `--accent-soft` / `--accent-soft-ink` | `#e8eaef` / `#1c2638` | `#1b2b48` / `#9fbdf2` | Accent badge, info notice, Next line and selection background, and its text and icons. Slate blue in dark, so it never looks like a gold badge (task H.5) |
| `--gold` | `#85600f` | `#dcb766` | Gold text, selected tab underline |
| `--gold-soft` | `#f5ecd6` | `#322a18` | Gold badge background |
| `--ok` / `--ok-soft` | `#24704a` / `#dcefe3` | `#6cc592` / `#1c3226` | Success |
| `--warn` / `--warn-soft` | `#8c5b0d` / `#f6e9cf` | `#e4ae52` / `#3a2d15` | Warning (reference `#93600f` darkened for WCAG AA) |
| `--bad` / `--bad-soft` | `#a63a2f` / `#f7e1dd` | `#ec8f84` / `#3d2320` | Error, danger |
| `--bad-hover` / `--bad-ink` | `#8b2f26` / `#fff` | `#f2a79e` / `#2a0f0b` | Danger button |
| `--neutral` / `--neutral-soft` | `#565e6c` / `#eae8e3` | `#a6adb9` / `#252d3a` | Neutral badge |
| `--nav` | `#131a26` | `#0a0e15` | Sidebar background (dark navy in both themes) |
| `--nav-raised` | `#1f2938` | `#182030` | Active nav item background |
| `--nav-line` | `#263143` | `#1f2836` | Sidebar dividers |
| `--nav-ink` / `--nav-ink-muted` | `#c9cfd9` / `#8b94a3` | same | Sidebar text |
| `--nav-highlight` | `#dcb766` | same | Gold active marker and active nav text |
| `--focus-ring` | `#9a7222` | `#c9a24a` | Outline of the focused control: at least 3:1 on every background, the sidebar too. It is a colour, never a `box-shadow` value |
| `--scrim` | `#0a0e158c` | `#000000a6` | Behind dialogs and drawers |

### 2.2 Typography

| Token | Value | Use |
|---|---|---|
| `--font-display` | `"Marcellus", "IBM Plex Sans", "Segoe UI", system-ui, sans-serif` | Page titles, brand, login tagline. Digits and ₹ in a title come from IBM Plex Sans by themselves: `styles/marcellus.css` leaves them out of the font's `unicode-range` |
| `--font-body` | `"IBM Plex Sans", "Segoe UI", system-ui, sans-serif` | All body text, inputs, buttons |
| `--font-mono` | `"IBM Plex Mono", ui-monospace, Consolas, monospace` | Table headers, nav group labels, document numbers, codes |

| Size token | Value | Use |
|---|---|---|
| `--text-xs` | 0.75rem (12px) | Badges, table headers, captions |
| `--text-sm` | 0.875rem (14px) | Tables, labels, buttons, inputs |
| `--text-md` | 0.9375rem (15px) | Body (default) |
| `--text-lg` | 1.125rem (18px) | Card titles |
| `--text-xl` | 1.5rem (24px) | Section titles, brand name |
| `--text-2xl` | 2rem (32px) | Stat values, dialog-free page titles |

- **Page title:** display font, `clamp(1.75rem, 1.5rem + 1vw, 2.25rem)`, line height 1.15.
- **Weights:** 400 and 500 only (600 only for the IBM Plex Sans emphasis case). Marcellus has a single weight.
- **Table headers and nav group labels:** mono, `--text-xs` (nav groups 0.6875rem), uppercase, letter-spacing 0.04em (tables) / 0.1em (nav).
- **Numbers:** `font-variant-numeric: tabular-nums` in tables, totals and stats. Money is formatted `₹1,21,422.00` (en-IN), always in IBM Plex Sans, never mono: a list column gives `money: (row) => amount` and `DataTable` does the rest (end aligned, one line, `—` without an amount).
- **`styles/contrast.test.ts`** works out the contrasts above from `tokens.css` and keeps its two dark blocks the same.
- **Fonts are self-hosted** (woff2, `font-display: swap`); there are no runtime calls to Google Fonts.

### 2.3 Space, radius, shadow, motion

| Group | Tokens |
|---|---|
| Space | `--space-1` 4px · `--space-2` 8px · `--space-3` 12px · `--space-4` 16px · `--space-5` 24px · `--space-6` 32px · `--space-7` 48px |
| Radius | `--radius-sm` 4px (badges) · `--radius-md` 8px (buttons, inputs, nav items, toasts) · `--radius-lg` 14px (cards, dialogs) |
| Shadow | `--shadow-sm` (cards) · `--shadow-md` (menus) · `--shadow-lg` (dialogs, toasts); darker values in dark mode |
| Motion | `--motion-fast` 0.12s (hover) · `--motion-base` 0.22s (enter, drawer, tabs) · `--ease` `cubic-bezier(.2,0,0,1)`; everything turns off under `prefers-reduced-motion` |

---

## 3. Layout (app shell)

| Part | Spec |
|---|---|
| **Sidebar** | Fixed left, width `--sidebar-width` 268px; collapses to a **rail** of `--sidebar-rail` 68px (icons only, labels fade out). Background `--nav`. Brand at top: the joined logo, the M mark followed by "OSTRAR" (`assets/brand/logo-cream.svg`, the website's lettering; owner, 30 Dec 2026) + small uppercase mono tag "ERP". The rail shows the gold-ringed M alone. |
| **Nav** | Groups with mono uppercase labels (for example SALES, OPERATIONS, FINANCE, ADMIN). Items are 36px high with a Lucide icon + label. The **active item** gets a `--nav-raised` pill that slides between items, a **3px gold bar** on its left, and gold text. Only items the user has permission for are shown. |
| **Top bar** | Sticky, 60px, `--surface` with a bottom line. **Left:** sidebar collapse button (panel icon), then breadcrumbs (`Dashboard › Sales › Quotations`, current page in `--ink` 500, earlier crumbs in `--ink-2`). **Right:** global search, the user's branch (a label, no switching: owner 29 Nov 2026), notifications bell, a **connection status** ("● Connected" with a green dot; amber when reconnecting), theme button (monitor icon = follow system / sun / moon), and a round initials avatar that opens the user menu (name, role, branch, sign out). |
| **Main** | Max width 1400px, centred; padding `--space-6` / `--space-5`, and `--space-7` at the bottom; a gentle enter animation on page change. |
| **Breakpoints** | ≤1279px: sidebar starts collapsed (rail). ≤1023px: two-column layouts become one. ≤900px: sidebar hidden, opens as a **drawer** from the menu button. ≤640px: tables become flat rows, cards have 16px padding, dialogs go nearly full-width. ≤480px: tighter padding. |
| **Skip link** | "Skip to content" is the first focusable element. |

### Navigation groups for the ERP
| Group | Items |
|---|---|
| Overview | Dashboard |
| Sales | Leads, Follow-ups, Customers, Site designs, Quotations, Orders, **Catalogue** (Products, Design library) |
| Operations | **Production** (Board, Job cards, Dispatch), **Stock & buying** (Materials, Purchase orders, Goods receipts, Suppliers) |
| Finance | **Money in** (Outstanding, Invoices, Receipts, Credit notes), **Money out** (Payables, Supplier bills, Supplier payments, Expenses) |
| Insights | Reports |
| Admin | **Settings** (Settings, Data import), System (Super Admin only) |

Task G.7: the names in brackets are pages shown as **tab links** above the page title, on lists only (not on a record). Each needs its own right; the item opens the first page the person may see; with one page there is no tab row, and the item keeps its name.

---

## 4. Components

Built in `frontend/src/shared/ui/`, one folder per component, styled with **CSS Modules** that use only the tokens above. Interactive pieces are built on **Radix UI** primitives (dialog, dropdown menu, popover, tabs, select, checkbox, switch, tooltip, toast) for accessibility.

| Component | Variants and rules |
|---|---|
| **Button** | `primary` (accent background, `--accent-ink` text), `secondary` (surface + `--line-strong` border, sunken on hover), `ghost` (no background, `--ink-2`), `danger`. Sizes `md` (40px) and `sm`. Radius 8px, weight 500, `--text-sm`. A loading state shows a spinner and keeps the width. Icon + label, or icon only with `aria-label`. |
| **Field** | Label (500, `--text-sm`) + required mark + control + hint (`--ink-3`) + error (`--bad`, with icon). Inputs are 40px, white surface, 1px `--line-control` border, radius 8px, gold focus ring. A `Select`'s `className` sizes its whole box, arrow included. Textarea, select, date field, number field (right-aligned, tabular), money field (₹ prefix), password field (`PasswordInput`: eye button to show or hide, `aria-pressed`). |
| **Checkbox** | Native tick box with its label and an optional grey hint line (`Checkbox`), gold when ticked, gold focus ring. Works with React Hook Form's `register`. |
| **Choice chips** | Pick one of 2–5 short options with one tap (`ChoiceChips`, a Radix radio group drawn as rounded chips, optional icon); the picked chip is gold-tinted with a gold border; arrow keys move between chips. `size="sm"` beside other small buttons. Longer lists use a Select. First use: "How" in the Follow-up done box (task 1.3). |
| **Picture tiles** | Pick one of a few things by its picture, for people who read little (task F.53). `PictureTiles`: a Radix radio group of tiles, an SVG picture first, a short name under it, an optional quieter second line; the picked tile has a gold border and a tick; arrow keys move. `PictureButton`: the same tile as a button that does something at once (add this unit); grey when it cannot. Pictures use tokens for their colours. First use: Make my shop, the unit buttons and the theme of a shop design. |
| **Swatch picker** | Pick a palette colour with one tap (`SwatchPicker`, a Radix radio group of 32 px round swatches); the first swatch is faded with a diagonal line and means "use the default" (the theme's colour, or the shop's), and the picked colour's name shows under the row; the picked swatch gets a gold ring; arrow keys move. There is no free colour picking (docs/06 §5.5). First use: the Look card and unit finishes of a shop design (task D.4). With `defaultTrue` the first swatch shows its real colour at full strength inside a dashed ring (counter screen, where the default is a colour you see). |
| **Card** | Surface, 1px `--line`, radius 14px, `--shadow-sm`. Header (title in `--text-lg` + description + actions) and body. **Stat card:** 44px round icon tile (default, warn, bad or neutral tint), label in `--ink-2`, value in IBM Plex Sans 500 with tabular numbers, at `--text-2xl` on a wide card and down to `--text-lg` on a narrow one (sized from the card's own width, so ₹1,48,240 or ₹1,23,45,678 never runs out of the card; 30 Nov 2026). A card narrower than 11rem inside (two per row on a phone) leaves the icon out. |
| **Badge** | `ok`, `warn`, `bad`, `neutral`, `accent`, `gold`. Soft background + strong text from the same pair, radius 4px, `--text-xs`, weight 500, optional leading dot or icon. Every document status maps to one variant (table in 5.4). |
| **Table** | Full width, `--text-sm`, tabular numbers. Header row: `--sunken`, mono uppercase `--text-xs`, `--ink-2`. Cells: padding 12px/16px (12px/12px up to 1400px wide), top border `--line`, row hover `--sunken`. Numbers and actions align end. **≤640px: flat rows with a line between them, no card in a card** (task H.7; replaces the cards of F.38). Each column has a phone role, `phone`: `title` (first line, bold), `status` (top right), `amount` (right, bold), `plain` (a small grey value), `fact` (the header word and the value), `actions` (bottom right) or `hidden`. Left out: `primary` is the title, the columns `status` and `actions` take those roles, everything else is a `fact`. Hide what the title already says, so a row stays 2–3 lines. A cell that is empty or "—" is left out: return the plain `'—'`, not a dash inside a span. When the title is a link (or a button), a tap anywhere on the row opens it; other links and buttons in the row keep their own tap. The table roles stay, so a screen reader still reads a table. Built on **TanStack Table** (sorting, column visibility, selection). Empty and loading rows use the State component. |
| **A list inside a record that stops at its limit** (`FirstShown`, `shared/records`, task J.5) | The line under a record's tab list (it has no pages) when there are more rows than it shows: *First 100 of 140 shown. Open the full list*. Always use it there, so a short list is never taken for the whole |
| **Lines table** (`LinesTable`, `LineCell`, task H.5) | The lines inside a form or a record (order lines, components, bills). Same header as Table; at 640 px each line is a block: a line to read has one value per row, the word on the left and the value on the right; a line with boxes to fill has two per row, each under its word. The HSN/SAC code stands under the item, never in its own column. The page writes its own rows. `columns` are header words or `{ header, num }` (a false one is left out); each `LineCell` takes `label` (shown on phones), `num`, `wide` (the name of the line, across the card) or `total` (what the line comes to, bold on phones). |
| **Page pieces** | `shared/ui/page.module.css`: the small classes many pages share (form cards and grid, totals, document number, notes, links). A class used by one module stays in that module. |
| **Date range** (`DateRange`, task H.7) | The one date filter of every list and of Reports, in place of two date boxes: a button that says the range ("This month", "01-Nov-2026 to 15-Nov-2026") and opens This month, Last month, Last 3 months (this month and the two before), All dates, and From / To for other dates. Whole calendar months in Indian time; no financial years. Typed dates apply at once; when From is after To it says so and the list keeps the dates it had. `bothNeeded` leaves out All dates (Reports). The page keeps its own `from` and `to` filters. A form with date fields still uses Field. |
| **Toolbar** | Lines up with both edges of the table. Search (170 to 340 px wide), filters, then on the right `tools` (Clear filters, Columns, Export) and `actions` (a "New …" button). One line at 1280 px where they fit; when they do not, the tools move together to a second line. **≤640px:** search and one **Filters** button on one line; filters **and tools** open under it (H.7). `filtersOn={filtersOn(list.filters, DEFAULTS)}` puts the number of filters in use on that button (a date range counts as one); `actions` always stay in view. A select that *is* the page's navigation (Settings → Lists) stands above the toolbar, not in it. |
| **Pagination** | Summary ("1–25 of 214"), page buttons, page-size select. |
| **Page titles** (task H.5) | The browser tab says the record or page, its list and the app: "SO/0012 · Orders · Mostrar ERP". `Breadcrumbs`, `AuthLayout` and the route's `crumbs` set it; nothing to add per page. The customer's shared design page says "Your shop design" and the company's name, never ERP. A new page takes the focus (`main`), unless it focuses a field itself. |
| **Page header** | Display-font title, one-line description in `--ink-2`, and actions on the right (wrapping under the title on phones). Lists and forms; the page of one record uses the Record header. |
| **Record header** (`RecordHeader`, task H.8) | The heading of **every record page**, under the breadcrumbs. `title`: who or what it is about (customer, supplier, material, product; an expense shows its head, a lead without a business name its contact), in the display font, two lines at most, then **Full name** opens the rest. Under it `number` (mono), `badge` and at most three `facts` (small label + value; money with `formatINR`, a small Badge for Late, Overdue or Low). `actions`: secondary buttons and More only; the one primary button is in the Next step line. Five buttons or more (fewer on narrower screens) get a line of their own. It stays under the top bar; on phones only the name, number and facts stay, and the buttons are one row that scrolls away, sideways when there are many (its right edge fades while there are more). A fact in the header is not repeated in the Summary card. `recordHeaderEveryPage.test.ts` fails when a record page has none. |
| **Tabs** | Text tabs in `--ink-2`; the selected tab gets `--ink` text and a **2px gold underline**. In a row that scrolls sideways the selected one is brought into sight (`useSelectedInSight`, also the Settings sections). Used on detail pages (for example Order → Lines, Design, Job cards, Receipts, Invoices, Dispatch, Activity). |
| **Tab links** | The look of Tabs for pages with their own address (`TabLinks`, task G.7): real links in a `nav`, above the page title. They wrap on a phone, so every page stays in sight. Used by the menu's grouped pages (`app/shell/SectionTabs`). |
| **Dialog** | Scrim `--scrim`; content on `--surface-raised`, radius 14px, `--shadow-lg`, width min(480px, 100vw − 2rem) (wide variant 720px; `roomy` 1200px, the whole screen on phones, for a box with a live 3D picture beside its choices, task F.53); header with title, description and a close button; footer actions aligned end, always in sight while a tall box scrolls (only under 420px of height, a phone with its keyboard open, does it scroll with the fields); a rise animation. **A tap outside does not close it** (task F.48: it lost typing); Esc, Cancel and × do. A box that edits a record keeps the record as it was when it opened (`useState(live)`), so its Save sends that version. Confirm dialogs for destructive actions use a danger button with a specific verb ("Cancel invoice"); deleting a saved record uses `ConfirmDelete`. The element marked `data-first` gets the first focus when the safe choice is not the first field. |
| **Focus after a box** (task H.5) | Closing a Dialog, Drawer, the search or Present gives the focus back to what opened it, or to the More button of the menu it was in, or to the page when that is gone (`useReturnFocus`). Nothing to pass; `returnTo` only names another button. |
| **More menu** | `MoreMenu`: a secondary button "More" that opens a menu of the rarely used actions of a page (icon + label, 44px rows). In a list row with more than one action: `row` = the name of the row, and the button is only three dots, so it always fits. Header rule: one primary button (the next step), the other steps as secondary buttons, rare ones in More. The quotation page keeps its full row of buttons (the client likes it). |
| **Drawer** | Mobile navigation and side panels (for example quick-view a lead). |
| **Toast** | Bottom-right stack; raised surface, radius 8px, `--shadow-lg`; success and error icons; at most 3 on screen (the oldest leaves first); success and info go after 3 s (counted by the app, also while the window is not focused), errors go after 8 s (changed 18 Dec 2026, task F.8); × closes any sooner. |
| **State** | Empty, error and loading states with an icon, title, one-line description and an optional action; skeleton rows for loading lists. |
| **Record error** (`shared/records/RecordError`, task H.5) | A record or form page that could not load. 403 and 404 say it may be deleted or not for this person; anything else says to check the connection and offers **Try again**. Props: `title`, `error`. |
| **Spinner (loader)** | The Mostrar "m" mark (`assets/brand/mark-navy.png` used as a mask), pulsing gently, in the text colour (navy in light mode, cream in dark, white on a primary button). Used in buttons, boxes and the 3D view; a page that is loading shows it centred at 48 px (`PageSkeleton`). Decided by the owner 17 Dec 2026, replacing the circle spinner and the page skeleton. |
| **Notice** | Inline info or warning box with an icon (for example "Unpublished website changes", "Advance not received"). |
| **Next step** (`NextStep`, task G.1) | One line right under a record's heading: **Next:** what to do, with the page's one primary button · **Waiting for** who: for what · **All done.** with a way on · **Stopped.** (neutral, no green tick) for a record that was cancelled, lost, rejected or switched off (task H.5; `isFinished` covers both ends). Worked out from the record's status and the person's rights, never typed. The words and the button always name the same step, so the header keeps only secondary buttons and More. On phones the button takes its own full-width row. **On every record page (task G.6)**: each has a pure `…Next.ts` function over all its statuses, tested for each right; `useWho()` names who else may do a step; `OrderNextStep` is the line of a finished record of an order. `nextStepEveryPage.test.ts` fails when a record page has none (products and suppliers are lists, not work). An empty list says how its first record is made, or who makes it. |
| **Permission matrix** | The Settings → Roles grid: roles as columns, modules × actions as rows, centred checkboxes in 96px cells, a sticky first column, and a sticky header (the reference app already has this pattern). |
| **Image gallery and upload** | Thumbnails, main figure, lightbox with zoom; drag-and-drop upload area with title and description; image slots for products, designs and installation photos. |
| **Swatch / material picker** | Colour and finish swatches (Ivory, Midnight, Plum, Emerald…) and material options, matching the reference app. |
| **Status steps** | Horizontal steps with dots for production stages and document progress (Quotation → Order → Production → Dispatch → Invoice → Paid). The row scrolls the current step into view on narrow screens. |
| **Avatar menu** | Initials avatar, name, role and branch, Change password, Sign out (built in task 0.5; the theme button sits beside it in the top bar). |
| **Health dot** | Small status dot for API and database connection (Super Admin system screens). |

---

## 5. Page patterns

### 5.1 List page
Page header (title, description, "New …" primary button) → toolbar (search, filters; "Columns" and "Export" on the right; "Clear filters" when filtered) → table (click a header to sort on the server) → pagination. No saved filters (decided 19 Nov 2026): the last search, filters, sort, page size and columns are remembered on that device. On phones the table becomes flat rows, at least five to a screen on Leads, and the filters, Columns and Export fold behind a **Filters** button that shows how many filters are on (H.7, changes F.38). Built with `useListState`, `DataTable`, `DateRange`, `ColumnChooser`, `ExportButton` (task 1.1). While the page scrolls, the toolbar and the table's header row stay under the top bar and the pagination bar stays at the bottom (above 640 px; on phones the list scrolls as one). A table wider than its card keeps its sideways scroll and its header scrolls with it (UX task, 9 Dec 2026).

### 5.2 Detail page
Breadcrumbs → `RecordHeader` (name large; number in mono, status badge and up to three key facts under it; actions: Edit, PDF, Send on WhatsApp, more menu; task H.8) → Next step → status steps → two columns on desktop (main tabs on the left, summary card on the right: customer, totals, dates) → one column at ≤1024px with the main content first and the summary under it (changed 23 Dec 2026, F.38). The header stays under the top bar while the page scrolls; on phones its buttons scroll away. The browser tab still starts with the document number (from the breadcrumbs). Facts per page: lead: contact, follow-up, assigned to · customer: owed, overdue, salesperson · site design: floor, salesperson · quotation: total, valid till, salesperson · order: total, balance, promised · job card: job, target date · challan: deliver to, date, boxes · installation: planned, fitted on, fitted by · invoice: total, balance, due · credit note: total, off the invoice, date · material: stock, minimum, stock value · purchase order: total, date, expected · goods receipt: date, supplier invoice · supplier: contact, place, payment terms · supplier bill: total, balance, due · supplier payment: amount, date, paid by · expense: amount, date, paid to · product: price, category. Receipts have no page of their own. Tabs reopen on the last tab used for that kind of record (`Tabs remember`).

### 5.3 Form page / dialog
- **Short forms (5 fields or fewer)** open in a dialog.
- **Long forms** are full pages, in sections (cards with titles) and a two-column grid on desktop (one on phones).
- A sticky footer bar holds Save (primary) and Cancel (ghost). Forms with lines show the grand total in it (`SaveBar summary`), so it is seen while editing lines. "Unsaved changes" shows only after something was typed; a new form that can be saved as it opens passes `canSave`.
- Dialogs with fields save on Enter (`Dialog onSubmit`).
- The shop design editor also has lasting **Undo** and **Redo** arrows (task F.53, `useDesignHistory`, 30 steps).
- Removing a row inside a form that is not saved yet happens at once, with **Undo** in the toast (12 s), never a confirm dialog. Deleting a saved record keeps its confirm. A saved step that can be taken back (Start and Done on the Production board) also happens at once with **Undo**.
- Errors are inline beside the field, with a summary notice at the top when there are several.
- Unsaved changes warn before leaving the page.

### 5.4 Status → badge mapping

| Badge | Statuses |
|---|---|
| `neutral` | Draft, New, Open, Waiting, On hold, Hidden |
| `accent` | Sent, Contacted, Confirmed, In production, In design, Raised, Approved (PO) |
| `warn` | Pending approval, Changes asked, Part paid, Part received, Due soon, Low stock, Unpublished |
| `ok` | Approved, Won, Paid, Done, Delivered, Installed, QC passed, Visible |
| `bad` | Lost, Rejected, Cancelled (in every module), Expired, Overdue, Late, Rework |
| `gold` | Featured, Converted, VIP customer |

While the names from Settings load, a status reads as its key in words ("On hold"): `shared/lib/statusName.ts`.

### 5.5 Dashboard
*Changed 25 Dec 2026 (task H.9; replaces the rows of stat cards).* The page answers "what do I do now?" from the top down:
1. **Needs attention** (`features/dashboard/attention.ts`): one line per thing to do: icon (red tint = late or at risk, gold = the rest), what, how late, chevron; the whole line opens the page to do it on. The lines come from the person's alerts and from the dashboard's own figures. Up to two alerts of a kind are named; more become one line with the total. Most urgent topic first, 8 lines, then **Show all**. Two columns from about 900 px. Nothing to do: one calm line.
2. **One card per area**: Sales, Production, Stock, Money. Each figure is a row (label, small footnote, number at the right) that opens the list it counts. A number is red or amber only when it needs someone; a **zero is grey and small, without its footnote**.
3. **Sales by month** (`BarChart`, 176 px) and the breakdowns (name, bar, number on one line). Parts with nothing in them are left out.

Cards share each row and fill it (flex), so the page is complete for a person with one area as well; a part the person may not see leaves no frame.

### 5.5a The customer's 3D link (`/view/<key>`, task H.10)
The one page customers open themselves, so it is quieter than the app: a `--nav` bar with the company logo on a light plate (its name in the display font when there is no logo) and **Call us** / **WhatsApp**; the shop's name in the display font; **Walk** and one gold **Present** button (`--nav` on `--nav-highlight`, the same in light and dark); the 3D view in all the room that is left, edge to edge on phones; one small line with the end date and the design sheet PDF. Every button is 44 px, with a mouse too. No app words and no document numbers. It follows the device's light or dark setting (no theme button).

### 5.6 Production board (phone-first)
Stage columns become a horizontal scroll of stage chips on phones. Two chips above them choose *All jobs* or *Late (n)*; on Late a phone lists every stage that has a late job, under its name (task J.4). Job cards show customer, target date and a late badge with the reason, with a full-width **"Move to <next stage>"** button. Tap targets are at least 44px.

### 5.7 Login and setup wizard
A split screen like the reference app: a left `--nav` panel with brand, gold line-art illustration (diamond / necklace bust) and a display-font tagline; a right ivory panel with the form. The setup wizard uses the same layout with numbered steps.
Built once as `shared/ui/AuthLayout` (props: `title`, `description`, `eyebrow`, `aside`, `width` "narrow" 400px for sign-in and password change, "wide" 560px for the wizard). Below 900px the navy panel becomes a brand bar and the illustration, tagline and step list are hidden. The sign-in form: email or mobile number, password with eye button, "Keep me signed in" with a hint, "Forgot password?" text button that opens an info Notice, full-width primary **Sign in**. Refusals show a `bad` Notice ("Email, mobile number or password is wrong."), or a `warn` Notice titled "Account locked".

### 5.8 Reference screens (copy these patterns)
Taken from the signed-in Mostrar Inventory pages. Each ERP screen in brackets uses the same pattern.

| Reference screen | Pattern to copy | ERP screens that use it |
|---|---|---|
| **Dashboard** | Big Marcellus page title + one-line description. Stat cards in rows of 4, each with a **44px round icon tile** (gold-soft background, gold Lucide icon; red tint for "out of stock" style warnings, grey for neutral), a small label and a large number (IBM Plex Sans 500). **Section headings** in the display font (`--text-lg`) group the rows (for example "Images and 3D Models", "Low Stock Summary"). Below them, two cards side by side (a recent-activity list and a distribution chart). | The ERP dashboard keeps the title, icons and cards but not the rows of 4: see 5.5 (task H.9) |
| **All Products (list)** | Title + description, with the **primary "+ Add product" button top-right**. One card holds the toolbar (search with icon, then 3–4 filter selects and a sort select in one row, a "Show inactive" checkbox below) and the table. The table has a 40px rounded **thumbnail** column, the name as an **underlined link**, the code in **mono uppercase**, plain-text columns, a **status badge**, and a "View" text link in the last column. | Leads, Customers, Products, Quotations, Orders, Invoices, Materials, Suppliers… |
| **Product details** | Display-font title (the record name), a **secondary "Edit" button with a pencil icon** top-right. Two columns: a **wide left card** (gallery: large image, file name and size, "Main image / Replace / Remove" small ghost actions) and a **right column of cards**. The info card shows **key–value rows** (label in `--ink-2` on the left, value right-aligned, codes in mono, status as a badge). Further cards follow (for example a 3D model viewer on a dark panel). | Customer 360, Quotation, Order, Job card, Invoice detail (main content left, summary card right) |
| **Users & Roles** | A card per block, each with a **card header (title left, action right)**. The Users table has a status badge and "Edit / Reset password" ghost icon-links on the right. **Roles and permissions** is a matrix: permissions as rows, roles as columns, centred checkboxes; the Super Admin column is ticked and greyed (cannot change); **"Save permissions" stays disabled until something changes**, with the note "Changes apply as soon as you save". | Settings → Users, Settings → Roles & permissions |
| **Stock Inward (form)** | A card titled "Movement details" holding the form in a **two-column grid** (one column on phones). Labels sit above the inputs; a **red asterisk** marks required fields; **hints** sit under the inputs in `--ink-3` ("Such as an invoice or delivery number"). Date fields default to today. A searchable picker narrows a long select ("Find a product" → "Product and size (72)"). | Goods receipt, Material issue, Receipt, Expense, Follow-up, Lead form |
| **Settings** | Cards side by side (for example "Company" wide on the left, "Limits" narrow on the right), each field with a hint ("Not set until you enter it."). **One "Save settings" button under the cards**, disabled until a value changes. | Every Settings section |
| **Sign in** | Split screen: dark navy left panel (brand, gold line-art diamond, Marcellus tagline at the bottom), ivory right panel with a narrow form (title, one-line description, full-width primary button). | Login, first-time setup wizard |

### 5.9 Site designer (3D workspace)
A full-screen workspace instead of a normal page, built for tablets in landscape:
- **Top bar:** design no., customer, floor, revision badge, a step strip (Floor plan · Units · Theme · Props · Show · Quote) and a primary **Make quotation** button.
- **Left panel** (collapsible, a drawer on narrow screens): the inputs for the current step, with mm number fields that have large tap targets (44 px or more), and +/- steppers.
- **Centre:** the canvas on a dark `--nav` background, so velvet and gold read correctly. View switch: Plan · Elevation · 3D · Walk. Every gesture also has a button.
- **Right panel:** live counts by prop and the selected unit's details.
- **As built (UX task, 9 Dec 2026):** the editor page uses `shared/ui/Workspace`. From 900 px the page does not scroll: the editor card (tabs Shop · Walls & openings · Units · Props, stuck at its top; each wall's header sticks while its units scroll) scrolls inside itself and the 2D/3D/Walk/Elevation card fills the height between the top bar and the Save bar. Below 900 px there is one page scroll: the preview sticks under the top bar at 40% of the screen and the tabs stick under it. The prop count is at the end of the Props tab. From 900 px the page uses `PageHeader compact` (smaller title, customer on the same line, less room around it) and `SaveBar compact` (slimmer), so the cards fit a 1536 × 690 screen (125% zoom on 1920 × 1080) without scrolling.
- **As built (F.29, 23 Dec 2026):** the two columns are equal from 900 px. `Workspace previewOnly` puts the editor away and gives the preview the whole width (*Hide the boxes* / *Show the boxes* in the view's own bar); a validation error on Save brings the editor back.
- **As built (F.27, 23 Dec 2026):** `LeaveGuard` (in `SaveBar`) also registers unsaved work (`shared/lib/unsavedWork.ts`), so a session that ends shows the *Sign in again to keep your work* box instead of the sign-in page. A form whose save failed keeps `root.save` set, so leaving still asks. A page that moves to its own new address after a first save navigates with `state: { samePage: true }`, and `AppShell` then keeps it on screen.
- **As built (F.41, 23 Dec 2026):** at 640 px and narrower the editor page gives the list about 45% of the screen: picture 35% (`--ws-share` in `Workspace`), tabs 40 px high, `SaveBar compact` on one row. A disabled button is the same faded grey in every variant, never a faded accent.
- **As built (F.39, 23 Dec 2026):** `scene/PresentView` is a full-screen Radix dialog over the 3D canvas: title and note top left, *Pause / Play tour* and ✕ top right, on `--surface` chips. With reduced motion it opens paused. **Present** is the one primary button in the view's bar.
- **As built (F.40, 23 Dec 2026):** the design page's header has one main button and **More** at ≤640 px, two buttons and **More** when wider. On the Props tab the props come first and *Bases and trays* is one closed row (`.moreOptions`) with its counts in the label.
- **Show mode** hides all panels for the customer, leaving only the view switch and an Exit button.
- 2D plan and elevation drawings use the print identity: thin `--ink` lines, gold section labels, and mm dimensions in IBM Plex Mono.
- The concept is in `docs/samples/site-designer/concept-3d.html`.

---

## 6. Printed documents (PDF)
Quotations, invoices, job cards, challans and purchase orders use the same identity:
- Marcellus for the document title and company name; IBM Plex Sans for body text; IBM Plex Mono for document numbers and HSN codes.
- Navy ink, gold hairlines, ivory-free (white paper).
- The Mostrar logo top left: the M mark followed by "OSTRAR" (owner, 30 Dec 2026). It is the picture uploaded in Settings → Company; the file is `docs/samples/mostrar-logo-full.png`.
- Tables use the same header style (uppercase, small, mono).

Exact layouts follow Mostrar's samples (build tasks 1.9, 2.3, 4.1).

---

## 7. Writing in the UI
- Sentence case everywhere ("Create quotation", not "Create Quotation").
- Buttons start with a verb: "Send on WhatsApp", "Record payment", "Move to finishing".
- Errors say what happened and what to do: "Mobile number already belongs to Ruby Jewels. Open that lead?"
- Empty states invite: "No leads yet. Add your first enquiry."
- Dates are `17-Nov-2026`; money is `₹1,21,422`; document numbers are in mono (`QT/0118`).

---

### Touch screens (task F.48)
Under `@media (pointer: coarse)` `--control-md` and `--control-sm` are both **44px**, a bare `button` is at least 44px high, and every `input`, `select` and `textarea` has **16px** text (an iPad zooms the page in on smaller text). A mouse keeps 40px and 32px. Size a control with these tokens, never with a fixed px height; a control that must stay small to the eye gets a larger `::after` tap area (Table sort button, Toast ×).

### Forms and refreshed data (task F.48)
A page shows its load error only when it has no data (`isLoadingError`, never `isError`). A form fills itself from `useFormBase(latest, id)`: a newer copy from the server waits while something is typed. A refused save goes through `saveProblem`, which always returns a message.

## 8. Quality bar (checked on every screen before a task is done)
1. Uses only tokens and shared components: no raw hex, px font sizes or one-off buttons.
2. Looks right in **light and dark**.
3. Works at **375px, 768px, 1280px and 1440px**.
4. Keyboard: every action is reachable, the focus ring is visible, dialogs trap focus and Esc closes them.
5. Loading, empty and error states are all designed (no blank areas).
6. Numbers are tabular and right-aligned; statuses use the badge mapping.
7. Contrast meets WCAG AA (check gold text on ivory especially).
8. Side-by-side with Mostrar Inventory, it looks like the same product.
9. **Number boxes** (sizes, quantities, money, counts) use `NumberInput`, `MoneyInput`, `LengthField`/`LengthInput`, or an `Input` with `inputMode="numeric"`/`"decimal"`, so tablets and phones open the number keypad. `installNumberKeys` (`shared/ui/Field/numberKeys.ts`, started once in `main.tsx`) then gives every such box Next/Done on the keypad, Enter to the next box (the last box saves as before), and scrolls the box clear of the keypad and sticky bars on touch screens. Nothing to add per page (task E.3).
