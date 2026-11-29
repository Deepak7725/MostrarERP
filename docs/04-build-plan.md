# Mostrar ERP + CRM: Build Plan

| | |
|---|---|
| Version | 0.1 |
| Date | 17 Nov 2026 |
| Related | [01-project-brief.md](01-project-brief.md) · [02-process-map.md](02-process-map.md) · [03-modules-spec.md](03-modules-spec.md) · [05-design-system.md](05-design-system.md) · [06-site-designer.md](06-site-designer.md) (SD) · [../CLAUDE.md](../CLAUDE.md) |

The six phases from the brief are split into **small tasks**. Each task is sized for about one Claude Code session and ends in something that runs and can be checked.

- **Size:** S = small, M = medium, L = large (split it further if it runs long).
- **Status:** tick `[x]` when the task's "Done when" checks pass and you have committed it.
- Tasks inside a phase go in order unless "Needs" says otherwise.

Every task also has to meet the **Definition of done** in CLAUDE.md: builds clean, tests pass on **both** SQL Server and PostgreSQL, migrations in both projects, permissions applied, and works at phone width.

---

## How to start a task with Claude

Open Claude Code in `E:\ClaudeWorkspace\MostrarERP` and paste:

```
Do task <ID> from docs/04-build-plan.md.
Read CLAUDE.md and the spec sections the task lists first.
Show me your plan before writing code. Stop and ask if anything is unclear
or a [Confirm] item blocks it. Do not commit.
```

After it finishes:
1. Run the app and check the "Done when" list yourself.
2. Commit.
3. Tick the task here.

---

## Phase 0: Foundation
Goal: the system installs on either database, people can log in, and the Owner can configure everything in Settings.

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | 0.1 | **Scaffold**: backend solution with the 6 projects and 2 test projects; React + Vite + TypeScript front end; `/health` endpoint | CLAUDE.md (layout, commands) | — | S | `dotnet build` and `npm run dev` work; `/health` returns OK |
| [x] | 0.1b | **Design system foundation**: `tokens.css` (light + dark), self-hosted fonts, theme toggle, the core `shared/ui` kit (Button, Field, Card + Stat card, Badge, Table with phone cards, Toolbar, Pagination, Page header, Tabs, Dialog, Drawer, Toast, State, Notice), and the **app shell** (collapsible sidebar with gold active marker, top bar, drawer on phones); a hidden `/ui` page shows every component | Design system (all) | 0.1 | L | Side by side with Mostrar Inventory, the shell and components look like the same product, in light and dark, at 375 / 768 / 1280 / 1440 px; keyboard and focus work |
| [x] | 0.2 | **Both-database plumbing**: `AppDbContext`, provider chosen from config, two migration projects with design-time factories, Testcontainers integration-test base that runs each test on SQL Server and PostgreSQL | CLAUDE.md (database rules) | 0.1 | M | `InitialCreate` migration exists in both projects; one sample test passes on both databases |
| [x] | 0.3 | **Base building blocks**: base entity (Id, CompanyId, BranchId, audit fields, IsDeleted, Version), global filters, audit interceptor plus audit log table, ProblemDetails errors, paged list request/response, `ITextSearch`, Serilog | Spec §0 | 0.2 | M | Tests prove on both databases: soft-deleted rows are hidden, other companies' rows are hidden, the audit log records old and new values, and search is case-insensitive |
| [x] | 0.4 | **First-time setup** (split-screen layout like the Mostrar Inventory sign-in, design §5.7): setup key, choose database, test connection, run migrations, seed defaults (3 roles, GST rates, units, stages), create Super Admin, Company and Owner, save encrypted config, lock setup; wizard screen | Spec §1, Brief §7.4, Process map §6 | 0.3 | L | On a fresh machine the wizard sets up **SQL Server**, and separately **PostgreSQL**. After finishing, the setup API returns Not found. A wrong setup key is refused. |
| [x] | 0.5 | **Login & session**: JWT plus rotating refresh token, change password at first login, lockout after 5 tries, logout; split-screen login page (design §5.7), token handling, avatar menu | CLAUDE.md (auth) | 0.4 | M | Login, logout, refresh and lockout work; the first login forces a password change |
| [x] | 0.6 | **Permissions engine**: permission key list, roles, role permissions, data scope, "See cost", discount and PO limits; `[HasPermission]`; scope helper; `usePermission` hook; menu built from permissions; seed Owner, Salesperson, Accounts | Spec §2.4 | 0.5 | L | A test user per role sees only their menu items; a blocked API returns 403; Salesperson queries return only their own rows |
| [x] | 0.7 | **Settings: company and branches** (no financial years, decided 18 Nov 2026) | Spec §2.1, 2.2 | 0.6 | S | The Owner can edit the company and logo, add bank accounts, and add a branch |
| [x] | 0.8 | **Settings: users & roles screens**: user list and form; role list; permission grid editor; copy and compare roles | Spec §2.3, 2.4 | 0.6 | M | The Owner creates a user with the Salesperson role, edits a permission, and the change takes effect at that user's next request. The last active Owner cannot be disabled. |
| [x] | 0.9 | **Numbering**: `INumberingService` (safe when two users save at once), numbering screen | Spec §2.5 | 0.7 | M | 50 parallel saves in a test produce 50 unique numbers on both databases; the format `QT/{SEQ:4}` gives `QT/0001` |
| [x] | 0.10 | **Settings: masters and tax**: one generic list screen for every master; GST rates and HSN codes | Spec §2.6, 2.7 | 0.7 | M | All lists in §2.7 can be added to, edited and deactivated; an item in use cannot be deleted |
| [x] | 0.11 | **Settings: workflow, templates, notification settings** (stores the settings; the alert engine comes in 1.11) | Spec §2.8, 2.9, 2.10 | 0.10 | M | Production stages can be reordered; the advance % and quote validity are saved; message texts with placeholders are saved |
| [x] | 0.12 | **System screens** (Super Admin): audit log viewer, error log, feature switches, system info | Spec §1 | 0.6 | S | The Super Admin sees edits made by the Owner in the audit log; turning a module off hides it from the menu |

**Phase 0 exit check:** install on both databases from zero, log in as each of the 3 roles, and configure Settings.

---

## Phase 1: Sell
Goal: the sales team works in the app, from enquiry to sent quotation.

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | 1.1 | **Page patterns**: standard list page (server paging, filters, column chooser, last filters remembered on the device (no saved filters, decided 19 Nov 2026), Excel export), detail page frame (breadcrumbs, status steps, tabs, summary card, Activity and Attachments), long-form page with sticky save bar, file storage service, global search box | Spec §0, Design §5 | Phase 0 | L | Two demo lists use the kit; export downloads a correct `.xlsx`; files upload and download with permission checks |
| [x] | 1.2 | **Leads**: entity, list (no board, decided 20 Nov 2026), short form, lead page, status change, duplicate mobile warning | Spec §3 | 1.1 | M | A Salesperson creates a lead, sees only their own leads, and gets a warning on a duplicate mobile number; Lost requires a reason |
| [x] | 1.3 | **Activities & follow-ups**: log activity (Call, Visit, WhatsApp, Note), "My follow-ups" (Overdue, Today, next 7 days), mark done with the next date. *Decided 20 Nov 2026: the follow-up is the lead's own next follow-up date (no separate follow-up records); Done logs what happened, can change the status (Lost asks a reason) and sets the next date; Owner sees everyone's with a Person filter; Call and WhatsApp buttons; the same box on the lead page.* | Spec §3 | 1.2 | M | Overdue follow-ups appear in red; an open lead cannot be saved without a next follow-up date (when the setting is on) |
| [x] | 1.4 | **Customers**: customer, contacts, showrooms, convert lead to customer, Customer 360 page (tabs fill in as later modules arrive). *Decided 25 Nov 2026: converting opens the customer form pre-filled from the lead; a matching mobile or GSTIN asks "link or create new"; fields: payment terms and notes kept, credit limit and tags left out; code CU/0001 (new numbering type); contacts without a separate WhatsApp box; the first showroom comes from the lead; Customer 360 shows only working tabs (Contacts, Showrooms, Leads, Activity, Attachments); the lead form also warns about customers' mobiles; customers are switched off, never deleted.* | Spec §3 | 1.2 | M | Converting a lead creates or links a customer and marks the lead Won; GSTIN is validated and the state is read from it |
| [x] | 1.5 | **Website enquiry → lead**: public endpoint with an API key and rate limit; document how the mostrarpack.com form posts to it. *Built 25 Nov 2026: Settings → Website (person + key), one default person (no round-robin), same open mobile = note, website itself changed after hosting.* | Spec §3 rules, §2.12 | 1.2 | S | A test post creates a lead with source = Website and assigns it to the default user |
| [x] | 1.6 | **Catalogue**: products, variants, photos, bulk price update with preview. *Built 26 Nov 2026: Products photo grid, Models list, 8 starting categories, sizes in cm (kept in mm), sale-price-only update rounded to the rupee.* | Spec §4 | 1.1 | M | Products appear with photos; the Salesperson cannot see cost price; a +5% bulk update shows a preview first |
| [x] | 1.7 | **GST calculator and amount in words** (Indian format: lakh, crore) with full unit tests. *Built 26 Nov 2026: `Domain/Tax/GstCalculator` + `AmountInWords`; CGST and SGST each rounded to paise per line (always equal); paise in words "… and Fifty Paise Only" (owner's choice); crores keep counting past 99; no browser copy (1.8 decides live totals).* | Spec §5 rules, §10 rules | 0.10 | S | Tests cover intra-state, inter-state, discounts, other charges and rounding; ₹1,25,000 gives "Rupees One Lakh Twenty-Five Thousand Only" |
| [x] | 1.8 | **Quotation editor**: lines (catalogue and free-text), other charges, totals, versions (Revise), discount approval flow, Expired automatically. *Built 25 Nov 2026: lead or customer; discount % per line, catalogue rate locked; charges box; Mark as sent until 1.9; only Draft editable; approve or turn down (reason) back to Draft; Waiting-for-approval button; lead → Quoted when sent; Revise from Sent/Approved/Rejected/Expired; delete only Draft v1; hourly expiry; live totals from the server.* | Spec §5 | 1.4, 1.6, 1.7 | L | A 6% discount by a Salesperson becomes Pending approval and the Owner approves it; Revise creates v2 and locks v1 |
| [x] | 1.9 | **Quotation PDF & sending**: QuestPDF layout from template settings, expiring PDF link, Send on WhatsApp (`wa.me` link), email via SMTP settings. *Built 25 Nov 2026: email opens the person's own mail app (no SMTP), link works until Valid till and stops after a revise, sending marks Sent, DRAFT mark on Draft PDFs.* | Spec §5, §2.9 | 1.8 | M | The PDF matches [samples/quotation.pdf](samples/quotation.pdf) (until Mostrar sends their own); the WhatsApp button opens with the message and link; the link stops working after expiry |
| [x] | 1.10 | **Design revisions** on the quotation: upload renders, revision letters, status, approval details. *Built 25 Nov 2026: Design revisions card on the quotation page, revisions belong to the quotation number, statuses by hand, one approved at a time, approved design on the page and the PDF; no new permission row.* | Spec §5 | 1.8 | S | Rev A → changes asked → Rev B → approved; the quotation shows the approved design |
| [x] | 1.11 | **Alerts engine**: background job plus in-app bell; follow-up due, quote expiring, design waiting; optional email. *Built 25 Nov 2026: hourly check, bell dropdown, alerts clear by themselves, one reworded alert per lead; bell only (no email/WhatsApp copies until a mail server exists).* | Process map §8, Spec §2.10 | 1.3, 1.8 | M | Alerts appear for the right users at the right time; switching an alert off in Settings stops it |
| [-] | 1.12 | **DROPPED 25 Nov 2026 (owner: no showcase module in the app).** **Website Showcase (in the app)**: "Show on website" on products, website items, gallery manager, Settings → Website, preview at desktop and phone width | Spec §12, §2.12, Process map §7 | 1.6 | M | The Owner ticks 3 products and adds 4 gallery photos, reorders them, and the preview shows the sections; the Salesperson cannot open the module |
| [-] | 1.13 | **DROPPED 25 Nov 2026.** **Publish to website**: build `catalogue.json` and hashed WebP photos, push to Netlify (changed files only) **and** live-feed mode, publish history, Undo, failure alert | Spec §12 | 1.12, 1.11 | L | Publish puts the new items on the Netlify site; Undo restores the previous version; a wrong token keeps the old site and alerts the Owner; the feed shows no cost or internal fields |
| [-] | 1.14 | **DROPPED 25 Nov 2026.** **Website reads the published data** (in `E:\MOSTRAR_WEBSITE`): classic script fills the sections and contact details from `catalogue.json`, falls back to the bundled copy, short cache for `/data/*` | Spec §12 (website side), CLAUDE.md (website) | 1.13 | M | After a publish the live site shows the new items on a normal reload; opening `index.html` as a local file still works; the 3D intro, cursor and design are unchanged |

**Phase 1 exit check:** a Salesperson takes a real enquiry from lead to a sent quotation PDF on their phone, and an enquiry from the website's Enquiry form arrives as a lead (website publishing dropped 25 Nov 2026). **Pilot with Mostrar's sales team.**

---

## Phase 1D: Design at the shop (Site designer)
Goal: the salesperson measures the shop, designs it in 3D, and makes the quotation during the visit. Full spec: [06-site-designer.md](06-site-designer.md). Today's reference drawings: [samples/site-designer/](samples/site-designer/).

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | D.1 | **Palette and libraries**: colour and material palette (seeded with our first palette), unit types, themes as palette sets, extra charges list, backdrop library (upload or paste a link, Reference/Own flag, repeat size, pricing method), "3D prop" on catalogue variants with `.glb` upload (size and triangle checks) or a photo card. *Built 25 Nov 2026: one Design library page with six tabs, 25 starting swatches, CMR unit types, upload-only backdrops, prop size from the catalogue, extra charges also in the quotation editor; no textures or tinting.* | SD §5.1, §5.3–5.5, §10; Spec §2.13, §4 | 1.6 | L | Mostrar has checked the palette; the Owner makes a theme from palette swatches; a salesperson adds a Pinterest backdrop and it is marked Reference; a 3 MB model is refused with a clear message |
| [x] | D.1b | **3D models for props** (changed 26 Nov 2026: the prop builder is dropped, Mostrar has Blender models): View 3D beside the product photo, model scaled to the catalogue height, size warning, body/metal recoloured from the palette, grey block when there is no model; Mostrar's FBX files converted once to one `.glb` per size | SD §5.1–5.2 | D.1 | M | A converted Mostrar bust uploads, shows in 3D at its true height beside its photo and takes a palette colour on its body; a prop without a model shows a grey block; a model whose length or depth is off by more than 10% shows the warning |
| [x] | D.2 | **Shop design records and floor plan**: shop design (numbered, revisions), walls in order with turn angles, openings; 2D floor plan view with mm dimensions; a "room does not close" warning. *Built 26 Nov 2026: the front is a wall too (Entrance as an opening); corner angle inside the room (90 default, 270 sticks in); warning above a 50 mm gap; walls table beside a live plan; New revision copies the walls (older one Superseded); only Draft and Superseded statuses so far; theme, shop colours and wall thickness left for D.4; Shop designs tab on lead and Customer 360.* | SD §3 steps 1–3, §4 | D.1, 1.4 | L | A salesperson enters the 3 CMR walls and the entrance in mm; the plan draws to scale and saves as a draft; they see only their own designs |
| [x] | D.3 | **Units**: Fill wall (split free length into units with pillars, show left-over mm), edit any unit, free-standing counters dragged on the plan, boards on counters and niches, optional codes. *Built 26 Nov 2026: pillars only between units, left-over shown and fixed by hand (the rest of the row moves along), each free stretch filled on its own, refill asks first; Units tab beside the walls with the same plan; counters dragged in 10 mm steps, any angle + 15° buttons; overlaps are warnings; codes = type letter + next number; boards on any unit; backdrop and finishes moved to D.4.* | SD §3 step 4, §4 | D.2 | M | Right wall A (18,760 mm) fills with 1490 mm units and 42 mm pillars and shows the left-over; counter C12 is placed and rotated and holds 2 boards of 572 × 559 mm |
| [x] | D.4 | **3D view**: React Three Fiber scene generated from the records (walls, floor, ceiling, cabinets, glass, shelves, pillars, counter boards), palette materials, theme colours and backdrop textures, swatch picker that recolours at once, orbit with touch and buttons, wall elevation view. *Built 27 Nov 2026: 2D plan / 3D / Elevation switch in one card beside the editor and on the design page, with Full screen; dollhouse orbit (no ceiling, near walls cut low); plain palette colours by material type; Look card (theme, floor, walls, ceiling, one wall thickness 230 mm), a finish per wall, six finishes per unit; new designs start with the first theme; Glass in 3D per unit type; elevation one wall at a time; Shown to customer left for D.6.* | SD §6 | D.3 | L | The CMR floor shows in 3D on a laptop and an iPad; changing a unit's width updates the 3D view at once |
| [x] | D.5 | **Props**: prop library picker, auto-fill per unit, shelf or board, drag, swap or remove single props, instanced rendering, live count by prop, "does not fit" warning. *Built 27 Nov 2026: Props tab beside Units; one level (deck, shelf, board) filled at a time with one prop; count starts at the default per unit, else the most that fit; body/metal colours per level; single pieces dragged, swapped or removed on the elevation; fit problems are warnings; Prop count card on the editor and the design page; instanced props in 3D, grey blocks without a model.* | SD §3 step 6, §5.1, §6 | D.4, D.1b | L | W5 auto-fills with 72 busts; the count panel shows 72; 1,000 props stay at 30 fps or more on an iPad |
| [x] | D.6 | **Walk mode and snapshots**: first-person walk (joystick on touch, WASD on a laptop, eye height from Settings), snapshot to the design revision. *Built 27 Nov 2026: Walk as a fourth view beside 2D plan / 3D / Elevation, starting inside the Entrance; walls stop the walker, units do not; eye height on the Design library's Walk mode tab (1,600 mm); Take snapshot on the design page saves Snapshot N.png to the revision's Files; Mark shown to customer locks the revision.* | SD §6 | D.5 | M | A user walks the whole CMR floor on a tablet; snapshots appear on the design revision |
| [x] | D.7 | **Make quotation**: group placements → quotation lines at price list rates, priced backdrops, extra charges edited per quote, link to the design revision, "Design changed" banner with Update quotation (new version) | SD §7; Spec §5 | D.5, 1.8 | M | Make quotation from the CMR design gives the same counts as the reference prop sheet; changing W5 to 60 busts shows the banner, and Update makes v2 |
| [x] | D.8 | **PDF sheets**: wall elevation, prop layout (with product key and floor plan page), customer design sheet (no cost) | SD §8; Design §6 | D.6, 1.9 | M | The app's sheets show the same section widths and prop counts as the two reference PDFs |
| [x] | D.9 | **Share from the shop**: WhatsApp with quotation PDF, design sheet and an expiring view-only 3D link (no prices, Reference backdrops watermarked) | SD §3 step 9, §6 | D.7, D.8 | M | The 3D link opens on a phone without login, shows no prices, and stops working after expiry |
| [ ] | D.10 | **Arched showcases**: each unit gets a top shape **Flat** (today), **Round arch** (a half-circle across the unit width) or **Shallow arch** (a gentle curve), chosen in the unit's edit box. Arched units get a thin **edge trim** in the pillar colour (gold in a gold theme). The curve shows in the **3D and Walk views, the Elevation view and the printed wall elevation PDF**; the 2D plan stays a rectangle. No spotlights. *Decided 29 Nov 2026 (owner, after a photo of arched cream-and-gold niches): shape set on each unit, both arch shapes, trim and drawings yes, lights no. Cabinets stay unpriced, so quotations do not change. First use: the Bridal section of the CMR demo (SD/0002) on the test site.* | SD §5.2, §7 | D.4, D.7 | M | A unit set to Round arch shows a curved top with gold trim in 3D, Walk and the wall elevation (screen and PDF); Flat units look as before; a migration adds the field in both projects |

**Phase 1D exit check:** a salesperson re-creates the CMR Vizianagaram first floor on an iPad, walks the customer through it, makes the quotation and shares it on WhatsApp, all within one visit (SD §12).

---

## Phase 2: Make
Goal: every confirmed order is tracked through the workshop.

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | 2.1 | **Receipts (advances)**: receive payment against an order (mode, reference, bank); receipt print. *Decided 28 Nov 2026: build after 2.2; advance only (no invoice allocation until Billing), A5 half-page print; also adds the refund-or-customer-credit question when cancelling an order with receipts, the order's Receipts tab and Advance received.* *Built 28 Nov 2026 (Sonnet 5.5): Receive payment on the order (amount, date not in the future, mode from Settings → Lists, reference, bank account required unless the mode is named Cash), numbered RC/0001, total received cannot go above the order total; Owner cancels a wrong receipt with a reason (Delete right on Receipts; Accounts default is Create, View, Export, Print); Cancel order asks Refund or Customer credit for the money received (a note until Billing); Receipts tab on the order and the customer page; Receipts list with filters and Export; A5 landscape PDF.* | Spec §10 | 2.2 | M | An advance receipt shows on the order and the customer page |
| [x] | 2.2 | **Sales orders**: convert from an approved quotation, advance required, status rules, cancel with reason (handles money already received). *Built 28 Nov 2026, before 2.1 (a receipt needs an order): Convert to order button on an Approved quotation (promised date, installation, note), lines and totals copied, advance required fixed on the day from the Settings %, no per-order override, only the quotation must be Approved, Confirmed / On hold / Cancelled for now, cancel needs a reason; the money question and the Receipts tab come with 2.1; lines are read-only (Owner line editing not built).* | Spec §6 | Phase 1 | M | Converting copies the lines; the order shows advance required vs received; a cancelled order asks how to treat the receipts |
| [x] | 2.3 | **Job cards**: create from the order (one or more), components table, A4 print in our own job card design (not taken from Mostrar). *Built (28 Nov 2026): made on a Confirmed or In production order; components typed or copied from the order lines (size typed in cm, pieces, material, finish); stages copied from Settings; fixed QC checklist; Open cards only can be edited or deleted; Job cards list with Export; Job cards tab and Make job card on the order.* | Spec §7 | 2.2 | M | The print matches [samples/job-card.pdf](samples/job-card.pdf) (for example Main base 86.4 × 40.4 × 1, qty 1) |
| [x] | 2.4 | **Production stages & board**: stages from Settings, phone-first board, move to the next stage, QC pass or rework, late flag, order status updated automatically, advance rule (no override, decided 19 Nov and kept 28 Nov 2026) | Spec §6 rules, §7 | 2.3 | L | On a phone the Owner moves a job through every stage; a late job shows the badge; production cannot start without the advance (no override) |
| [x] | 2.5 | **Production alerts**: job late, delivery date at risk. *Built 28 Nov 2026: Job late = the board's Late badge (Owner); Delivery at risk = promised date within the rule's days and a job card not Packed (Owner + order's salesperson); orders on hold or cancelled not chased.* | Process map §8 | 2.4, 1.11 | S | Both alerts fire in a test with shortened stage days |

**Phase 2 exit check:** a real order goes from quotation to Packed on the board, and the order status follows on its own. *Passed 28 Nov 2026 (throwaway install, 50% advance): QT/0001 Draft → Sent → Approved → SO/0001 Confirmed (advance ₹26,550 required) → Start refused at ₹0 received → RC/0001 ₹26,550 cash → Start: order In production → 7 stages incl. QC Pass → JC/0001 Packed: order Ready.*

---

## Phase 3: Stock
Goal: materials, purchases and stock are under control.

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | 3.1 | **Materials & stock ledger**: materials, opening stock, stock transactions, weighted average cost, low-stock filter. *Built 28 Nov 2026: code typed, one unit, the 8 categories seeded, opening stock on the material form (rate required, changeable while it is the only ledger line), low = at or below minimum, ledger tab on the material page with the running balance, cost only with See cost. Mostrar's finished items are made to order, not stock.* | Spec §8 | Phase 0 | M | The stock ledger and stock on hand are correct after opening stock; the average cost is correct in tests |
| [x] | 3.2 | **Suppliers & purchase orders**: approval above limit, PDF, Send on WhatsApp. *Built 28 Nov 2026: Pending approval status; Submit approves within the person's limit; Return with a reason; Send box (PDF attached by hand); costs need See cost.* | Spec §8 | 3.1 | M | A PO above the limit waits for Owner approval; the PDF prints |
| [x] | 3.3 | **Goods receipt (GRN)**: against a PO or direct, partial receipts, accepted and rejected quantities, stock in. *Built 28 Nov 2026: Draft then Post; order's open balance limits accepted; Close order by hand; no PDF.* | Spec §8 | 3.2 | M | A partial GRN sets the PO to Part received; stock goes up by the accepted quantity only |
| [x] | 3.4 | **Issue / return to job card, adjustment, low-stock alert**; optional materials-per-unit on products. *Built 28 Nov 2026: Issue/Return boxes on the job card's Materials tab (no issue document), return at the job's own rate and never more than on the job, Owner-only adjustment with a reason, Material cost on the job card and order, Low stock bell alert. Materials per unit skipped.* | Spec §8, §4 | 3.3, 2.3 | M | Issues reduce stock and add cost to the order; negative stock is blocked; the low-stock alert fires |

**Phase 3 exit check:** buy → receive → issue to a job → the stock figure matches a physical count. *Passed 28 Nov 2026 (throwaway test run on SQL Server and PostgreSQL): opening 10 @ ₹100 → PO/0001 50 @ ₹120 Approved → receipt 30 (28 accepted, 2 rejected): PO Part received, stock 38, average ₹114.7368 → receipt of the open 22: PO Received, stock 60, average ₹116.6666 → 25 issued to a job, 5 returned: stock 40, job and order Material cost the same → count found 39, Owner adjusted −1 with a reason: stock 39, ledger balance 39, ledger lines add up to 39. An adjustment of more than the stock was refused.*

---

## Phase 4: Bill
Goal: GST invoicing, collections and the owner's dashboard.

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | 4.1 | **Invoices**: from the order (partial allowed), place of supply, advance adjustment, GST print with HSN summary and UPI QR, cancel rules. *Built 28 Nov 2026: Draft edited in place (quantity and missing HSN only), number at Raise, advance adjusted oldest first, Original/Duplicate/Triplicate print with UPI QR, cancel gives the advance back.* | Spec §10 | Phase 2, 1.7 | L | A Kerala customer's invoice shows IGST and a Tamil Nadu one shows CGST + SGST; the print matches [samples/invoice.pdf](samples/invoice.pdf); a raised invoice cannot be edited |
| [x] | 4.2 | **Collections**: allocate receipts to invoices, customer credit, credit notes, outstanding with ageing, WhatsApp payment reminder. *Built 29 Nov 2026: payment split over open invoices oldest first (changeable), the rest is customer credit used with Use credit; credit notes by line quantity, issued at once, any rest is credit; ageing from the due date (Not due, 1–30, 31–60, 61–90, 90+); one WhatsApp reminder per customer; Payment overdue bell alert; Owner cancels receipts and credit notes and their money is taken back.* | Spec §10 | 4.1 | M | Ageing buckets are correct in tests; over-allocation is blocked; a credit note reduces the balance |
| [x] | 4.3 | **Payables & expenses**: supplier bills (from GRN), supplier payments, payables ageing, expenses. *Built 29 Nov 2026: bill from a posted GRN or typed (supplier's bill number, one live bill per receipt, no Draft), payment split over open bills oldest due first and never above a balance (no supplier credit), Owner cancels payments, Payables ageing from the due date, expenses by head from Settings → Lists.* | Spec §10 | 3.3 | M | Bills link to GRNs; payables ageing is correct |
| [x] | 4.4 | **Dashboards**: Owner, Salesperson and Accounts. *Built 29 Nov 2026: one page whose cards follow each person's rights and data scope; sales = raised invoices before GST; chart of the last 6 months; this week = today + 6 days; every card opens its list already filtered.* | Spec §11 | 4.2 | M | Each role sees its own dashboard; the numbers match the underlying lists |
| [x] | 4.5 | **Tally export** **[Confirm format]**. *Built 29 Nov 2026 as Tally XML (Sales, Receipt and Credit Note vouchers for a date range, ledger names typed on the dialog); the accountant's test import into Tally is still to be done.* | Spec §10 | 4.2 | S | Mostrar's accountant imports a test file into Tally successfully |

**Phase 4 exit check:** a full cycle from order → invoice → payment, with correct outstanding and dashboard figures. *Passed 29 Nov 2026 (task 5.1): `Sales/DispatchTests` runs order → job cards → challans → installation → invoice → payment → Closed on both databases.*

---

## Phase 5: Finish & go-live

| ✓ | ID | Task | Spec | Needs | Size | Done when |
|---|---|---|---|---|---|---|
| [x] | 5.1 | **Dispatch & installation**: challan with packages and transport, print; installation with photos and sign-off; order status updates | Spec §9 | Phase 2 | M | Dispatch → Delivered → Installed moves the order status; the challan prints |
| [x] | 5.2 | **Reports**: all reports in spec §11, with filters and Excel/PDF; owner-only profitability. *Built 29 Nov 2026: 27 reports on one page, date filters, Excel, Print (Save as PDF), cost reports need See cost.* | Spec §11 | Phases 1–4 | L | Each report matches a hand-checked sample; a Salesperson sees only their own data |
| [x] | 5.3 | **Data import**: Excel templates and import screens for customers, products, materials, opening stock, open orders and opening outstanding; a validation report before saving. *Built 29 Nov 2026 for customers, products, materials and opening stock (check first, all or nothing, adds only); open orders and opening outstanding left for Mostrar's real sheets (an order needs a quotation, an invoice needs an order).* | Brief §11 | Phases 1–4 | M | Mostrar's real customer list and price list import with zero errors |
| [x] | 5.4 | **Hardening**: security review (permissions on every endpoint, file access, rate limits), database indexes for slow lists, backup and restore scripts for **both** databases, deployment guide. *Built 29 Nov 2026: endpoint check test, safety headers, React app served from wwwroot, migrations on start in Production, follow-ups index, `deploy/` publish, backup and restore scripts rehearsed on both databases; real-server run waits for hosting.* | CLAUDE.md | All | M | No endpoint is missing a permission check; restore from backup is tested on both databases; the guide is followed on a clean server |
| [ ] | 5.5 | **Acceptance & go-live**: Mostrar tests every exit check above with real data; training for Owner, Salesperson and Accounts; go-live. *Go-live pack ready 29 Nov 2026 (`docs/guides/04-go-live.md`: sign-off checklist per phase, training sheets per role, switch-over on the 1st of a month with no parallel running, first-month checks); waits for Mostrar's real data, server and sign-off.* | Brief §9 | All | M | Mostrar signs off; old sheets are retired |

---

## Before Phase 1 starts (needed from Mostrar)
- [ ] Answers to the open questions (Brief §10)
- [ ] A sample quotation and a sample tax invoice they use today (to copy the print layouts their customers already know)
- [ ] Optional: a delivery challan or purchase order, only if they already use a set format
- Not needed: the job card. It is our own design, made while building the process, and [samples/job-card.pdf](samples/job-card.pdf) is the layout to build
- [ ] Product catalogue and price list (to test the catalogue, then import in 5.3)
- [ ] Before Phase 1D: the 30–50 props with H × L × D mm and photos for each (plus any 3D files); default backdrop pricing; who builds the props. We draw up the first colour palette for Mostrar to check.
- [ ] Hosting decision: which server (Brief §7.6). Already decided: one server, API serves the built React app.
