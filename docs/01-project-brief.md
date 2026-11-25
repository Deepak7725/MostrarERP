# Mostrar ERP + CRM: Project Brief

| | |
|---|---|
| Version | 0.1 (draft for review) |
| Date | 17 Nov 2026 |
| Client | Mostrar Pack, Coimbatore (with sister studio Regalo Pack) |
| Built by | Our team (Super Admin) |
| Status | Draft. Items marked **[Confirm]** need an answer from Mostrar. |

---

## 1. What we are building

One web application that runs Mostrar Pack's business from the first enquiry to the final payment:

> **Enquiry → Site visit with live 3D design → Quotation → Design approval → Order → Job card → Production → Dispatch / installation → Invoice → Payment → Repeat order**

The sale starts in the customer's shop. The salesperson enters the wall sizes in mm, and the **Site designer** builds the shop in 3D, fills the showcases with Mostrar's props, and makes the quotation from the prop counts. The customer can walk through the design before the salesperson leaves. See [06-site-designer.md](06-site-designer.md).

CRM (customers, leads, follow-ups) and ERP (orders, production, stock, purchase, billing) live in **one app, one login, one database**, so nothing is typed twice.

The app also **feeds the company website** (mostrarpack.com, currently mostrarpack.netlify.app). The Owner ticks which catalogue items and gallery photos to show, clicks **Publish**, and the website updates. Enquiries from the website come back into the CRM as leads.

## 2. The business in short

- **What they sell:** custom jewellery-showroom displays and packaging. Products include:
  - necklace busts (in graded sizes)
  - counter sets (base, raisers, backdrops, stands)
  - ring, bangle and earring trays and stands
  - window displays
  - velvet and leatherette boxes with foil logos
- **Who buys:** jewellery showrooms, retailers and brands across Tamil Nadu and Kerala.
- **How orders work:** almost every order is **made to order**:
  1. The customer gives counter sizes, product mix and brand colours.
  2. Mostrar draws a 3D layout and issues a job card listing every component.
  3. The workshop builds it in about 10 to 15 days.
- **Where:** studio and workshop in Madukkarai, Coimbatore. They also work in Thrissur and Calicut. **[Confirm]** whether these are branches or only sales areas.
- **Lead sources:** Instagram, WhatsApp, the website form, exhibitions (for example KJIF) and referrals.

## 3. Goals

1. **No lost enquiry:** every lead is recorded, assigned to a salesperson and followed up on a date.
2. **Faster quotes:** quotes are built from the product catalogue and price list, then sent as PDF or WhatsApp from the app.
3. **Every order traceable:** each order has a job card, and everyone can see which production stage it is in and whether it is late.
4. **Know the stock:** raw materials (board, velvet, foam, foil, steel and so on) and finished items, with low-stock alerts and purchase orders.
5. **Correct GST billing:** invoices, receipts and outstanding payments in one place.
6. **One screen for the owner:** a dashboard showing today's follow-ups, orders in production, late jobs, money due and sales by month.
7. **Production-quality design:** every screen follows the Mostrar design system (warm ivory, navy and gold, Marcellus serif titles), the same as Mostrar Inventory, in light and dark, on desktop and phone.
8. **Configurable without code:** roles, permissions, numbering, tax, stages and lists are all set in the **Settings** module.
9. **Website always current:** products added in the app can be shown on the website with a tick and a Publish click. No developer and no code change is needed for new products, photos or contact details.
10. **Design in the shop, not in AutoCAD:** the salesperson measures, designs in 3D and quotes during the visit. The app makes the wall elevation and prop layout sheets.

## 4. Users and access

### 4.1 Super Admin (our development team)
- Runs the **first-time setup**, chooses SQL Server or PostgreSQL, and creates the company and the first Company Admin.
- Has full access to everything, including system settings the client should not touch: database, licence or company limits, feature switches, audit logs and error logs.
- Cannot be edited, disabled or deleted by any client user, and is hidden from the client's user list.

### 4.2 Client user types (three at go-live)
Mostrar starts with **three roles**:

| Role | Work in the app |
|---|---|
| **Owner (Admin)** | Everything, including Settings and users. Also handles design, job cards, production stages, stock, purchase and dispatch. |
| **Salesperson** | Leads, follow-ups, customers, quotations, orders, advance receipts. Sees only their own leads and customers unless the Owner widens it. |
| **Accounts** | Invoices, receipts, outstanding, supplier bills, expenses. Sees cost and payment data; cannot change Settings. |

The role system stays fully configurable in **Settings → Roles & permissions**. If Mostrar later adds a production or store user, the Owner creates a new role there with no code change.

### 4.3 How permissions work (configurable per role)
- **Module × Action grid:** for every module, tick View, Create, Edit, Delete, Approve, Export and Print.
- **Data scope:** a role sees its *own records*, its *branch*, or *all*.
- **Sensitive fields:** hide cost price, margin and supplier rates from roles that should not see them (for example Salesperson).
- **Approval limits:** for example, a salesperson can give up to 5% discount and above that needs Owner approval.
- A user can hold **more than one role**, and gets the combined permissions.

## 5. Scope

### 5.1 In scope (version 1)

| # | Module | Main contents |
|---|---|---|
| 0 | **Setup & Super Admin** | First-time setup wizard, database choice, company creation, system logs |
| 1 | **Settings** | Company and branches, users, roles and permissions, numbering series, GST and tax, units, product categories, production stages, lead sources, statuses, document templates, notifications |
| 2 | **CRM** | Leads, follow-ups and reminders, customers (jewellers) with their showrooms and contacts, activity history, lead-to-customer conversion |
| 3 | **Catalogue** | Products and models (busts, trays, stands, boxes) with sizes, finishes, colours, prices, HSN codes and photos |
| 4 | **Quotation & Design** | Quotations with versions, 3D design files and revisions, customer approval, convert to order |
| 5 | **Sales Orders** | Order, advance payment, delivery date, link to design and quotation |
| 6 | **Job Cards & Production** | Job card per order with component list (size × quantity), production stages, assigned workers, delays, QC |
| 7 | **Inventory & Purchase** | Materials, stock in and out, issue to job card, suppliers, purchase orders, goods received, low-stock alerts |
| 8 | **Dispatch & Installation** | Packing list by counter, delivery challan, installation visit, sign-off photos |
| 9 | **Billing & Payments** | GST invoices (CGST+SGST inside Tamil Nadu, IGST for Kerala and other states), receipts, outstanding and ageing, credit notes |
| 10 | **Dashboard & Reports** | Owner dashboard, sales, pipeline, production, stock, outstanding; export to Excel and PDF |
| 11 | **Website Showcase** | Pick catalogue items and gallery photos for the website, set website text, photos, section and order; preview; **Publish** to the website; publish history and undo |
| 12 | **Site Designer** | Floor plan from wall sizes (mm), wall units, niches and counters, colour and material palette, themes and backdrops, prop library (30–50 props) with an in-app prop builder, 3D view and walk-through, quotation from prop counts, wall elevation and prop layout PDFs, shared 3D link. Full spec: [06-site-designer.md](06-site-designer.md) |

### 5.2 Not in version 1 (later or never)
- Payroll and HR
- A full accounting ledger (we export to Tally instead, **[Confirm]** whether they use Tally)
- A native mobile app (the web app will be fully usable on phones)
- A customer self-service portal
- Online shop or e-commerce
- In the Site designer: AutoCAD/DXF export (decide later), offline use, jewellery on props, AR or camera measuring

## 6. Settings module (the heart of customisation)

Everything below is managed on screens. No developer is needed after go-live.

| Area | What can be set |
|---|---|
| Company | Name, logo, GSTIN, PAN, addresses, bank details, Mostrar Pack and Regalo Pack as one or two companies **[Confirm]** |
| Branches | Coimbatore, Thrissur, Calicut and so on: address, GSTIN if separate, default branch per user |
| Users | Create, disable and reset password; roles; branch; WhatsApp number |
| Roles & permissions | The grid in 4.3, copy role, compare roles |
| Numbering | Prefix and running number per document, for example `QT/0001`, `SO/…`, `JC/…`, `INV/…`. Numbers never restart: there are no financial years in the app (decided 18 Nov 2026); reports use from/to dates. |
| Tax | GST rates, HSN/SAC codes, place-of-supply rules |
| Masters (lists) | Units, product categories, finishes, colours, lead sources, lost reasons, payment modes, expense heads |
| Workflow | Production stages (order, names, standard days), quote validity days, approval rules, discount limits |
| Templates | Quotation, invoice, job card and challan layouts, terms and conditions text, WhatsApp and email message texts |
| Notifications | Who is told what: follow-up due, quote expiring, job late, low stock, payment overdue |
| Website | Website address; the contact details shown on the site (phone, WhatsApp, email, address); website sections; how publishing works (see 7.5); who gets website enquiries |
| System (Super Admin only) | Database info, feature switches, audit log, error log, backups |

## 7. Technology

### 7.1 Front end: React, with Mostrar's own design system
**React + TypeScript + Vite**, styled to match the existing **Mostrar Inventory** app (https://mostrar-inventory.onrender.com). The look must be production quality: see **[05-design-system.md](05-design-system.md)**.

- **Components:** our own component kit (Button, Field, Card, Badge, Table, Dialog…) built with **CSS Modules** on the design tokens, using **Radix UI** primitives for accessible dialogs, menus, tabs, selects and toasts. This is the same approach as Mostrar Inventory.
- **Icons:** Lucide.
- **Data and forms:** TanStack Query (API data), TanStack Table (tables), React Hook Form + Zod (forms), React Router (pages), Recharts (charts, themed with the tokens).
- **Fonts:** Marcellus (display), IBM Plex Sans (body), IBM Plex Mono (labels and numbers), self-hosted.
- **3D (Site designer):** Three.js through React Three Fiber and drei, with props as compressed `.glb` files. Runs in the browser on laptops, iPads and Android tablets.
- **Light and dark themes** from day one.
- **TypeScript** catches mistakes between the API and the screens. API types are generated from the .NET OpenAPI file.

Why not a ready-made library like Ant Design or MUI: they come with their own visual style, and bending them to the Mostrar look (serif titles, gold active markers, mono table headers, tables that become cards on phones) costs more than building a small kit on Radix. It also keeps the ERP and Mostrar Inventory looking like one product family.

Alternatives considered:
- **Angular:** also solid for ERP, but heavier and slower to build.
- **Blazor:** all C#, but a smaller component ecosystem and weaker results for large data-heavy screens.

### 7.2 Back end: .NET Web API
- **.NET 10 (LTS)** ASP.NET Core Web API.
- Layered projects: `Api` (controllers) → `Application` (business rules) → `Domain` (entities) → `Infrastructure` (database, files, PDF, WhatsApp).
- Authentication: JWT access token plus refresh token; passwords hashed with ASP.NET Core Identity's hasher.
- Every API checks the user's permission (module + action + scope) on the server, not only in the UI.
- Supporting libraries:
  - QuestPDF for quotation, invoice and job card PDFs
  - ClosedXML for Excel export
  - Serilog for logging
  - Swagger/OpenAPI for API docs

### 7.3 Database: SQL Server **or** PostgreSQL, chosen at first-time setup
The same Web API must run on either database. The recommended approach:

- **EF Core** with both providers (`Microsoft.EntityFrameworkCore.SqlServer` and `Npgsql.EntityFrameworkCore.PostgreSQL`).
  - One set of C# entities and LINQ queries; EF writes the right SQL for each database.
  - **Two migration sets** (one per provider) are generated from the same model, so tables are created correctly on either database.
- **Avoid per-database `if` branches.** Our Aegent API uses Dapper plus stored procedures with `if (IsPostgreSQL)` checks in the repositories, which doubles the SQL to write and test. Using EF Core for normal screens removes most of that.
- **Dapper is still allowed** for a few heavy reports. Each such report then has one query file per database, kept side by side.
- **Rules that keep both databases working:**
  - All dates are stored in **UTC**; the screens convert to IST.
  - Money is always `decimal(18,2)` with explicit precision.
  - Keys are `bigint` identity or GUID; never provider-specific types.
  - Text search is case-insensitive in both databases. SQL Server is case-insensitive by default, but PostgreSQL is not, so search goes through one shared helper.
  - Concurrency checks use an app-managed version column, not SQL Server `rowversion` or PostgreSQL `xmin`.
  - No raw SQL in business code.
- **Automated tests run against both databases** on every build, so a change that breaks one is caught.

### 7.4 First-time setup (Super Admin only)
1. When the app starts and no database is configured, it opens the **Setup** screen. Nothing else works yet.
2. The Super Admin enters a **setup key** (printed in the server log or set in the server config), so a stranger cannot run setup.
3. Choose **SQL Server** or **PostgreSQL**, then enter server, port, database name, user and password, and click **Test connection**.
4. The app creates the database tables (runs that provider's migrations) and loads default data: the three default roles (Owner, Salesperson, Accounts), GST rates, units and production stages.
5. Create the **Super Admin** login, then the **Company** and its first **Company Admin**.
6. The connection details are saved encrypted on the server (ASP.NET Data Protection). The Setup screen then **locks itself permanently**.

   *Built in task 0.4 (18 Nov 2026):* the setup key is generated automatically and printed in the server log (or set as `Setup:Key`); setup also creates a "Head office" branch; default GST rates are 0, 5, 18 and 40% active with 12% and 28% switched off (GST 2.0); passwords need 8+ characters with a letter and a number. Back up the server's `App_Data` folder together with the database.
7. Changing the database type later is a Super Admin server task (backup → new setup → data move). It is not a button for client users.

### 7.5 Files and integrations
- **Files:** 3D renders, design PDFs, product photos and installation photos are stored on server disk at first, with S3-compatible storage later if needed.
- **WhatsApp:** version 1 uses "click to send" links that open WhatsApp with the PDF link and message pre-filled (free). The paid WhatsApp Business API is optional later.
- **Email:** SMTP (for example their own domain or Gmail) for quotes and invoices. Decided 25 Nov 2026 (task 1.9): quotations are emailed from the salesperson's **own mail app** (the app fills in the address, subject, text and PDF link), so no SMTP settings for now; SMTP may come later for alert emails or invoices.
- **Website (both directions):**
  - **Enquiries in:** the enquiry form on mostrarpack.com creates a lead in the CRM automatically.
  - **Products out:** the Website Showcase module publishes the chosen items to the site. The website stays a fast static site on Netlify (code in `E:\MOSTRAR_WEBSITE`). Publishing writes one data file (`/data/catalogue.json`) plus web-ready photos, and the site's sections (We suggest, Necklace busts, Showroom sets, Trays & stands, Packaging, Gallery, Contact) are drawn from that file.
  - **Two ways to deliver it,** chosen in Settings → Website:
    - **Push to Netlify (recommended):** the app uploads the file and photos to Netlify using a Netlify access token (entered by the Super Admin). The website keeps working even when the app server is off or offline, which suits an office server.
    - **Live feed:** the app serves a public, read-only feed of published items only, and the website reads it. This is simpler, but it needs the app server reachable from the internet at all times.
  - The website keeps a copy of the last published file inside the site, so it never shows an empty page if loading fails.
- **Tally:** export of invoices and receipts **[Confirm]**.
- **GST e-invoice / e-way bill:** only if their turnover requires it **[Confirm]**.

### 7.6 Hosting (which server and where: **[Decide]**)

**Decided (18 Nov 2026): one server, two separate projects.**
- The code stays as two separate projects in one repo: `backend/` (.NET Web API) and `frontend/` (React). They are built, run and tested separately, and they talk only over HTTP (`/api/...`).
- In production, both run on **the same server and the same web address** (for example `erp.mostrarpack.com`). The React app is built into static files (`npm run build`), and the API serves them. Anything that is not `/api/...` or `/health` gets the React app.
- Why: login cookies and security are simpler (one site, so no CORS and no cross-site cookie rules), and there is only one server to run and back up.
- In development they run as two processes (API on 5080, React on 5173), and Vite forwards `/api` and `/health` to the API.

Still to decide is which server to use:
An ERP holds business data, so it needs a reliable server with daily backups. Free hosting that sleeps or deletes data is not suitable. Options:
- **On-premise:** a PC or server at the Coimbatore office (cheapest month-to-month, but needs power backup and remote access).
- **Low-cost cloud VPS:** for example a 2 vCPU / 4 GB Linux VPS running the .NET API with PostgreSQL. This is usually the lowest-cost reliable option.
- **Windows VPS with SQL Server:** if the client insists on SQL Server (SQL Server Express is free up to 10 GB per database).

## 8. Delivery phases

| Phase | Contents | Result Mostrar can use |
|---|---|---|
| 0. Foundation | Setup wizard, both databases, login, Super Admin, **Settings** (company, users, roles, permissions, numbering, masters), audit log | Admin can configure the system |
| 1. Sell | CRM (leads, follow-ups, customers), Catalogue, **Website Showcase**, Quotation & Design | Sales team works in the app; the website shows products picked in the app |
| 1D. Design at the shop | **Site Designer**: floor plan, units, prop library, 3D and walk mode, quotation from the design, PDF sheets, shared 3D link | Salesperson designs and quotes in the customer's shop |
| 2. Make | Sales orders, Job cards, Production stages | Workshop tracks every order |
| 3. Stock | Materials, Purchase orders, Goods received, Issue to job | Stock and purchase are under control |
| 4. Bill | GST invoices, Receipts, Outstanding, Dashboard | Accounts and owner dashboard live |
| 5. Finish | Dispatch & installation, Reports, Data migration, Training, Go-live | Full use, old sheets retired |

## 9. How we will know it works
- 100% of new enquiries are entered, with a next follow-up date.
- A quotation can be made and sent in under 10 minutes.
- The owner can see every open order's stage and late jobs without calling anyone.
- Stock levels match a physical count within agreed tolerance.
- Outstanding payments are visible per customer, with ageing.

## 10. Open questions for Mostrar
1. Are Mostrar Pack and Regalo Pack **one company or two** (separate GSTIN, separate invoices)?
2. Are Thrissur and Calicut **branches with stock and staff**, or sales areas only?
3. Will we **sell this app to other companies** later (multi-company)? This decides whether Super Admin manages many client companies in one install.
4. How many users at go-live, and how many at the same time?
5. Do they use **Tally** today? Should invoices flow there?
6. Is **GST e-invoicing / e-way bill** required for their turnover?
7. Languages: English only, or also Tamil or Malayalam on screens or prints?
8. What is their **advance payment rule** (for example, 50% before production starts)?
9. With only the Owner handling production, should the Owner update stages **from a phone** on the workshop floor?
10. Hosting preference and budget (see 7.6).
11. **Website:** should the site show **prices** (default: no, "Get a quote" only)? Which sections should come from the app? (Default: all product sections, the gallery and contact details; the 3D intro and design stay as they are.) Which phone and email are correct? (The website and Instagram show different ones today.)
12. **Site designer:** most questions are answered (see [06-site-designer.md](06-site-designer.md) §2). Still to come: the prop list with H × L × D and photos, the default backdrop pricing, who builds each prop, and a check of our colour palette (§11).

## 11. Inputs we need from Mostrar (samples)
- Product catalogue and price list
- The **30–50 props** with real sizes (W × H × D mm), photos and any 3D files, plus their colour themes and backdrop images (for the Site designer)
- One real **quotation** and one real **tax invoice** (their customers already know these layouts)
- A delivery challan or purchase order only if they already use a set format
- Not the job card: we design it as part of the production process (see `samples/job-card.pdf`)
- Current Excel sheets and the customer list
- Supplier list and raw material list
- Production steps with typical days per step
- Payment terms and discount rules
- The reports the owner checks today
