# Mostrar ERP + CRM: Process Map

| | |
|---|---|
| Version | 0.1 (draft, to check with Mostrar) |
| Date | 17 Nov 2026 |
| Related | [01-project-brief.md](01-project-brief.md) |

This is how work flows through the app, step by step, and which **status** each record moves through. Items marked **[Confirm]** are our best guess until Mostrar checks them.

> The diagrams use Mermaid. They display on GitHub, in VS Code with the "Markdown Preview Mermaid Support" extension, or by pasting into https://mermaid.live. The tables below say the same thing in plain text.

---

## 1. The main flow (one order, start to finish)

```mermaid
flowchart LR
    A[Enquiry / Lead] --> B[Site visit: measure + 3D design]
    B --> C[Quotation from the design]
    C --> D[Design approval]
    D -->|Changes asked| D
    D -->|Approved| E[Sales order + advance]
    C -->|Lost| X[Lead lost - reason]
    E --> F[Job card - components list]
    F --> G[Material issue from store]
    G --> H[Production stages]
    H --> I[QC]
    I -->|Rework| H
    I --> J[Packing & dispatch]
    J --> K[Installation & sign-off]
    J --> L[GST invoice]
    K --> L
    L --> M[Payment received]
    M --> N[Repeat order / referral]
    N --> A
```

### Step by step

| # | Step | Who | What happens in the app | Record created / updated | Status after |
|---|---|---|---|---|---|
| 1 | Enquiry arrives | Salesperson (or automatic from website form) | Lead entered with source (Instagram, WhatsApp, website, exhibition, referral), contact and showroom name | **Lead** | New |
| 2 | Site visit and 3D design | Salesperson | In the shop: walls measured with a tape and entered in mm, units named, theme and backdrops picked, props placed; the customer walks through the 3D shop. See [06-site-designer.md](06-site-designer.md) | **Shop design** (rev A) | Contacted → Requirement taken; design Draft → Shown to customer |
| 3 | Quotation | Salesperson | **Make quotation** turns the prop counts from the design into lines (or items are picked from the catalogue by hand); extra charges added; discount and GST worked out; PDF and 3D link sent on WhatsApp, often from the shop | **Quotation** (v1, v2…) | Draft → Sent |
| 4 | Design approval | Salesperson / Owner | Customer comments logged; changes made in the Site designer as a new revision (B, C…) and the quotation updated; renders made outside the app can still be uploaded | **Design** (rev A, B…) | Shown to customer → Changes asked / Approved |
| 5 | Order confirmed | Salesperson | Approved quote converted to an order with one click; advance payment recorded; delivery date promised. The lead becomes a **Customer** | **Sales order**, Receipt | Confirmed |
| 6 | Job card | Owner | Component list (part, size, qty, material, finish) generated from the order and design, then checked | **Job card** | Open |
| 7 | Production start | Owner | Starts only if the advance rule is met (Settings → Workflow; default 0% = no rule, no override); materials issued from store against the job card | Stock issue | In production |
| 8 | Stages | Owner | Each stage marked done (see section 3); delays flagged automatically | Job card stages | In production (stage name) |
| 9 | QC | Owner | Pass, or send back to a stage with a note | QC record | QC passed / Rework |
| 10 | Packing & dispatch | Owner | Packed by counter; delivery challan printed | **Delivery challan** | Ready → Dispatched |
| 11 | Installation | Owner | Visit date, photos, customer sign-off **[Confirm]** whether every order has installation | Installation record | Installed |
| 12 | Invoice | Accounts | GST invoice from the order; CGST+SGST inside Tamil Nadu, IGST outside | **Invoice** | Raised |
| 13 | Payment | Accounts | Receipts recorded against invoices; balance and ageing updated | **Receipt** | Part paid → Paid |
| 14 | After sales | Salesperson | Repeat-order reminder, referral, complaint or repair if needed | Lead / Ticket | — |

## 2. Status of each record

| Record | Statuses (in order) | Side exits |
|---|---|---|
| Lead | New → Contacted → Requirement taken → Quoted → Won | Lost (with reason), On hold |
| Quotation | Draft → Sent → Approved → Converted to order | Revised (new version), Expired, Rejected |
| Design | In design → Sent for approval → Approved | Changes asked (new revision) |
| Sales order | Confirmed → In production → Ready → Dispatched → Installed → Closed | On hold, Cancelled |
| Job card | Open → In production → QC → Packed → Done | Rework, On hold |
| Purchase order | Draft → Approved → Sent → Part received → Received → Closed | Cancelled |
| Invoice | Draft → Raised → Part paid → Paid | Cancelled (credit note) |

All status names can be renamed in **Settings → Workflow**. The order of the main steps is fixed in code.

## 3. Production stages (configurable)

The default list below can be edited in **Settings → Workflow → Production stages**: rename, reorder, set standard days, or switch a stage off for some product types.

```mermaid
flowchart LR
    S1[Material issue] --> S2[Cutting / CNC / laser]
    S2 --> S3[Assembly]
    S3 --> S4[Wrapping - velvet / suede / leatherette]
    S4 --> S5[Finishing - foil, logo, metal parts]
    S5 --> S6[QC]
    S6 --> S7[Packing]
```

| Stage | Default days (decided 19 Nov 2026, half days allowed) | Done by |
|---|---|---|
| Material issue | 0.5 | Workshop |
| Cutting / CNC / laser | 2 | Workshop |
| Assembly | 2 | Workshop |
| Wrapping | 4 | Workshop |
| Finishing | 2 | Workshop |
| QC | 0.5 | Owner |
| Packing | 1 | Workshop |

A job is flagged **late** when the days spent on a stage exceed its standard days, or when the promised delivery date is close and stages remain.

## 4. Purchase and stock flow

```mermaid
flowchart LR
    P1[Low stock alert / job needs material] --> P2[Purchase request]
    P2 --> P3[Purchase order - approved]
    P3 --> P4[Goods received - qty checked]
    P4 --> P5[Stock updated]
    P5 --> P6[Issued to job card]
    P4 --> P7[Supplier bill & payment]
```

| Step | Who | Notes |
|---|---|---|
| Low stock / material need | System | Alert when stock falls below the minimum set per item |
| Purchase request | Owner | Optional step **[Confirm]**; can go straight to PO |
| Purchase order | Owner | Accounts sees it for the supplier bill |
| Goods received | Owner | Partial receipts allowed; shortages noted |
| Issue to job card | Owner | Gives the material cost per order |
| Supplier bill & payment | Accounts | Payables and ageing |

## 5. Money flow

```mermaid
flowchart LR
    Q[Quotation total] --> O[Order]
    O --> AD[Advance receipt]
    O --> INV[GST invoice]
    INV --> BAL[Balance receipt]
    AD -.adjusted against.-> INV
    BAL --> CL[Paid / closed]
```

- The advance is recorded at order time and adjusted against the invoice.
- Outstanding is shown per customer, with ageing (0–30, 31–60, 61–90, 90+ days).
- Discount above a role's limit needs approval before the quote can be sent.

## 6. First-time setup and access (system flows)

```mermaid
flowchart TD
    A[App starts] --> B{Database configured?}
    B -- No --> C[Setup screen - needs setup key]
    C --> D[Choose SQL Server or PostgreSQL]
    D --> E[Test connection]
    E --> F[Create tables + default data]
    F --> G[Create Super Admin, Company, Company Admin]
    G --> H[Save encrypted settings, lock setup]
    B -- Yes --> I[Login screen]
    H --> I
    I --> J[User logs in]
    J --> K[Menu shows only modules the user's roles allow]
    K --> L[Every API call re-checks permission + data scope]
```

## 7. Website publishing flow

Products are entered once in the Catalogue. The Owner chooses which ones appear on mostrarpack.com.

```mermaid
flowchart LR
    W1[Product added in Catalogue] --> W2[Tick 'Show on website']
    W2 --> W3[Website text, photos, section, order]
    W3 --> W4[Preview]
    W4 --> W5[Publish]
    W5 --> W6[catalogue.json + web photos created]
    W6 --> W7[Pushed to Netlify, or served as live feed]
    W7 --> W8[Website sections show the items]
    W8 --> W9[Visitor sends enquiry]
    W9 --> W10[Lead created in CRM, source = Website]
```

| # | Step | Who | What happens |
|---|---|---|---|
| 1 | Pick items | Owner | In **Website Showcase** (or on the product form), tick "Show on website" for products, and add gallery photos |
| 2 | Website details | Owner | Website title and short text (defaults from the catalogue), which photos to use, website section (We suggest, Necklace busts, Showroom sets, Trays & stands, Packaging, Gallery), display order, "Featured" |
| 3 | Preview | Owner | See each section as it will look on the site, on desktop and phone |
| 4 | Publish | Owner | The app builds the data file and web-ready photos and sends them to the website. Changes are **not live until Publish** is clicked. |
| 5 | History | Owner | Each publish is kept (who, when, what changed). **Undo** re-publishes the previous version. |
| 6 | Enquiry back | System | The website form creates a lead (see step 1 of the main flow) |

Rules:
- An item that is switched off, made inactive or deleted in the Catalogue drops off the website at the next Publish.
- **Prices are never sent** to the website unless the "Show prices" setting is turned on **[Confirm]**.
- Cost price and any internal fields are never in the published file.

## 8. Alerts and reminders

| Alert | Goes to | When |
|---|---|---|
| Follow-up due | Assigned Salesperson | On the follow-up date, and overdue daily |
| Quote expiring | Salesperson | X days before validity ends (set in Settings) |
| Design waiting for approval | Salesperson, Owner | After X days without an answer |
| Job late | Owner | A stage passes its standard days |
| Delivery date at risk | Owner, Salesperson | Promised date is close and stages remain |
| Low stock | Owner | Stock below minimum |
| Payment overdue | Accounts, Salesperson | Invoice past its due date |

A website publish that fails (for example, Netlify unreachable) also alerts the Owner.

Alerts show in the app (bell icon and dashboard); the server checks once an hour, and an alert clears by itself when its cause is dealt with. A WhatsApp or email copy is optional per alert in **Settings → Notifications**.

## 9. Who touches which step (summary)

Mostrar uses three roles: **Owner (Admin)**, **Salesperson** and **Accounts**. The workshop team does not log in; the Owner updates production for them **[Confirm]**.

| Step | Salesperson | Accounts | Owner |
|---|:-:|:-:|:-:|
| Lead & follow-up | ● | | ○ |
| Quotation | ● | | ○ approves discount above limit |
| Site visit and 3D design | ● | | ○ |
| Design libraries (props, backdrops, themes) | | | ● |
| Order & advance | ● | ● records receipt | ○ |
| Job card, production & QC | ○ sees stage | | ● |
| Stock & purchase | | ○ supplier bills | ● |
| Dispatch & installation | ○ | | ● |
| Invoice & payment | ○ | ● | ○ |
| Website showcase & publish | | | ● |
| Settings & users | | | ● |

● does the work, ○ sees it or approves. These are the starting rights; the Owner can change any of them, or add a new role, in **Settings → Roles & permissions**.

## 10. Site design flow (in the customer's shop)

Shop design → floor plan (walls in order) → openings → units → theme and backdrops → fill with props → show and walk through → make quotation → share on WhatsApp. Each change after the customer has seen it becomes a new revision. Full detail: [06-site-designer.md](06-site-designer.md) §3.
