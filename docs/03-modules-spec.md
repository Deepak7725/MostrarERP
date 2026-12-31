# Mostrar ERP + CRM: Modules Spec

| | |
|---|---|
| Version | 0.1 (draft) |
| Date | 17 Nov 2026 |
| Related | [01-project-brief.md](01-project-brief.md), [02-process-map.md](02-process-map.md), [05-design-system.md](05-design-system.md) |

For each module this lists the **screens**, the **records and fields**, and the **rules**. It is the main reference when building. Items marked **[Confirm]** wait on Mostrar's answer; build them so the choice is a setting where possible.

Field notes: `*` = required. "Lookup" = picked from a Settings list (master). Money is in ₹ with 2 decimals. Quantity has up to 3 decimals.

---

## 0. Rules that apply to every module

| Topic | Rule |
|---|---|
| Company | Every business record carries `CompanyId`, so one install can hold more than one company later (Mostrar Pack and Regalo Pack, or other clients). Users only ever see their own company's data. |
| Branch | Business documents carry `BranchId` (default: the user's branch). |
| Audit | Every record stores created by/at and updated by/at. Every create, edit, delete and status change is written to the **audit log** with old and new values. |
| Delete | Masters and documents are **soft-deleted** (hidden, never erased). Documents that have moved past Draft cannot be deleted, only cancelled with a reason. |
| Numbers | Document numbers come from **Settings → Numbering**, are unique, have no gaps from failed saves, and are generated on the server. |
| Lists | Every list screen has search, filters, sort, pagination (server side), column show/hide, and **Export to Excel**. Decided 19 Nov 2026: **no saved filters**; the last search, filters, sort, page size and columns are remembered **on that device**. Export holds every row that matches the search and filters (all pages, in the list's sort) with the columns shown on screen, at most 10,000 rows; it needs the screen's **Export** right. |
| Detail pages | Every main record has: an **Activity** timeline (notes, calls, status changes, files added or removed), **Attachments** (images, PDF; max size set in Settings) and **Print/PDF** where it is a document. Decided 19 Nov 2026: attachments are photos (JPG, PNG, WebP) and PDF, up to **10 MB** each by default (Settings → Workflow, 1–50 MB), stored on the server disk; seeing and downloading needs View on the record, adding needs Edit; the uploader or anyone with Edit can remove a file (hidden, never erased). Notes and calls are **fixed once saved** (a mistake is corrected with a new note). |
| Permissions | Every screen and API checks `module.action`, for example `crm.lead.create`. Buttons the user cannot use are hidden. The server checks again on every call. |
| Data scope | Per role and module: **Own** (records assigned to or created by the user), **Branch**, or **All**. Dashboard and Reports have none of their own: they count within the data scope of the screens behind them (task F.51). |
| Cost fields | Cost price, margin and supplier rates are shown only to roles with **"See cost"** switched on. |
| Dates | Stored in UTC, shown in IST as `dd-MMM-yyyy` (for example 17-Nov-2026). No financial years (decided 18 Nov 2026): reports and filters use from/to dates. |
| Global | Top bar: global search (customer, lead, mobile, any document number), notifications bell, user menu. Decided 19 Nov 2026: results drop down under the box as you type, grouped by type, up to 5 per group; arrow keys + Enter open one; Ctrl+K or / jumps to it; full width on phones. Each module adds its own results and only shows records the person may see. |
| Mobile | Every screen works on a phone. The production board and follow-up list are designed phone-first. |
| Look and feel | Every screen follows [05-design-system.md](05-design-system.md): the tokens, the shared components, the page patterns (list, detail, form, dashboard) and the status → badge mapping. Light and dark themes. |

---

## 1. Setup & System (Super Admin only)

### Screens
1. **Setup wizard** (only when no database is configured): setup key → database type → connection → create tables → Super Admin login → Company → Company Admin (Owner) → done (setup locks).
2. **System → Companies:** list and add companies, switch a company on or off, set user limit (decided 31 Dec 2026: 5 active users, task K.7); **[Confirm]** whether multi-company is needed.
3. **System → Audit log:** filter by user, module, record and date; shows old and new values. *Built in task 0.12 (19 Nov 2026):* Super Admin only (no Owner copy) — *changed in task 5.8 (4 Dec 2026): the Owner has their own copy in Settings → Audit log, own company only, permission row "Audit log"*; also search inside the values, action filter and sort; a row opens a dialog with Field / Old value / New value and "All changes to this record".
4. **System → Error log:** server errors with time, user and request. *Built in task 0.12:* every unexpected error (500) is saved in the `ErrorLogs` table with the trace id staff see; kept **30 days**, like the log files.
5. **System → Feature switches:** turn modules on or off per company (for example Inventory off at start). *Decided 19 Nov 2026:* only these **optional** modules can be switched: Site designer, Inventory & purchase, Supplier bills & expenses, Reports (*task G.7, 24 Dec 2026:* the Dispatch switch was removed, because without it an order stays at Ready and can never close; with Inventory & purchase off the low-stock alerts stop); the main flow is always on. **Everything starts on.** A module that is off takes its screens away from every user, the Owner too (menu, pages and API); its role rights stay stored and show "Module off". Switching off asks first; changes are audited.
6. **System → Info:** app version, database type and version, last migration, server time. *Built in task 0.12:* also runtime, OS, environment, migrations not yet applied, running since, companies and active users. *Added in task F.50:* version of the screens and of the API, and every missing or different file against the release's `release-files.txt`.

### Rules
- The Super Admin account is not shown in any client screen and cannot be changed by client users.
- The setup key is read from the server config. Without the correct key, the setup API refuses every call.
- Once setup completes, the setup API returns "Not found" permanently.

---

**Saving, all modules** (task F.48, 24 Dec 2026): a save on a record someone else changed is refused (409, `code: "stale"`) with the reason and "Copy anything you typed, then open the … again"; the screens then read their data again. A refusal without a box on the screen is shown in the form's message. A refusal that names Settings → Company or Settings → Tax links there for people who may change it.

## 2. Settings

### Screens and records

**2.1 Company profile**: name\*, legal name, logo, GSTIN, PAN, state\* (drives GST type), address, phone, email, website, bank accounts (bank, account no., IFSC, branch, UPI ID), signature image for prints.

**2.2 Branches**: name\*, code\*, address, state, GSTIN (if separate), phone, active.

**2.3 Users**: full name\*, username/email\*, mobile\*, WhatsApp number, roles\* (one or more), default branch\*, allowed branches, active, last login (read only).
- Rules:
  - Users sign in with their **email or their mobile number** (decided 18 Nov 2026), so both are unique across the install. Mobile numbers are stored as 10 digits.
  - New users must change their password at first login.
  - The account locks for 15 minutes after 5 wrong passwords.
  - "Keep me signed in" keeps a device signed in for 30 days; without it the session ends when the browser closes (12 hours at most). Changing the password signs the user out on their other devices.
  - Until email sending exists, "Forgot password?" tells the user to ask the Owner, who resets it here.
  - There must always be at least one active Owner.
  - Users cannot disable themselves.
  - The Owner can reset any user's password.
  - Decided 18 Nov 2026 (task 0.8): the Owner types a **temporary password** (for a new user and for a reset); the user must change it at the next sign-in. A reset also **lifts the sign-in lock** and signs the user out on every device. Users are **switched off, never deleted**; switching off signs them out at once. Only **Owners** give or take the Owner role, change an Owner or reset an Owner's password; a non-Owner who manages users cannot change their own roles or give a role with rights they don't have. *Changed 24 Dec 2026 (task F.50): nor change, switch off or reset anyone whose rights go beyond theirs, nor give or manage branches they don't work in when their records are "Branch".* Users list filters: search, role, branch, "show switched-off". The **WhatsApp number** field is left out until the WhatsApp alerts task.
  - **User limit** (owner, 31 Dec 2026, task K.7): each company has a most-active-users number, 5 from the start, also for companies already there; empty = no limit (1 to 1000 otherwise). Only Super Admin changes it (System → User limit; audited). The list shows "4 of 5 users". Adding an active user or switching one on beyond it is refused, also when two are added at the same moment; switched-off users and Super Admins do not count. A company over its number keeps its users and can edit them.

**2.4 Roles & permissions**: role name\*, description, and then:
- **Permission grid:** rows = modules and their screens; columns = View, Create, Edit, Delete, Approve, Export, Print. A row shows only the boxes that do something (task F.51).
- **Data scope** per module: Own / Branch / All (not for Dashboard and Reports, task F.51).
- **See cost** (yes/no).
- **Max discount %** without approval.
- **PO approval limit** (₹).
- Actions: copy role, and compare two roles side by side.
- Decided 18 Nov 2026 (task 0.8): Settings has two sections, **Users** and **Roles & permissions** (role list on the left, a dropdown on phones; the chosen role's grid on the right; "Save permissions" stays off until something changes). **Salesperson and Accounts keep their names** and cannot be deleted, but their rights can change; other roles are deleted only when **no user has them**. **Copy** opens a filled-in new role ("… copy") that is saved only when the Owner presses Add role. **Compare** shows both roles side by side with differing rows marked and a "Show only differences" switch. A non-Owner who manages roles cannot edit a role they hold or add rights they don't have.
- Decided 18 Nov 2026 (task 0.6): the grid has **one row per screen** (about 30 rows, Settings split into 5 sections: company & branches, users & roles, numbering, tax & lists, workflow & templates), each with its **own data scope**. A user with **two roles gets the most generous** of each (actions added up, widest scope, See cost if any role has it, highest limits). The **Owner role is full access and cannot be changed**. "Branch" scope = the user's default branch plus their allowed branches. A page the user may not view shows "You don't have access to this page. Ask your Owner." The **Super Admin sees System pages only**, never business data.
- Changed 24 Dec 2026 (task F.51): **boxes with no effect are gone**: Follow-ups Create and Delete; Delete on Customers, Orders, Materials, Suppliers and Products (these are switched off or cancelled, never deleted); Print on Site designs, Quotations, Orders, Goods receipts and Supplier payments; Edit on Receipts. Anyone who can view a quotation or a site design can make its PDF. What was saved before stays in the database and is ignored; nobody's rights changed.

Default roles created at setup:

| Area | Owner (Admin) | Salesperson | Accounts |
|---|---|---|---|
| Settings & users | Full | — | — |
| CRM (leads, customers, follow-ups) | Full, All | View/Create/Edit, **Own** | View, All |
| Catalogue | Full | View (no cost) | View |
| Quotation & design | Full, approves discounts | View/Create/Edit, Own, max discount 5% | View |
| Sales orders | Full | View/Create/Edit, Own | View, All |
| Job cards & production | Full | View (stage only), Own | — |
| Inventory & purchase | Full | — | View |
| Dispatch & installation | Full | View, Own | View |
| Billing & payments | Full | View, Own | Full |
| Supplier bills & expenses | Full | — | Full |
| Dashboard & reports | All | Own dashboard and reports | Accounts dashboard and finance reports |
| Site designer (shop designs) | Full, All | View/Create/Edit, **Own**; make quotation | View |
| Site designer: add backdrops | Yes | Yes | — |
| Site designer libraries (props, palette, themes) | Full | View | — |
| See cost | Yes | No | Yes |

**2.5 Numbering**: one row per document type (Lead, Customer, Shop design, Quotation, Sales order, Job card, Delivery challan, Invoice, Receipt, Credit note, Purchase order, Goods receipt, Supplier payment).

| Field | Notes |
|---|---|
| Document type\* | Fixed list |
| Branch | Blank = all branches share one series |
| Format\* | Tokens: `{PREFIX}` `{BR}` `{SEQ:4}`. Example: `QT/{SEQ:4}` gives `QT/0001`. Numbers never restart (no financial years, decided 18 Nov 2026). |
| Next number\* | Editable only by Owner, never lower than the last used number |

- Decided 19 Nov 2026 (task 0.9): starting formats `LD/ CU/ SD/ QT/ SO/ JC/ DC/ INV/ RC/ CN/ PO/ GRN/ SP/` + `{SEQ:4}`, **one series for all branches**. The prefix is typed in the format (no separate Prefix box, no `{PREFIX}` token); tokens are `{BR}` (branch code) and `{SEQ:n}` (at least n digits; past them the number grows, QT/10000). "Separate number for each branch" is **one switch per document type** (format must then contain `{BR}`); when it flips, the counters now used start after the highest number given so far. A format may change after use (old documents keep their numbers); two document types may not share a format. **Next number: Owner role only** (full-access role), never at or below the last number used. Numbers are taken inside the document's save transaction (row lock), so a failed save leaves no gap. **Customer (CU/{SEQ:4}) was added as a 13th document type in task 1.4 (25 Nov 2026)**; older installs get its series the first time the Numbering screen or a customer save needs it. **Invoice and credit note numbers: at most 16 characters** (the GST rule, task H.1); a longer format is refused.

**2.6 Tax**: GST rates (0, 5, 12, 18, 28%, editable), HSN/SAC codes with a default rate, rounding rule (invoice total to nearest rupee).

- Decided 19 Nov 2026 (task 0.10), screen **Settings → Tax**: GST rates seeded 0/5/18/40 on, 12/28 off (GST 2.0); a rate may be added (0–100, two decimals), switched on/off, and deleted only while unused. **Once a rate is used, its % is locked** (add a new rate and switch the old one off). HSN/SAC codes: 4, 6 or 8 digits, a description, an optional usual GST rate (active rates only), on/off; codes starting 99 are SAC (services); no codes are seeded. **Rounding** is one setting for the grand total of quotations, orders and invoices: "Nearest rupee" (default) or "No rounding", shown as a "Round off" line; a change applies to documents saved after it.

**2.7 Masters (lists)**: one generic list screen for each:
- Units (Nos, Set, Pcs, Sqft, Mtr, Kg)
- Product categories (start with the 8 of §4)
- Models (product models, for example UVI Neck; starts empty)
- Finishes (Velvet, Suede, Leatherette, Marble print…)
- Colours
- Lead sources (Instagram, WhatsApp, Website, Exhibition, Referral, Walk-in, Other)
- Lost reasons
- Payment modes
- Expense heads
- Material categories

The Transporters list was removed (task F.51): nothing used it, the transporter is typed on the delivery challan.

Each item has a name\*, code, sort order and active flag. Items in use cannot be deleted, only deactivated.

- Decided 19 Nov 2026 (task 0.10), screen **Settings → Lists** (one screen, list chosen in a drop-down): the order is set with **up/down arrows** (no typed number); names and codes are unique within a list (codes stored in capitals); a list holds up to 500 items and is shown whole (no paging). New installs start with Units, Finishes and Lead sources as above, plus Payment modes (Cash, UPI, Bank transfer, Cheque, Card) and Lost reasons (Price too high, Chose another supplier, Delivery time too long, No reply, Plan dropped); the other lists start empty. "In use" is checked through `IUsageCheck<T>`: each later module registers what points at a list item, rate or HSN code.

**2.8 Workflow**
- Production stages: name\*, order\*, standard days\*, active.
- Status labels: rename the display name of any status; the meaning stays fixed.
- Quotation validity days (default 15).
- Advance rule: % of order value required before production. Default **0% = no rule**; once a % is set, nobody can start production below it, **not even the Owner** (decided 19 Nov 2026).
- Allow negative stock (default No).
- Follow-up rule: an open lead must always have a next follow-up date (default Yes).
- Decided 19 Nov 2026 (task 0.11), screen **Settings → Workflow** (Settings has three entries: Workflow, Templates, Notifications; all use the "Workflow, templates and notifications" permission row): quote validity 1–365 days; standard days in **half-day steps** (0.5–365), stages reordered with up/down arrows, at least one stage stays on, names unique among live stages, delete only when unused (job cards register `IUsageCheck<ProductionStage>`); a stage is on or off for all jobs for now, **per product type comes with the Catalogue**. Status names: **rename only** (badge colours stay as the design rules set them); blank = standard name; names unique within a record; the status keys are fixed in `Domain/Workflow/Statuses` and later modules use them.

**2.9 Templates**
- Print layout options per document: logo position, show signature, show bank details, terms and conditions text, footer text. Each document shows only the options it uses (task F.51).
- Message texts (quotation sent for WhatsApp and email; dispatch and payment reminder for WhatsApp only, task F.51), with placeholders such as `{CustomerName}`, `{DocNo}`, `{Amount}`, `{Link}`.
- Decided 19 Nov 2026 (task 0.11), screen **Settings → Templates**: **one set of print options per document** (Quotation, Sales order, Tax invoice, Delivery challan, Receipt, Credit note, Purchase order, Job card): logo Left/Centre/Right, signature (starts on except job card), bank details (starts on for quotation, order, invoice), terms (up to 4000 characters; quotation starts with our sample's terms without the "50% advance" line), footer (500). **Separate texts** per message: WhatsApp (1000), email subject (200) and body (4000); only the 4 messages above. Blanks: `{CustomerName}` `{DocNo}` `{Amount}` `{Link}` `{CompanyName}` for all, plus `{ValidUntil}` (quotation sent), `{DeliveryDate}` (order confirmed), `{DueDate}` (payment reminder); any other `{Word}` is refused beside its field.
- Changed 24 Dec 2026 (task F.51), these lines replace the lists above: **7 documents** (no Sales order, it is never printed) and **3 messages** (no Order confirmed, nothing sent it, so `{DeliveryDate}` is gone too). Only **Quotation sent** has an email subject and text; Dispatch and Payment reminder open in WhatsApp only. All documents have the footer; the other options are:

| Document | Logo position | Signature | Bank details | Terms |
|---|---|---|---|---|
| Quotation | Yes | Yes | Yes | Yes |
| Tax invoice | No | Yes | Yes | No |
| Delivery challan | No | Yes | No | Yes |
| Receipt | No | Yes | No | No |
| Credit note | No | Yes | No | No |
| Purchase order | Yes | Yes | No | Yes |
| Job card | No | No | No | No |

**2.10 Notifications**: for each alert in the process map, section 8: on/off, who receives it (roles or users), and timing (days before or after).
- Decided 19 Nov 2026 (task 0.11), screen **Settings → Notifications**: the 7 alerts ("Website publish failed" was dropped with the Website Showcase on 25 Nov 2026); all start **on, in the app only**; recipients are **roles and/or named users**, plus "Person responsible" (the person the record is assigned to; not for low stock); an alert that is on needs at least one recipient; a deleted role drops out of the lists. Starting timings: quote expiring 2 days before, design waiting after 3 days, delivery at risk 3 days before the promised date, payment overdue 1 day after the due date (0–90 days). Starting recipients follow process map §8 ("Salesperson" = the person responsible). Sending starts in task 1.11.
- Decided 25 Nov 2026 (task 1.11): the **bell** shows the person's open alerts (dropdown, newest first, tap opens the record, Mark read / Mark all read); the server checks **once an hour** and at start; one alert per person and record, reworded as the days grow (unread again); an alert **clears by itself** when its cause is dealt with; **only the bell for now** (the email and WhatsApp copy boxes, which never sent anything, were removed in task F.51). Built now: follow-up due, quote expiring, design waiting; the others come with their modules.

**2.11 Financial years**: none (decided 18 Nov 2026). Document numbers run on without restarting, and reports use from/to dates.

**2.12 Website**

| Field | Notes |
|---|---|
| Website leads go to | One person (decided 25 Nov 2026: **no round-robin**). None chosen, or switched off = the first active Owner |
| Enquiry key | Made here (**Make key** / **Make new key**, which stops the old key at once), shown with **Copy key**; the website form sends it (task 1.5). Shown, not hidden, because it sits in the website's public page anyway; kept out of the audit log |

Decided 25 Nov 2026 (task 1.5): **Settings → Website** has only the two enquiry rows above and uses the **Company and branches** permission row (Owner only by default). The website address, contact details, sections, prices and publishing rows were dropped with the Website showcase module (tasks 1.12 to 1.14, dropped 25 Nov 2026).

**2.13 Site designer**: colour and material palette (used by every surface), unit types with starting sizes, themes, prop library (3D models), backdrop library (with pricing method), extra charges list (name, default amount or %, GST, HSN/SAC), shared 3D link validity, walk-mode eye height. Details: [06-site-designer.md](06-site-designer.md) §10.

Decided 25 Nov 2026 (task D.1): the libraries live on one **Design library** page (Catalogue in the menu since task G.7, tabs), not in Settings, so salespeople can look and add backdrops. Prop types are a Settings list ("Prop types"). The extra charges list feeds "Add from list…" in the quotation editor. Link validity: no setting, the 3D link lasts as long as the quotation's PDF link (task D.9); the walk-mode eye height is the Design library's Walk mode tab (task D.6).

---

## 3. CRM

### Records

**Lead**

Decided 20 Nov 2026 (task 1.2), from the owner's scenario: the lead holds only what an enquiry gives (the usual CRM lead fields). Sizes and counters come from the shop design (Site designer) and values from the quotation, so the lead does not repeat them.

| Field | Notes |
|---|---|
| Lead no.\* | Auto (LD/0001) |
| Added on | The date and time it was saved (no separate date box) |
| Source\* | Lookup ("Lead sources" list) |
| Business name\* | Showroom or company |
| Contact name\*, Mobile\*, Email | Mobile is checked for duplicates against leads (customers added in task 1.4): a **warning** with "Save anyway", never a block. No separate WhatsApp box (usually the same number). |
| City, State\* | State starts as the user's branch state (else the company's); decides GST type later |
| Assigned to\* | Salesperson (default: the creator). Only people who see more than their own leads (scope Branch or All) can pick someone else; a Salesperson's leads stay with them. |
| Notes | Free text (what they asked for, best time to call…) |
| Status\* | New, Contacted, Requirement taken, Quoted, Won, Lost, On hold |
| Lost reason | Required when status = Lost ("Lost reasons" list) |
| Next follow-up date\* | Required while the lead is open (see 2.8); a new or changed date is today or later; cleared when the lead is Lost or Won |

Status changes (decided 20 Nov 2026): **mostly automatic**. By hand: Contacted, Requirement taken, Quoted, On hold, Lost (with reason) and back to New; a Lost lead can be opened again (asks for a follow-up date). **Won** only by converting the lead (task 1.4) or the first order. Later tasks move it by themselves: shop design → Requirement taken (Phase 1D), quotation → Quoted (1.8). Every change is an Activity line ("Contacted → Lost (No reply)"). A lead can be **deleted only while New** (Delete right; hidden, never erased); otherwise it is marked Lost.

**Customer** (a jeweller or brand)

| Field | Notes |
|---|---|
| Customer code\* | Auto from Settings → Numbering (document type "Customer", starts `CU/0001`) |
| Business name\*, GSTIN, PAN | GSTIN is optional, 15 characters with the check digit; **the state is read from its first two digits** (the form shows it, it is not picked). A blank PAN is read from the GSTIN (characters 3–12); a typed PAN must match it. |
| Billing address\*, City\*, PIN, State\* | Address line 1 and city are required; the state comes from the GSTIN when there is one, else it is picked |
| Contacts | List: name, role, mobile, email, **primary** flag. Always at least one, exactly one primary; the primary changes by marking another contact primary; removing the primary promotes the oldest other one |
| Showrooms | List: name, address, city, PIN, state, person to meet (name + mobile, both optional). Delivery and installation sites; may be empty |
| Assigned salesperson\* | Default: the lead's salesperson on conversion. Only people who see more than their own customers (scope Branch or All) can pick someone else |
| Payment terms (days) | 0–365, default **30** for a new customer (added or converted from a lead; changed from 0 on 30 Nov 2026 after the role test); 0 = on delivery. Used for due dates |
| Notes, Active | Active off hides the customer from lists and pickers |

Decided 25 Nov 2026 (task 1.4): payment terms and notes are kept; **credit limit and tags are left out** until billing needs them (add then). Contacts have **no separate WhatsApp box** (same rule as leads: WhatsApp uses the mobile). Customers are **switched off, never deleted**.

**Activity**: type (Call, Visit, WhatsApp, Note), date and time, notes, linked lead/customer/document, done by. Decided 20 Nov 2026 (task 1.3): these four are typed by people (Meeting and Email left out); status changes and files are added by the app.

**Follow-up**: decided 20 Nov 2026 (task 1.3): **no separate follow-up record**. A follow-up is the lead's own **Next follow-up date**, looked after by the person the lead is assigned to. Marking it done saves what happened as an Activity line (Call, Visit, WhatsApp or Note), can change the status (Lost asks a reason and needs no date) and sets the next date (today or later), all in one save. Due times, purposes and Open/Done/Missed are left out. Rights come from the "Follow-ups" permission row: View to see the page, Edit to mark done.

### Screens
1. **Leads**: one list (decided 20 Nov 2026: **no board view** for now; open leads by default, a status filter for the rest, overdue follow-up dates in red). A board can be added later if the team asks.
2. **Lead detail**: summary, activity timeline, follow-ups, quotations, and a **Convert to customer** button.
3. **My follow-ups** (`/follow-ups`, phone first): open leads due up to **7 days** ahead in three groups, **Overdue** (red, with days late), **Today** and **Next 7 days**. Each card: showroom, lead no., contact, mobile, status, date, the last call/visit/WhatsApp/note in one line, and **Call** (dialler), **WhatsApp** (opens a chat) and **Done** buttons. A Salesperson sees their own; people who see more (Owner) see everyone's with a **Person** filter. **Done** opens the box described under Follow-up; the same **Follow-up done** button is on the lead page. Leads due later stay in the Leads list (no export on this page).
4. **Customers** (`/customers`): the standard list (decided 25 Nov 2026): active customers by name, search (name, code, GSTIN, city, the primary contact's name or mobile), a salesperson filter for people who see more than their own, "Show switched-off", Columns, Export. Add customer opens the form (details, billing address, first contact, optional first showroom).
5. **Customer 360** (`/customers/:id`): summary (contact, GSTIN, PAN, billing address, salesperson, payment terms) and Notes beside the tabs **Contacts, Showrooms, Leads, Activity, Attachments**. Also the tabs Shop designs, Quotations, Orders, Invoices (task J.5) and Receipts, each for people who may open that screen, and the **Money** card with free credit, open invoices, *Pay back credit* and the credit paid back; owed, overdue and salesperson are in the heading (task H.8). A tab shows the first 100 rows and then links to the full list. Contacts and showrooms are added, edited and removed in dialogs on the page.
   *Task J.2 (25 Dec 2026), handing over:* a new salesperson on the customer also gets its open work: shop designs (not Superseded), quotations (Draft, Pending approval, Sent, Approved, Expired), orders (not Closed or Cancelled) with their open job cards, challans (Ready, Dispatched), planned installations and Draft invoices. Only what belonged to the old salesperson or to a switched-off person moves; a colleague's order keeps its own work. Raised invoices, receipts and credit notes stay, so past sales do not change. Activity says what moved. Leads are handed over one by one.
6. **Convert to customer** (`/leads/:id/convert`, the **Convert to customer** button on an open or Lost lead): the customer form **pre-filled from the lead** (business name, city, state, salesperson, notes; the lead's contact and mobile become the first contact; the first showroom is ticked with the lead's business name and, when its address is left blank, takes the billing address). Saving creates the customer, contact and showroom and marks the lead **Won** in one save, with an Activity line on both. Needs Leads Edit and Customers Create.

### Rules
- Website enquiries create a lead automatically (decided 25 Nov 2026, task 1.5): `POST /api/public/enquiries` with the enquiry key, 10 posts an hour per address, a hidden spam-trap box. The lead gets source **Website** (switched on again or added back if it was switched off or deleted), the person from Settings → Website (else the first active Owner), the **company's state**, a **follow-up today**, business name = the store name or else the person's name, and notes = project type, "interested in" ticks and details; an Activity line *Website enquiry* by System. **Same mobile on an open lead:** no new lead, the enquiry becomes a note on that lead and its follow-up moves to today (an overdue date stays). **Mobile of a customer:** a new lead whose notes start *Existing customer CU/… – name*. The website itself is changed only once the ERP is hosted (installation guide has the script).
- Converting a lead copies its details into a new customer, or **links it to an existing customer** when one of that customer's contacts has the same mobile, or the customer has the same GSTIN. The match is a **warning with a choice** (decided 25 Nov 2026): "Link lead to this customer" or "Create a new customer"; the app never links by itself. A matching customer the person may not see is shown by name but cannot be linked. Either way the lead becomes **Won**, keeps a link to the customer and its follow-up date is cleared; a Won lead cannot be converted again.
- The same match check warns when **adding a customer** ("Save anyway") and when **adding a lead** (the lead form also checks customers' contacts; "Save anyway"). It never blocks.
- Confirming the first order for a lead converts it automatically.
- A Salesperson sees only their own leads and customers (default scope).

---

## 4. Catalogue

### Records

**Product**

| Field | Notes |
|---|---|
| Code\*, Name\* | |
| Category\* | Necklace bust, Counter set part, Ring/bangle tray, Earring stand, Specialty stand, Box/packaging, Window display, Other |
| Model | For example UVI Neck, SK Neck |
| Unit\*, HSN\*, GST rate\* | |
| Finish options, Colour options | Multi lookups |
| Photos | Several images; one is the main image |
| Description | Printed on quotations |
| Active | |
| 3D prop | Yes/No. When Yes, each variant gets a 3D model (`.glb`) or a stand-in shape, a prop category and a default count for the **Site designer** (§13) |

**Variant** (per product): size or height label (for example "H 30 cm"), dimensions L×W×H cm, sale price\*, cost price (see-cost only), active.

**Materials per unit** (optional, Phase 3): material, quantity per unit. Used for cost estimates and material planning. *Not built in task 3.4 (decided 28 Nov 2026: skipped to keep the ERP simple; nothing uses it yet).*

### Screens
- **Product list** (grid with photos, filter by category and model).
- **Product form** with a variants table.
- **Price update**: bulk change prices by % per category, with a preview before saving.

- Decided 26 Nov 2026 (task 1.6): the screen is **Products** (`/products`, permission row `catalogue.product`; Owner only edits, Salesperson and Accounts view, Accounts sees cost). **Model** is a list in Settings → Lists ("Models", starts empty); the **8 categories above start in the Product categories list** (new installs; the Owner renames or adds more, e.g. once Mostrar sends their inventory). **Every product has at least one variant** ("Standard" when it has no sizes of its own); a product and all its variants are saved together; switching a product off needs one active variant left on. The variant's size label is free text, **L × W × H are typed in cm and kept in whole mm** (so a later cm/inch decision changes only the display). Code is typed, stored in capitals, unique. Finishes and colours are tick boxes from the lists. **Photos** are the product's attachments (JPG/PNG/WebP, size limit from Settings → Workflow); one is the **main photo** (default: the oldest), big photos are shrunk to 1600 px in the browser before upload. Products and variants are **switched off, never deleted**; removed variants are hidden, and a variant on a quotation cannot be removed (task 1.8). **Cost price** is a `[CostField]`: absent from JSON and Excel for people without See cost, and a person without See cost who edits a product cannot change or enter cost. **Price update:** sale price only, all variants of the products in the chosen category (all categories when blank, switched-off ones too), −90% to +100%, rounded to the nearest rupee, a price that would become ₹0 refuses the whole change, the preview must be confirmed with the same number of sizes (else "preview again"), one Activity line per product. "Show on website" arrives with task 1.12 and "3D prop" with D.1; materials per unit is Phase 3.

---

## 5. Quotation & Design

### Records

**Quotation**

| Field | Notes |
|---|---|
| Quotation no.\*, Version\* | Auto; version starts at 1 |
| Date\*, Valid till\* | Valid till = date + validity days |
| Customer or Lead\* | One of the two |
| Showroom | Delivery site |
| Salesperson\* | |
| Lines\* | Product + variant (or a **free-text line** for custom parts), description, finish, colour, qty, unit, rate, discount %, taxable value, GST %, tax, amount |
| Other charges | Transport, installation, packing (each with its own GST %) |
| Totals | Taxable total, CGST + SGST **or** IGST, round off, grand total, amount in words |
| Terms, Notes | Terms default from the template |
| Status\* | Draft, Pending approval, Sent, Approved, Converted, Revised, Expired, Rejected |

Decided 25 Nov 2026 (task 1.8): a quotation is for a **customer or an open lead** (a Won lead's quotations show on its customer). Every version keeps the number (QT/0001 v1, v2…). **Discount is a % per line only**; a catalogue line's **rate comes from the price list and cannot be typed** (it follows the price list on every save of a Draft); typed lines carry their own rate, unit, GST and optional HSN/SAC. **Other charges** are separate rows (name, amount, own GST, never discounted). **Place of supply** starts from the showroom's state, else the customer's or lead's state, and can be changed; the seller's state is the branch's, else the company's. **Valid till** starts at date + Settings days and can move (not before the date). Totals come from `GstCalculator` and are stored. The live totals in the editor come from the server (`POST /api/quotations/preview`), not a browser copy.

**Design** (linked to a quotation)

| Field | Notes |
|---|---|
| Revision\* | A, B, C… |
| Shop design | Link to the Site designer revision (§13) when the design was made in the app |
| Files | Renders (images) and PDF; snapshots from the Site designer are added automatically |
| Sent on, Customer feedback | |
| Status\* | In design, Sent for approval, Changes asked, Approved |
| Approved on, Approved by (customer person's name) | |

Decided 25 Nov 2026 (task 1.10): revisions belong to the quotation **number** (every version shares them); letters are given by the system (A, B, C…, never reused); statuses move **by hand** (In design → Sent for approval → Changes asked or Approved; adding a revision does not close an older one); **Sent on** is today's date when marked sent, **Approved by** is picked from the customer's contacts (or the lead's contact) or typed, with a date that cannot be in the future; **one approved revision at a time** (approving another sends the earlier back to Sent for approval; **Not approved after all** does the same); sent date and feedback can be edited any time and only a **never-sent** revision can be deleted (a quotation with revisions cannot be deleted); renders and PDFs are attachments of the revision; the right is the quotation's own (View / Edit), no separate permission row; every step is an Activity line on the quotation; the approved revision shows as a green line on the quotation page and as a "Design" row in the PDF. Not yet: the link to the Site designer revision and its automatic snapshots (D.6/D.7), and the "design waiting" alert (1.11).

### Screens
1. **Quotations** list.
2. **Quotation editor**: lines grid with keyboard entry, live totals, product picker with photos.
3. **Quotation view**: the print layout, with buttons for PDF, **Send on WhatsApp**, Email, Revise and Customer said yes.
4. **Design panel** on the quotation: revisions with thumbnails and the status of each, and **Open in Site designer**.
5. **Make quotation** (from the Site designer): prop counts → lines, extra charges, and **Update quotation** when the design changed after quoting. *Built in D.7 (27 Nov 2026): rules in docs/06 §3; the quotation stores the revision it was counted from and marks its design lines.*

### Rules
- **GST type:** if the customer's state = the company's (or branch's) state, apply CGST + SGST (half each); otherwise IGST.
- **Discount above the role's limit:** status becomes Pending approval, the Owner is notified, and the quote cannot be sent until approved. Decided 25 Nov 2026: the limit is the sender's (blank = no limit; the Owner has none); the highest line % counts. Until the alert bell (1.11) the Owner sees a **Waiting for approval (n)** button on the list. Anyone with the Approve right **approves** (back to Draft, that % now allowed on this quotation and its later versions; higher asks again) or **turns it down** with a reason (back to Draft, reason shown).
- **Sending** (decided 25 Nov 2026): **Send on WhatsApp** and **Email** (task 1.9) mark a Draft as Sent; **Mark as sent** stays for quotations handed over another way; only a **Draft** can be edited. A lead's first sent quotation moves the lead to **Quoted** (unless Won, Lost or already Quoted). The customer's answer is two buttons: **Customer approved**, **Customer rejected** (with a reason).
- **Revise** copies the quotation into version +1 and marks the old version Revised (read-only). Decided 25 Nov 2026: from Sent, Approved, Rejected or Expired; the copy is a Draft dated today. Since F.47 (24 Dec 2026) also from Converted, once every order made from it is cancelled. Only a never-sent **Draft v1** can be deleted (the number is not reused).
- *Task F.47 (24 Dec 2026):* the Owner's approval of a discount is dropped when the person saving adds or raises a discount above their own limit or gives it on more pieces (the same goods are added up); otherwise it stays. **Tell the Owner on WhatsApp** writes the message, there is no alert under the bell. **Customer approved** opens Convert to order, and also counts for the linked 3D design (a line in the design's Activity; no new status). An Expired quotation that was really sent can still get the customer's answer, at the old price; Activity records it. **Update quotation** keeps the rate, discount, HSN and GST typed on bases, trays and backdrops (a product keeps its discount), takes a new design price where the rate was not changed by hand, and names the lines it could not keep.
- A quotation becomes **Expired** automatically after Valid till, unless it is Approved or Converted. Built as an hourly background job per company (Draft, Pending approval and Sent quotations).
- A product size on any quotation cannot be removed from the product (switch it off instead); units, finishes, colours and GST rates on quotations cannot be deleted from Settings.
- **Customer said yes** (task G.3, 24 Dec 2026): one box and one save record sent, approved and the order, from a Draft, Sent, or sent-then-expired quotation; an Approved one shows **Convert to order** with the same box. The server checks again: Quotations Edit (not needed when Approved) and Orders Create, the discount limit (Draft), at least one item, valid till (Draft). Above the limit the button is **Ask the Owner**. A repeat gives back the order already made. **Customer approved** alone stays only for someone who may not make orders. A design approval is required if any line needs design **[Confirm]**.
- "Send on WhatsApp" opens `wa.me/<number>` with the template text and a secure PDF link (the link expires after a set number of days).
- Decided 25 Nov 2026 (task 1.9): **Send on WhatsApp** and **Email** open a box with the number or address (main contact of a customer, a lead's mobile) and the Settings → Templates text with the link filled in; both can be changed. WhatsApp opens through `wa.me`; **email opens the person's own mail app** (no mail server settings in the app; the PDF is not attached, the link is in the text). Sending a Draft marks it Sent (a quotation that needs approval shows no send buttons). The **PDF link** needs no sign-in and works from sending **until the end of Valid till** (no separate setting); after a **revise** it shows "replaced by a newer version", after Valid till "expired". Every version has its own link. A Draft's PDF carries a **DRAFT** mark. The **Advance (n%)** row prints only when Settings → Workflow has an advance % above 0. The PDF follows docs/samples/quotation.pdf until Mostrar sends their own; the approved design prints as a "Design Rev B · approved …" row (task 1.10). QuestPDF runs under the free Community licence (Mostrar's revenue is under US$1 million).
- Decided 17 Dec 2026 (task E.2, owner's answers all recommended): each catalogue line of the quotation PDF (typed by hand or counted from a shop design) prints the **product's main photo** (else its oldest photo, as on the product page) about 12 mm square **left of the item name**; typed lines, charges, and products with no photo or a damaged one print as before, with no gap. Always on (no setting). Photos are shrunk inside the PDF, so it stays small for WhatsApp. The quotation page in the app is unchanged. There is no sales-order PDF.
- Decided 28 Dec 2026 (task J.8, owner's answers): **item photos on every PDF that lists items**, left of the item name, by the E.2 rule (main photo, else the oldest). About 12 mm: quotation, purchase order, delivery challan, props table of the shop design sheet; 10 mm: tax invoice, credit note, job card components. A purchase order uses the oldest picture in the material's Files (materials have no main photo). No photo, a damaged one or no product (typed items, charges, bases, trays, backdrops; job card components typed by hand or renamed, and the same items on the challan; a component of a card made before the H.2 update has no order line and takes the photo of the order item with exactly its name, when that is one product: for the picture only, never for quantities) prints as before, with no gap. The payment receipt (it lists no items), the wall elevation and the prop layout have no photos. Always on (no setting). A PDF made again shows **today's** photo, also on an old invoice. Rows are taller, so a long document may need one more page. No migration.
- Decided 19 Dec 2026 (task E.11, owner's answers all recommended): a **typed line** may carry its own optional **L × W × H** (whole mm, typed in mm/cm/inch, 1–100,000 each), **finish** and **colour** (any active item of the Finishes / Colours lists). They print under the line on the quotation and invoice PDFs ("2000 × 500 × 100 mm · Velvet · Navy"), go to the order line, and **Copy order lines** on the job card fills Size and Finish from them. Lines counted from a shop design keep their size in the description; older quotations are not changed. Charges never have a size.

---

## 6. Sales Orders

### Record

| Field | Notes |
|---|---|
| Order no.\*, Date\* | |
| Customer\*, Showroom (delivery site) | |
| Quotation (and version) | Source |
| Salesperson\* | |
| Promised delivery date\* | |
| Installation required | Yes/No |
| Lines | Copied from the quotation (editable by the Owner until a job card exists) |
| Totals | As on the quotation |
| Advance required | Calculated from the advance rule on the conversion day; no per-order change (decided 28 Nov 2026, task 2.2) and no Owner override of the rule (19 Nov 2026) |
| Advance received | All money received for this order: its valid receipts, customer credit set on it (task H.3) and payments on its invoices, not credit notes (read only; task F.46) |
| Status\* | Confirmed, In production, Ready, Dispatched, Installed, Closed, On hold, Cancelled |
| Cancel reason | Required when cancelled |
| Short close reason | Required for *Close with what was sent* (task H.3) |

### Screens
- **Orders** list (filters: status, salesperson, due this week, late). Two extra choices in the status filter (tasks H.2 and H.9), the same rules as the dashboard figures: **Waiting for advance** (Confirmed, advance not fully in) and **Not yet invoiced** (Ready, Dispatched, Installed, or In production with a part sent, with something left to bill; On hold left out).
- **Order detail** with tabs: Lines, Design, Job cards, Receipts, Invoices, Dispatch, Activity.

### Rules
- **Items at ₹0** (task J.1, 25 Dec 2026): making the order names them and needs the tick **Give these free?**; the API refuses without it. Anyone who may make orders may tick. Charges at ₹0 and 100% discounts are not asked about. *Raise invoice* names them again, without a tick; an invoice with a total of ₹0 is Paid at once.
- The quotation has the same next-step line (task G.3, `quotationNext.ts`).
- **Every record page has it (task G.6)**, except products and suppliers (lists, not work): lead, customer, site design, job card, challan, installation, invoice, credit note, purchase order, goods receipt, supplier bill, supplier payment, expense, material. Rules that are new:
  - A finished challan, installation, job card or invoice says *All done* and what its order needs next, with *Open the order*.
  - Customer: overdue money first (who may receive it; free credit before new money, task H.3), else a new shop design.
  - A cancelled, lost, rejected or switched-off record says **Stopped**, not *All done* (task H.8).
  - Free credit of the customer: **Use credit** comes before *Receive payment*, on orders and invoices (task H.3).
  - Site design: *Make quotation* once something we charge for stands in it; a newer revision is finished first, then the quotation is updated.
  - Material: low stock offers *Order this* (the order form starts with it and its reorder quantity), unless it is on a purchase order already: that order is finished, approved, sent or waited for.
  - Goods receipt: posted → *Make supplier bill*, until it is billed; a Draft whose purchase order takes no more goods can only be deleted.
  - Challan: a job moved back after the challan was made stops *Dispatch* and is named.
  - An empty list says how its first record is made, or which role makes it.
- The **next-step line** (task G.1) names one step from the order's status, its open work and the person's rights: advance, job card, job, challan, invoice, installation, balance. Who has no right to it reads *Waiting for* the roles that do.
- **Start making** (task G.2): one tap on a Confirmed order with the advance in makes one job card from all its product lines (title = customer · order number) and starts it, in one save. Needs Job cards Create and Production board Edit. An order that has a card starts that one or gets it back, never a second; if the advance is short no card is made. *Make in parts* opens the job card form. Undo leaves the card Open.
- After production starts only the promised date and Installation required can change, until Closed or Cancelled; unticking is refused once an installation exists (task G.1).
- An order has one draft invoice at a time: *Make invoice* opens the draft there is (task G.1).
- Status moves automatically from the linked records: first job card started → In production; all job cards packed → Ready; challan dispatched → Dispatched; installation signed → Installed; fully invoiced and paid → Closed.
- Production cannot start until advance received ≥ advance required. Nobody can override it, not even the Owner (decided 19 Nov 2026, confirmed 28 Nov 2026 for task 2.4); with the default 0% there is no rule.
- On hold works from Confirmed, In production or Ready, and Resume returns to the status it was held from (task 2.4).
- Cancelling an order with receipts asks what to do with the money (refund or keep as customer credit).
- *Task F.47 (24 Dec 2026):* after production started only the **Owner** (full access) may cancel, and only while no challan is dispatched and no invoice is raised. The job cards stop where they are: no moves, no material issue (return works), not in the job reports.
- **Use credit on an order** (task H.3): free credit of the customer, oldest first, up to what the order still needs. It counts for the advance rule, is taken off the invoice at Raise, and goes straight to the open invoice when there is one. Needs Receipts Create. Refused on a Cancelled or Closed order. *Take credit off* frees what no invoice used. Cancelling the order frees it too; the refund question is only about the order's own receipts.
- **Close with what was sent** (task H.3): Owner (full access) only, once something is dispatched, with no challan waiting to go and the order not on hold. Quantities start with what was sent (from the job cards' order lines); where that is not known the box is empty and must be typed. Never below what is billed or sent, and at least one must be lower. Charges stay in full and can be lowered. The order gets new totals, unsent job cards become Cancelled, money above the new total becomes customer credit, and the order follows its status rules as always. Cannot be undone. An order with nothing sent is cancelled instead.

---

## 7. Job Cards & Production

### Record: Job card

| Field | Notes |
|---|---|
| Job card no.\*, Sales order\* | One order can have several job cards (for example one per counter) |
| Title | For example "Counter 1, main showcase" |
| Created on, Target date\* | Target defaults to the order's promised date minus packing time |
| Components\* | Component name, product/variant (optional), size as text with its unit (L × W × H; copied sizes follow **Show sizes in**), qty, material, finish, colour, notes. This follows their current job card format (for example Main base 86.4 × 40.4 × 1, qty 1). A component copied from the order remembers its order line (task H.1): what was sent is counted from it. Typed or renamed components: *not known*, never 0. |
| Stages | From Settings: name, planned days, started on, done on, status (Waiting, In progress, Done), note |
| Current stage | Read only |
| QC | Result (Pass, Rework), note, photos; rework sends it back to a chosen stage |
| Photos | Progress and finished photos |
| Status\* | Open, In production, QC, Packed, Done, On hold, Rework, Cancelled (task H.3: its order was closed with what was sent; no moves, material return only) |

### Screens
1. **Job cards** list.
2. **Production board**: columns = stages; each card shows customer, order no., target date and a **Late** badge. Tap to move it to the next stage. Built phone-first for the Owner on the workshop floor.
3. **Job card detail**: components table, stages timeline, materials issued, photos.
4. **Job card print** (A4): header and components table with product photo (task J.8), size and quantity, in our own job card design (`docs/samples/job-card.pdf`). Mostrar does not supply one.

### Rules
- Stages are done in order. Moving back is allowed only through QC rework or by the Owner with a note.
- **Late**, with the reason, the most serious first (task J.4, 25 Dec 2026): **Target date passed**; **Stage over its days** (in progress for longer than planned); **Too few days left** (less time to the target date than the stages still to do need). The board has *All jobs* / *Late (n)*; the dashboard opens it on Late.
- Job card Packed, moved back or deleted, and order Resume → recalculate the order status (one function, task F.46).
- **Forward moves are one tap with Undo** (task F.46, 24 Dec 2026, replaces the confirm of task 2.4): Undo only by the person who tapped, within 2 minutes (the button shows about 12 s), only for Start and Done. QC, Rework and Move back keep their box.
- **Two people on one document:** a change to a line, stage or box counts as a change of the whole job card, goods receipt, challan, invoice, purchase order or supplier bill; the second save is refused (409).

*Built in task 2.3 (decided 28 Nov 2026): a job card is made from an order that is Confirmed or In production (one or more per order); components are typed or copied from the order lines (name, size typed in cm the way the workshop writes it, pieces, material, finish with colour, short note; the product/variant link is not kept); the production stages are copied from Settings with their standard days when the card is made; target date starts at the promised date minus the last stage's days; the print is A4 with no prices, shows the newest 3D snapshot of the order's shop design, a fixed six-line QC checklist and three signature lines (since task J.8 also the product photo beside each component copied from the order and not renamed); a card changes or is deleted only while Open (stage moves, QC, photos, late flag and the other statuses come with 2.4).*

*Built in task 2.4 (decided 28 Nov 2026): the board has a Not started column, one column per Settings stage and a Packed column; on a phone stage chips with counts show one column at a time; each card has one button with a confirm (Start, Done → next stage, QC check, and Move back for the Owner only); the QC stage is the one ticked **QC check** in Settings → Workflow; QC Pass moves on, Rework sends the job to a chosen earlier stage with a required note and optional photos, and the job shows Rework until it reaches QC again; Late uses calendar days; there is no separate job hold (a job follows its order's hold and cannot move then); Packed stays on the board until dispatch, which will set Done; the advance rule has no override (19 Nov decision kept).*

---

## 8. Inventory & Purchase

### Records

**Material**: code\*, name\*, category\* (Board, Fabric, Foam, Metal, Foil, Adhesive, Hardware, Packing material…), unit\*, minimum stock, reorder qty, HSN, GST rate, last purchase rate, average cost (read only), active.

**Stock transaction** (one row per movement): date\*, material\*, type\* (Opening, Goods receipt, Issue to job, Return from job, Adjustment), qty in or out\*, rate, reference document, note.
- Stock on hand = the sum of the transactions.
- Valuation uses the **weighted average cost**.

**Supplier**: name\*, GSTIN, contact person, mobile, email, address, state\*, payment terms (days), materials supplied, active.

**Purchase order**: PO no.\*, date\*, supplier\*, expected date, lines (material\*, qty\*, rate\*, GST %, amount), terms, status (Draft, Approved, Sent, Part received, Received, Closed, Cancelled).

**Goods receipt (GRN)**: GRN no.\*, date\*, supplier\*, PO (optional), supplier invoice no. and date, lines (material, received qty, accepted qty, rejected qty, rate).

**Material issue**: date\*, job card\*, lines (material\*, qty\*), issued by. Returns work the same way in reverse.

### Screens
1. **Materials** list with stock on hand and a low-stock filter.
2. **Stock ledger** per material.
3. **Issue to job card** / **Return from job**.
4. **Stock adjustment**: Owner only; a reason is required.
5. **Suppliers**.
6. **Purchase orders**, with PDF and Send on WhatsApp.
7. **Goods receipts**.

### Rules
- An accepted GRN increases stock; an issue decreases it; negative stock is blocked unless allowed in Settings.
- A PO above the role's approval limit needs Owner approval (the Owner has no limit).
- Material cost per order = the issued quantity × average cost at the time of issue (for the order profitability report).
- Ready-made finished stock (for example standard busts kept in stock): **No** (decided 28 Nov 2026, after Mostrar's item list: busts, stands, trays, pads and hooks are made to order, so they are products, not stock).

*Built in task 3.1 (decided 28 Nov 2026): material code typed (capitals, unique); **one unit** per material (no purchase-unit conversion); the 8 categories above start in the Material categories list; opening stock (quantity, rate, date) is entered on the material form, the rate is required with a quantity, and it can be changed while it is the only ledger line (then it is fixed; correct with an adjustment); the unit is fixed once stock is recorded; **low stock = on hand at or below the minimum** (no minimum = never low); the stock ledger is a tab on the material page, newest first with the balance after each line; cost figures (average cost, stock value, rates) only for people with See cost; materials are switched off, never deleted.*

*Built in task 3.2 (decided 28 Nov 2026): suppliers are switched off, never deleted, with "materials supplied" as a plain note and the state deciding CGST + SGST or IGST; purchase orders are edited only while **Draft**; **Submit** approves at once when the total is within the person's PO approval limit (Owner, or a blank limit, = no limit), otherwise the order is **Pending approval** (a status added to the spec's list) until someone with the Approve right whose limit covers the total approves it or returns it with a reason; an Approved order is sent (the box gives the supplier's number or email and a message; the PDF is downloaded and attached by hand) and can be cancelled with a reason until goods are received; rates are typed (no last-rate fill until goods receipts set it), GST per line; rates, amounts and totals need **See cost**; terms start from the Purchase order print layout; since task J.8 the PDF shows each material's photo (the oldest picture in its Files). Part received, Received and Closed come with goods receipts (3.3). No bell alert for "waiting for approval" yet (as with quotations; the list shows a notice to approvers).*

*Built in task 3.3 (decided 28 Nov 2026): a goods receipt is a **Draft** until **Post**; Post puts the accepted quantities into stock (weighted average cost; last purchase rate set) and moves the linked order to Part received (any line still short) or Received (every line fully accepted); edited or deleted only while Draft, never after posting (a mistake is fixed by a stock adjustment, task 3.4); against an order the lines come from its open balance and accepted cannot go above it, a direct receipt (no order) types its lines; rejected = received − accepted, never reaches stock, stays open on the order until the Owner-side **Close order** (Approve right) ends it; supplier invoice no. and date are plain optional fields (supplier bills come in task 4.3); rates need **See cost** (as on purchase orders); no GRN PDF yet; the permission row Goods receipts gained Export.*

*Built in task 3.4 (decided 28 Nov 2026): there is **no material issue document or number**; the job card's **Materials** tab has **Issue** and **Return** boxes and each line goes straight into the stock ledger with the job card on it (`Issue to job` / `Return from job`, reference = job card number). Issue and return need **Edit on Materials**; the tab is seen by anyone who sees the job card (cost with See cost). Issue while the job is not Packed or Done, return until Done. A return cannot exceed the job's net issued quantity and goes back **at the job's own average issue rate**, so the order's cost drops by exactly that. Material cost per order = net issued × rate (shown on the job card and the order Summary). Stock adjustment: **Owner only**, add or remove with a **free-text reason**; added stock comes in at a typed rate or the average cost. Negative stock follows Settings → Workflow (off by default). A job card with material still on it cannot be deleted. **Low stock** alert: an active material at or below its minimum, to the Owner (Settings → Notifications), opens the material, clears by itself. Materials per unit on products (§4) is not built.*

---

## 9. Dispatch & Installation

### Records

**Delivery challan**: challan no.\*, date\*, sales order\*, job cards included\*, delivery address (showroom)\*, packages (box no., contents), transporter, vehicle no., LR no., driver phone, status (Ready, Dispatched, Delivered), delivered on, received by.

**Installation**: sales order\*, planned date, done on, done by, notes, before and after photos, customer sign-off name, sign-off photo, status (Planned, Done).

### Screens
- **Dispatch** list.
- **Challan form and print**.
- **Installation** list, phone-friendly, with photo upload.

*Built in task 5.1 (decided 29 Nov 2026): a challan is made from the order's Dispatch tab and takes **Packed** job cards of that order (all ticked at first; part deliveries allowed; a job card is on one challan only); boxes are numbered 1, 2, 3… in order; Ready → **Dispatched** (its job cards become Done; the order becomes Dispatched when every job card has gone) → **Delivered** (date, received by); a Ready challan can be deleted, a dispatched one cannot, but its transport details stay editable until Delivered; the challan page and print list each job card's components with size, finish and quantity (task H.4) and have **no prices**; the print shows the product photo beside each item (task J.8); **WhatsApp** uses the Dispatch message ({DocNo} = order number, {Link} = challan and transport details, as challans have no public link); the invoice print shows the dispatched challan numbers. One **installation** per order, planned once something is dispatched and only when Installation required is ticked; the photos (before, after, signed sheet) are its attachments; **Done** needs the fitter, the sign-off name and at least one photo, cannot be undone, and makes the order Installed. **Closed** is automatic: fully invoiced, every live invoice Paid, and dispatched (installed when required); it goes back when that stops being true. Challan and installation status names can be renamed in Settings → Workflow. The Dispatch row gained an Export column.*

*Task G.5 (24 Dec 2026): **Fitted**, one box on the order and on the visit: photos (at least one), fitted on (today), fitted by (the planned fitter), signed by (the contact of the delivery site, else the customer's main contact). It makes the visit if there is none and continues the planned one; without a visit it needs Dispatch Create and Edit, with one Edit. The visit is made when the first photo is added, so stopping half-way leaves a Planned visit that can be finished. Planning a visit first, and Delivered on the challan, are optional.*

---

## 10. Billing & Payments

### Records

**Invoice**

| Field | Notes |
|---|---|
| Invoice no.\*, Date\* | No. from the numbering series (never restarts) |
| Customer\*, Billing address\*, Shipping address | |
| Place of supply\* (state) | Decides CGST + SGST or IGST |
| Sales order | Lines are copied from it; partial invoicing is allowed (quantity left to bill is tracked) |
| Lines | Description, HSN, qty, unit, rate, discount, taxable, GST %, CGST/SGST/IGST amounts, total |
| Totals | Taxable, taxes, round off, grand total, amount in words |
| Advance adjusted | Pick advance receipts for the order |
| Due date | Date + customer payment terms |
| Balance (read only), Status | Draft, Raised, Part paid, Paid, Cancelled |
| E-invoice fields | IRN, Ack no., QR code: placeholders for later **[Confirm]** |

*Built in task 4.1 (decided 28 Nov 2026): made from an order that is not Cancelled or On hold; only the quantity (and a missing HSN) changes on the Draft, never rate, discount or GST; nothing billed beyond what is left on the order; place of supply from the order, changeable on the Draft; number given at Raise (deleted drafts leave no gaps); the order's advance receipts are adjusted at Raise, oldest first, one receipt can be split over invoices; Raise needs an HSN on every line; date today or earlier, due date = date + customer payment terms; cancel with a reason gives the advance back to the order; print as Original / Duplicate / Triplicate, UPI QR for the balance from the printed bank account's UPI ID, Reverse charge always "No"; Challan row (the dispatched challan numbers) added in task 5.1; e-invoice fields not stored. Task H.4: a Draft line shows how many were sent (nothing when not known); billing more than was sent is a warning, never a stop. Task J.8: the print shows the product photo beside each item.*

**Receipt**: receipt no.\*, date\*, customer\*, mode\* (Cash, UPI, Bank transfer, Cheque), reference (UTR or cheque no.), bank account, amount\*, allocations (to invoices, or as an advance against an order).

*Built in task 2.1 (decided 28 Nov 2026): advance receipts against an order only (allocation to invoices comes with Billing). Total received on an order cannot exceed its total; bank account required unless the mode is Cash; a wrong receipt is cancelled with a reason by a person with the Delete right (Owner), never edited; cancelling an order asks Refund or Customer credit for the money received; A5 landscape print.*

**Credit note**: no.\*, date\*, invoice\*, reason\*, lines or amount, GST reversed in the same split as the invoice.

*Built in task 4.2 (decided 29 Nov 2026 with the owner, all the recommended answers): a payment is received on the invoice, the customer page or Outstanding and split over the customer's open invoices, oldest due first (the invoice it was opened from first), changeable, never above an invoice's balance; what is not set against an invoice is **customer credit** (so are advances kept as credit when an order was cancelled); credit is used only with **Use credit**, on an invoice or (task H.3) on an order, oldest credit first. A credit note credits back **invoice lines by quantity** at the line's rate, GST in the invoice's split; no Draft, the CN number is given on save; the part that fits the invoice's balance lowers it, the rest is customer credit. Only the Owner cancels a receipt or credit note (reason needed); what it paid or credited is taken back and the invoices return to Raised / Part paid. An invoice with a payment or credit note cannot be cancelled (advance alone still can). New permission row **Credit notes** (`billing.creditnote`).*

*Task H.3: **Pay back credit** on the customer page records free credit paid back (amount, date, paid back by, bank account, reference; Receipts Create). It lowers the free credit and counts as a minus in Collections. The Owner cancels a wrong entry (Receipts Delete). A receipt or credit note of which a part was paid back cannot be cancelled before that. Money of a cancelled order chosen as Refund is **not** recorded here but with Mark refunded on its receipt.*

*Task H.4: **Bill these goods again**, a tick on the credit note, for a wrong invoice that is already paid: the credited quantities are open to bill again, a Closed order reopens, and the money is customer credit for the new invoice. Empty = goods back or price reduced: not billable again. Such a note cannot be cancelled once the goods are billed again. **[Confirm]** with the accountant before the first real use.*

**Supplier bill**: supplier\*, supplier's bill no.\* and date\*, GRN link, lines with GST, total, due date, status.

**Supplier payment**: no., date, supplier, mode, reference, amount, allocations to bills.

**Expense**: date\*, head\*, amount\*, GST (optional), mode, paid to, note, attachment.

*Built in task 4.3 (decided 29 Nov 2026 with the owner, all the recommended answers): a supplier bill has no number of its own (the supplier's bill number identifies it, one per supplier, no Draft); it can be made from a posted goods receipt (lines from the accepted quantities; one live bill per receipt) or typed; GST per line like a purchase order; due date = bill date + the supplier's payment terms (changeable); edited only while nothing is paid on it, cancelled with a reason. A supplier payment is split over the supplier's open bills, oldest due first (changeable), never above a bill's balance and always the whole amount: there is no supplier advance or credit in version 1; only the Owner cancels a payment (reason needed) and its bills go back to Open / Part paid. Payables show ageing from the due date (Not due, 1–30, 31–60, 61–90, Over 90) with export and print. Expense heads come from Settings → Lists; the amount is the total paid and the GST part is optional; photos go to Attachments. New permission rows Supplier payments and Payables; amounts on bills are not cost fields (the screens are for Accounts and the Owner).*

### Screens
1. **Invoices** list; **Invoice editor**; **Invoice print** (GST tax invoice with an HSN-wise tax summary, bank details and UPI QR).
2. **Receipts**, with a quick "Receive payment" button on customer and invoice screens.
3. **Outstanding**: customer-wise with ageing (0–30, 31–60, 61–90, 90+) and a WhatsApp reminder button. *Built in task 4.2: ages are days past each invoice's **due date**, shown as Not due, 1–30, 31–60, 61–90 and Over 90; four totals cards; Overdue only filter; export and print. The reminder is one per customer (overdue invoices, or all open ones when none is overdue), sent to the primary contact, noted in Activity. The starting Payment reminder WhatsApp text no longer has "Details: {Link}" (invoices have no public link yet; {Link} is filled with nothing). A Payment overdue bell alert is built (Accounts + the customer's salesperson since task J.2, 1 day after due at the start). Task F.50: a customer's account opens only for customers, or customers with an invoice, in the person's Outstanding records; others answer "not found". Task J.2: a person also sees what the customers they look after owe on an earlier salesperson's invoices; an invoice they may not open is a plain number.*
4. **Supplier bills**, **Supplier payments**, **Payables** with ageing.
5. **Expenses**.

### Rules
- GST is calculated per line; the invoice total is rounded to the nearest rupee and the difference is shown as round off.
- A Raised invoice cannot be edited. Corrections are made by cancelling it (any time, as long as no payment is recorded against it; decided 18 Nov 2026) or with a credit note.
- Payments cannot be allocated beyond an invoice's balance; any excess stays as customer credit.
- **Money is recorded once** (task F.45, 23 Dec 2026): receipts (order and customer), credit notes, supplier payments and new expenses send their own key. The same key and details again gives the first record; changed details, or a record cancelled since, is refused with its number. After a lost answer (30 s) the form asks **Try again** or **Change details**, also after closing the page.
- **Raised invoices and credit notes are frozen** (task F.45): seller and buyer name, address, GSTIN and ship-to are stored at Raise and used by the page, the PDF, the sales register and the GST summary (raised without GSTIN stays B2C). Logo, signature, bank, UPI and item photos (task J.8, owner 28 Dec 2026) on a reprint are today's; lists and search use today's name; documents raised before F.45 follow today's details. A credit note copies its invoice's buyer and uses today's seller. **[Confirm]** with the accountant.
- **Export for Tally** (invoices, receipts, credit notes) as **Tally XML** (vouchers import). *Built in task 4.5 (29 Nov 2026, owner's answers all recommended): button on the Invoices list; a date range (up to a year, default this month); Sales vouchers for Raised / Part paid / Paid invoices, Receipt vouchers for valid receipts, Credit Note vouchers for issued credit notes; ledger-only (no stock items); ledger names (Sales, CGST, SGST, IGST, Round off, Cash) typed on the dialog and remembered in the browser, bank ledger = the receipt's bank name; customers added as Sundry Debtors ledgers; nothing is marked as exported, so a period imported twice doubles in Tally. A cancellation after an export does not reach Tally. Task H.3: **Payment** vouchers for credit paid back and for refunded receipts, on the day they were paid; a refunded receipt uses the receipt's own bank, and its narration says to check it **[Confirm]**; receipts and credit notes need their View right; removed bank accounts keep their name (task F.46). Task J.3: one ledger per customer; with equal names (capitals ignored) the oldest keeps the plain name and the others are `Name (code)`, as is a customer named like a bank or a typed ledger **[Confirm]**; an all-₹0 invoice is left out (task J.1). **[Confirm]** the accountant's test import into Tally (ledger names, voucher types) before go-live.*
- TDS/TCS is out of scope for v1.

---

## 11. Dashboard & Reports

### Dashboards
| Owner | Salesperson | Accounts |
|---|---|---|
| Today's follow-ups (all), new leads this month by source, pipeline value by status, quotes waiting for approval | My follow-ups (today and overdue) | Orders ready or dispatched but not invoiced |
| Orders in production, late jobs, production board summary | My open leads and quotes | Overdue invoices |
| Deliveries due this week | My orders and their stage | Collections this month |
| Outstanding total and overdue, collections this month | My customers' outstanding | Payables due this week |
| Sales this month vs last month, low stock count | My sales this month | Expenses this month |

Built in task 4.4 (decided 29 Nov 2026, all the recommended answers): there is **one dashboard page**. Each card shows only when the person can open the list behind it, and its number is counted in their data scope, so the three columns above come from the roles' rights, not from role names. **Sales** = raised invoices before GST (cancelled left out), by invoice date. The **Sales by month** chart covers this month and the 5 before it. **This week** = today and the next 6 days (IST). Every card opens its list with the same filter, and the numbers match that list.

*Task H.9 (25 Dec 2026):* **Needs attention** comes first: one line per thing to do, from the person's alerts and the dashboard's own figures, late ones in red, eight lines and then *Show all*. Under it the figures in up to four cards (Sales, Production, Stock, Money); each figure is a row that opens its list, a zero is grey. New figure **Waiting for advance** (count, and what is still to come). *Not yet invoiced* opens Orders with that filter. *Collections* is less the money paid back. Then Sales by month, Pipeline, New leads by source, Orders by status, Production board; empty parts are left out.

### Reports (all with filters, Excel and PDF export)

| Area | Reports |
|---|---|
| CRM | Leads by source, lead conversion, lost reasons, follow-up compliance, salesperson performance |
| Sales | Quotation register, order register, pending orders, delivery performance (promised vs actual) |
| Production | Job cards by stage, delay report, average days per stage |
| Stock & purchase | Stock summary, stock ledger, low stock, material consumption per order, purchase register, supplier-wise purchases |
| Finance | Sales register (GST: B2B, B2C and HSN summary for GSTR-1), outstanding and ageing, collections, payables, expenses |
| Owner only | Order profitability (sale value vs material cost), customer-wise sales and margin |

The Salesperson sees reports filtered to their own data. Owner-only reports need "See cost".

Built in task 5.2 (decided 29 Nov 2026, all the recommended answers): one **Reports** page with a report drop-down grouped by area, From/To dates (default this month) where the report has dates, Excel (Export right) and Print (browser print, Save as PDF; Print right). A report is listed only for a person who can View the screens it reads, and its numbers use those screens' data scope (the Reports row has none of its own, task F.51); **cost reports** (Purchase register, Supplier-wise purchases, Order profitability, Customer-wise sales and margin) also need "See cost". Sales are before GST; credit notes are taken off only in the GST reports (Sales register shows them as minus rows; B2B = customer has a GSTIN; HSN summary nets them). Purchase reports come from purchase orders (Draft, Pending approval, Cancelled left out). Follow-up compliance counts open leads against Next follow-up plus calls, visits and WhatsApps logged in Activity. Profitability = order value before GST against material issued to its job cards net of returns. Outstanding and Payables ageing reuse the screens' services.

---

## 12. Website Showcase: DROPPED

Decided 25 Nov 2026: the ERP does **not** publish products, photos or a gallery to the website (tasks 1.12 to 1.14 are dropped). The website in `E:MOSTRAR_WEBSITE` stays hand-edited. What stays: **website enquiries become leads** (task 1.5, Settings → Website: default person + enquiry key).

## 13. Site Designer

**Plan picture: removed on 31 Dec 2026 (owner).** Tracing the walls over an uploaded plan (task E.10) is no longer on the screens; people type the wall sizes or draw the room. Pictures already saved stay on the server but are not shown.

**Placing units and props** (task F.49, 24 Dec 2026): a new or copied unit always goes to a free spot, else a plain *No room* message and nothing is added; Fill wall and Copy units from leave out only what would hit a counter or a corner; Swap for lowers the count to what fits and says so. Details: 06, *Changed in F.49*.

**Arranging props** (task F.52, 24 Dec 2026): a row of props is put in a pattern (Rows, Centre piece, Staggered, Zig-zag, Curve, V, Pyramid, Groups, Diagonal, Circle) or tidied as it stands, seen in 3D first, on this level, this unit or all units of the type. The count never drops without the button saying so; one Undo. Details: 06, *Changed in F.52*.

**See where it lands** (task F.52b, 24 Dec 2026): in the editor's 3D view a dragged prop, row, tray group, base or unit stays as the start mark while a see-through copy moves: green with a tick = fits, red broken line with a cross and a short reason = does not. Let go over red and it lands on the last spot that fits. Guide lines (*In line*, *Middle*) with a gentle snap; the distance to the nearest neighbour or edge; round arrows, 10 mm a tap, one Undo per hold. Not for L counters and Dikko rows.

**One counter at a time** (tasks K.2a, K.2b, K.3, K.5, 31 Dec 2026): a wall counter, front counter, niche counter (boxes that merge and split), niche or Dikko board is designed alone, shelf by shelf. Everything on it can be turned, raised and arranged by hand, and every part has its own colour. It is a shop design with one unit and no walls, with the same numbers, revisions, customer link and quotation. Details: 06 §6.1.

**Ready-made counters** (task K.4, 31 Dec 2026): counters without a customer, seen by everyone with View on Site designs, whatever their data scope. *Add to ready-made counters* and *Copy* always make a copy: neither one changes with the other. No quotation and no revisions until copied for a customer or lead. *Change customer* moves a Draft design (counter or shop) that has no quotation and no other revision; its notes and files move with it, and the screen says so. Details: 06 §6.2.

**Put counters in a shop** (task K.6, 31 Dec 2026): any mix of counters, each as many times as wanted, goes into a new shop or a Draft one and is quoted there together. A joined piece is a **copy**: changing the counter later never changes the shop. A new room is made about square, with enough wall for all wall pieces, and keeps the counters' cream, blue and gold where no colour is picked (`ShopDesign.CounterLook`). Another customer's counter gets its unit type's name in the shop. Details: 06 §6.3.

The full spec is in [06-site-designer.md](06-site-designer.md): records (Shop design, Wall, Opening, Unit, Placement), libraries (props, backdrops, themes), the 3D view and walk mode, design → quotation (per prop plus extra charges), the printed sheets (wall elevation, prop layout, design sheet), permissions, settings and acceptance checks.

Rules in short:
- All sizes are whole **mm**; names are free text.
- Only props, priced backdrops and extra charges go into the quotation. Cabinets, glass and lights are drawn for context and never priced.
- Every colour comes from the shared **colour and material palette**; there is no free colour picking.
- Props are 3D models (`.glb`) from Mostrar's Blender files, one per size (docs/06 §5.2; the prop builder was dropped on 26 Nov 2026).
- Backdrops are priced per piece, per sq ft or lump sum, and can be edited on the quotation line.
- Backdrops are pictures uploaded by hand (no Reference/Own choice and no source link since 18 Dec 2026). The app never scrapes Pinterest.
- A design change after quoting asks to **Update quotation** (a new quotation version).
- The shared 3D link is view-only, shows no prices and no document numbers, and expires. It carries the company's logo and, from the phone in Settings → Company, *Call us* and *WhatsApp* (task H.10).

## 14. Not in version 1
Payroll and HR, a full accounting ledger, a customer portal, a native mobile app, e-commerce, TDS/TCS, multi-currency, and the paid WhatsApp Business API (v1 uses click-to-send links).
