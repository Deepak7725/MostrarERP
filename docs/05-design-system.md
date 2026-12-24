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
5. **Works on a phone.** Every screen works at 375 px. Tables turn into stacked cards, the sidebar becomes a drawer, and dialogs fit the screen.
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
| `--line-strong` | `#c5bdae` | `#434e5f` | Input borders, secondary button border |
| `--ink` | `#1a2130` | `#e9ebef` | Main text |
| `--ink-2` | `#525a68` | `#aab1bd` | Secondary text, labels |
| `--ink-3` | `#646c79` | `#8b93a1` | Hints, placeholders (reference `#6b7280` darkened for WCAG AA on `--bg`) |
| `--accent` | `#1c2638` | `#dcb766` | Primary buttons, links (navy in light, gold in dark) |
| `--accent-hover` | `#2b374e` | `#e8ca85` | Primary hover |
| `--accent-ink` | `#fff` | `#1a1408` | Text on accent |
| `--accent-soft` | `#e8eaef` | `#322a18` | Accent badge and selection background |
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
| `--scrim` | `#0a0e158c` | `#000000a6` | Behind dialogs and drawers |

### 2.2 Typography

| Token | Value | Use |
|---|---|---|
| `--font-display` | `"Marcellus", "Cormorant Garamond", Georgia, serif` | Page titles, brand, login tagline (not numbers) |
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
- **Numbers:** `font-variant-numeric: tabular-nums` in tables, totals and stats. Money is formatted `₹1,21,422.00` (en-IN).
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
| **Sidebar** | Fixed left, width `--sidebar-width` 268px; collapses to a **rail** of `--sidebar-rail` 68px (icons only, labels fade out). Background `--nav`. Brand at top: gold-ringed mark + "Mostrar" in display font + small uppercase mono tag (for example "ERP"). |
| **Nav** | Groups with mono uppercase labels (for example SALES, OPERATIONS, FINANCE, ADMIN). Items are 36px high with a Lucide icon + label. The **active item** gets a `--nav-raised` pill that slides between items, a **3px gold bar** on its left, and gold text. Only items the user has permission for are shown. |
| **Top bar** | Sticky, 60px, `--surface` with a bottom line. **Left:** sidebar collapse button (panel icon), then breadcrumbs (`Dashboard › Sales › Quotations`, current page in `--ink` 500, earlier crumbs in `--ink-2`). **Right:** global search, the user's branch (a label, no switching: owner 29 Nov 2026), notifications bell, a **connection status** ("● Connected" with a green dot; amber when reconnecting), theme button (monitor icon = follow system / sun / moon), and a round initials avatar that opens the user menu (name, role, branch, sign out). |
| **Main** | Max width 1400px, centred; padding `--space-6` / `--space-5`, and `--space-7` at the bottom; a gentle enter animation on page change. |
| **Breakpoints** | ≤1279px: sidebar starts collapsed (rail). ≤1023px: two-column layouts become one. ≤900px: sidebar hidden, opens as a **drawer** from the menu button. ≤640px: tables become cards, dialogs go nearly full-width. ≤480px: tighter padding. |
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
| **Field** | Label (500, `--text-sm`) + required mark + control + hint (`--ink-3`) + error (`--bad`, with icon). Inputs are 40px, white surface, 1px `--line-strong` border, radius 8px, gold focus ring. Textarea, select, date field, number field (right-aligned, tabular), money field (₹ prefix), password field (`PasswordInput`: eye button to show or hide, `aria-pressed`). |
| **Checkbox** | Native tick box with its label and an optional grey hint line (`Checkbox`), gold when ticked, gold focus ring. Works with React Hook Form's `register`. |
| **Choice chips** | Pick one of 2–5 short options with one tap (`ChoiceChips`, a Radix radio group drawn as rounded chips, optional icon); the picked chip is gold-tinted with a gold border; arrow keys move between chips. `size="sm"` beside other small buttons. Longer lists use a Select. First use: "How" in the Follow-up done box (task 1.3). |
| **Picture tiles** | Pick one of a few things by its picture, for people who read little (task F.53). `PictureTiles`: a Radix radio group of tiles, an SVG picture first, a short name under it, an optional quieter second line; the picked tile has a gold border and a tick; arrow keys move. `PictureButton`: the same tile as a button that does something at once (add this unit); grey when it cannot. Pictures use tokens for their colours. First use: Make my shop, the unit buttons and the theme of a shop design. |
| **Swatch picker** | Pick a palette colour with one tap (`SwatchPicker`, a Radix radio group of 32 px round swatches); the first swatch is faded with a diagonal line and means "use the default" (the theme's colour, or the shop's), and the picked colour's name shows under the row; the picked swatch gets a gold ring; arrow keys move. There is no free colour picking (docs/06 §5.5). First use: the Look card and unit finishes of a shop design (task D.4). |
| **Card** | Surface, 1px `--line`, radius 14px, `--shadow-sm`. Header (title in `--text-lg` + description + actions) and body. **Stat card:** 44px round icon tile (default, warn, bad or neutral tint), label in `--ink-2`, value in IBM Plex Sans 500 with tabular numbers, at `--text-2xl` on a wide card and down to `--text-lg` on a narrow one (sized from the card's own width, so ₹1,48,240 or ₹1,23,45,678 never runs out of the card; 30 Nov 2026). |
| **Badge** | `ok`, `warn`, `bad`, `neutral`, `accent`, `gold`. Soft background + strong text from the same pair, radius 4px, `--text-xs`, weight 500, optional leading dot or icon. Every document status maps to one variant (table in 5.4). |
| **Table** | Full width, `--text-sm`, tabular numbers. Header row: `--sunken`, mono uppercase `--text-xs`, `--ink-2`. Cells: padding 12px/16px, top border `--line`, row hover `--sunken`. Numbers and actions align end. **≤640px: each row becomes a card** (surface, border, radius 8px), with every cell shown as "Label …… value" using `data-label`. Built on **TanStack Table** (sorting, column visibility, selection). Empty and loading rows use the State component. |
| **Toolbar** | Above tables: a search input with an icon, filter selects, filter chips, and the "Export" and primary "New …" buttons on the right. **≤640px:** everything beside the search folds behind one **Filters** button and opens under it; Columns, Export and Clear filters stay. A select that *is* the page's navigation (Settings → Lists) stands above the toolbar, not in it. |
| **Pagination** | Summary ("1–25 of 214"), page buttons, page-size select. |
| **Page header** | Display-font title, one-line description in `--ink-2`, and actions on the right (wrapping under the title on phones). Breadcrumbs above it on detail pages. |
| **Tabs** | Text tabs in `--ink-2`; the selected tab gets `--ink` text and a **2px gold underline**. Used on detail pages (for example Order → Lines, Design, Job cards, Receipts, Invoices, Dispatch, Activity). |
| **Tab links** | The look of Tabs for pages with their own address (`TabLinks`, task G.7): real links in a `nav`, above the page title. They wrap on a phone, so every page stays in sight. Used by the menu's grouped pages (`app/shell/SectionTabs`). |
| **Dialog** | Scrim `--scrim`; content on `--surface-raised`, radius 14px, `--shadow-lg`, width min(480px, 100vw − 2rem) (wide variant 720px; `roomy` 1200px, the whole screen on phones, for a box with a live 3D picture beside its choices, task F.53); header with title, description and a close button; footer actions aligned end; a rise animation. **A tap outside does not close it** (task F.48: it lost typing); Esc, Cancel and × do. A box that edits a record keeps the record as it was when it opened (`useState(live)`), so its Save sends that version. Confirm dialogs for destructive actions use a danger button with a specific verb ("Cancel invoice"). The element marked `data-first` gets the first focus when the safe choice is not the first field. |
| **More menu** | `MoreMenu`: a secondary button "More" that opens a menu of the rarely used actions of a page (icon + label, 44px rows). Header rule: one primary button (the next step), the other steps as secondary buttons, rare ones in More. The quotation page keeps its full row of buttons (the client likes it). |
| **Drawer** | Mobile navigation and side panels (for example quick-view a lead). |
| **Toast** | Bottom-right stack; raised surface, radius 8px, `--shadow-lg`; success and error icons; at most 3 on screen (the oldest leaves first); success and info go after 3 s (counted by the app, also while the window is not focused), errors go after 8 s (changed 18 Dec 2026, task F.8); × closes any sooner. |
| **State** | Empty, error and loading states with an icon, title, one-line description and an optional action; skeleton rows for loading lists. |
| **Spinner (loader)** | The Mostrar "m" mark (`assets/brand/mark-navy.png` used as a mask), pulsing gently, in the text colour (navy in light mode, cream in dark, white on a primary button). Used in buttons, boxes and the 3D view; a page that is loading shows it centred at 48 px (`PageSkeleton`). Decided by the owner 17 Dec 2026, replacing the circle spinner and the page skeleton. |
| **Notice** | Inline info or warning box with an icon (for example "Unpublished website changes", "Advance not received"). |
| **Next step** (`NextStep`, task G.1) | One line right under a record's heading: **Next:** what to do, with the page's one primary button · **Waiting for** who: for what · **All done.** with a way on. Worked out from the record's status and the person's rights, never typed. The words and the button always name the same step, so the header keeps only secondary buttons and More. On phones the button takes its own full-width row. **On every record page (task G.6)**: each has a pure `…Next.ts` function over all its statuses, tested for each right; `useWho()` names who else may do a step; `OrderNextStep` is the line of a finished record of an order. `nextStepEveryPage.test.ts` fails when a record page has none (products and suppliers are lists, not work). An empty list says how its first record is made, or who makes it. |
| **Permission matrix** | The Settings → Roles grid: roles as columns, modules × actions as rows, centred checkboxes in 96px cells, a sticky first column, and a sticky header (the reference app already has this pattern). |
| **Image gallery and upload** | Thumbnails, main figure, lightbox with zoom; drag-and-drop upload area with title and description; image slots for products, designs and installation photos. |
| **Swatch / material picker** | Colour and finish swatches (Ivory, Midnight, Plum, Emerald…) and material options, matching the reference app. |
| **Status steps** | Horizontal steps with dots for production stages and document progress (Quotation → Order → Production → Dispatch → Invoice → Paid). The row scrolls the current step into view on narrow screens. |
| **Avatar menu** | Initials avatar, name, role and branch, Change password, Sign out (built in task 0.5; the theme button sits beside it in the top bar). |
| **Health dot** | Small status dot for API and database connection (Super Admin system screens). |

---

## 5. Page patterns

### 5.1 List page
Page header (title, description, "New …" primary button) → toolbar (search, filters; "Columns" and "Export" on the right; "Clear filters" when filtered) → table (click a header to sort on the server) → pagination. No saved filters (decided 19 Nov 2026): the last search, filters, sort, page size and columns are remembered on that device. On phones the table becomes cards and the filters fold behind a **Filters** button (F.38). Built with `useListState`, `DataTable`, `ColumnChooser`, `ExportButton` (task 1.1). While the page scrolls, the toolbar and the table's header row stay under the top bar and the pagination bar stays at the bottom (above 640 px; on phones the list scrolls as one). A table wider than its card keeps its sideways scroll and its header scrolls with it (UX task, 9 Dec 2026).

### 5.2 Detail page
Breadcrumbs → page header (document number in mono, status badge, actions: Edit, PDF, Send on WhatsApp, more menu) → status steps → two columns on desktop (main tabs on the left, summary card on the right: customer, totals, dates) → one column at ≤1024px with the main content first and the summary under it (changed 23 Dec 2026, F.38). The page header is `sticky`: number, status badge and actions stay under the top bar while the page scrolls (a smaller title on phones). Tabs reopen on the last tab used for that kind of record (`Tabs remember`).

### 5.3 Form page / dialog
- **Short forms (5 fields or fewer)** open in a dialog.
- **Long forms** are full pages, in sections (cards with titles) and a two-column grid on desktop (one on phones).
- A sticky footer bar holds Save (primary) and Cancel (ghost). Forms with lines show the grand total in it (`SaveBar summary`), so it is seen while editing lines.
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
| `bad` | Lost, Rejected, Cancelled, Expired, Overdue, Late, Rework |
| `gold` | Featured, Converted, VIP customer |

### 5.5 Dashboard
Stat cards row (4 on desktop, 2 on tablet, 1 on phone) → two-column area: chart card (Recharts, using `--accent` and `--gold` series colours, `--line` gridlines, mono axis labels) + "Needs attention" list card (badge + document number + action link).

### 5.6 Production board (phone-first)
Stage columns become a horizontal scroll of stage chips on phones. Job cards show customer, due date, a late badge and a progress bar, with a full-width **"Move to <next stage>"** button. Tap targets are at least 44px.

### 5.7 Login and setup wizard
A split screen like the reference app: a left `--nav` panel with brand, gold line-art illustration (diamond / necklace bust) and a display-font tagline; a right ivory panel with the form. The setup wizard uses the same layout with numbered steps.
Built once as `shared/ui/AuthLayout` (props: `title`, `description`, `eyebrow`, `aside`, `width` "narrow" 400px for sign-in and password change, "wide" 560px for the wizard). Below 900px the navy panel becomes a brand bar and the illustration, tagline and step list are hidden. The sign-in form: email or mobile number, password with eye button, "Keep me signed in" with a hint, "Forgot password?" text button that opens an info Notice, full-width primary **Sign in**. Refusals show a `bad` Notice ("Email, mobile number or password is wrong."), or a `warn` Notice titled "Account locked".

### 5.8 Reference screens (copy these patterns)
Taken from the signed-in Mostrar Inventory pages. Each ERP screen in brackets uses the same pattern.

| Reference screen | Pattern to copy | ERP screens that use it |
|---|---|---|
| **Dashboard** | Big Marcellus page title + one-line description. Stat cards in rows of 4, each with a **44px round icon tile** (gold-soft background, gold Lucide icon; red tint for "out of stock" style warnings, grey for neutral), a small label and a large number (IBM Plex Sans 500). **Section headings** in the display font (`--text-lg`) group the rows (for example "Images and 3D Models", "Low Stock Summary"). Below them, two cards side by side (a recent-activity list and a distribution chart). | Owner, Salesperson and Accounts dashboards: rows for Sales, Production, Money; then "Needs attention" + "Sales by month" |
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
- The Mostrar logo (the Instagram "M" mark, `logo_ig.png` from the website) top left.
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
