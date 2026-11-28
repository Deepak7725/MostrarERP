# Mostrar ERP: Developer setup (a development PC)

| | |
|---|---|
| Who this is for | Anyone who needs to run, change or test the app on a Windows PC |
| Repository | https://github.com/Deepak7725/MostrarERP (private) |
| Last updated | 19 Nov 2026 (task 1.1) |

Every command below goes in **PowerShell** or **Git Bash**. Each one is shown on its own line so you can copy it.

---

## 1. Install the tools (once per PC)

| Tool | Version | How |
|---|---|---|
| Git | any recent | git-scm.com |
| .NET SDK | **10.0.404** or later 10.0.x | `winget install Microsoft.DotNet.SDK.10` |
| Node.js | 24 (comes with npm 11) | nodejs.org, LTS installer |
| SQL Server | 2019 or later (Developer or Express) | Microsoft download; default instance |
| PostgreSQL | 14 or later (we use 18) | postgresql.org installer; remember the `postgres` password |

Check them:

```bash
dotnet --list-sdks
```

```bash
node -v
```

## 2. Get the code

```bash
git clone https://github.com/Deepak7725/MostrarERP.git E:\ClaudeWorkspace\MostrarERP
```

The large files from Mostrar (FBX models, PDFs) are **not** in git. They live only in `inputs/` on the original PC.

## 3. Restore the packages

From the `backend` folder:

```bash
dotnet tool restore
```

```bash
dotnet build
```

From the `frontend` folder:

```bash
npm install
```

## 4. Tell the tests your PostgreSQL password (once per PC)

The integration tests create throwaway databases on **both** local servers. SQL Server uses your Windows login, so it needs nothing. PostgreSQL needs the `postgres` password, stored in your Windows profile (never in the code). From the `backend` folder:

```bash
dotnet user-secrets set "TestDatabases:PostgreSqlPassword" "<your postgres password>" --project tests/Mostrar.Tests.Integration
```

## 5. Run the app

Two programs, each in its own terminal window.

**API** (from `backend`):

```bash
dotnet run --project src/Mostrar.Api --launch-profile http
```

**Front end** (from `frontend`):

```bash
npm run dev
```

Open **http://localhost:5173**. The first time, it shows the **setup wizard**. Use the setup key printed in the API window and follow the [installation guide](01-installation-guide.md). On a dev PC, SQL Server with **Windows login**, server `localhost`, is the easiest choice.

After setup, every page except `/setup` and `/login` needs a signed-in user. Sign in as the Owner (email or mobile number); the first sign-in asks for a new password. The Super Admin you created signs in on the same page.

| Address | What |
|---|---|
| http://localhost:5173 | The app (front end) |
| http://localhost:5173/ui | Component showcase (every button, field, table…; not in the menu) |
| http://localhost:5080/health | API is running ("Healthy") |
| http://localhost:5080/health/ready | API and database are ready ("Healthy"; "Degraded" = setup not done) |

## 6. Run the checks

From `backend` (all tests, on SQL Server **and** PostgreSQL):

```bash
dotnet test
```

From `frontend`:

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run build
```

A task is only done when all of these pass (CLAUDE.md "Definition of done").

## 7. Database changes (migrations)

Every change to the data model needs a migration in **both** projects, with the same name. From `backend`:

```bash
dotnet ef migrations add <Name> --project src/Mostrar.Migrations.SqlServer --startup-project src/Mostrar.Migrations.SqlServer --output-dir Migrations
```

```bash
dotnet ef migrations add <Name> --project src/Mostrar.Migrations.PostgreSql --startup-project src/Mostrar.Migrations.PostgreSql --output-dir Migrations
```

In development, the API applies new migrations when it starts.

## 8. Start again from an empty setup

1. Stop the API (Ctrl+C).
2. Delete `backend/src/Mostrar.Api/App_Data/setup.json`, and the database if you want a clean one.
3. Start the API. It prints a new setup key, and the app shows the wizard again.

## 9. Sign-in settings (task 0.5)

How it works: the API puts a 15-minute access token (JWT) and a one-time renewal key in two **HttpOnly, SameSite=Strict cookies** (`mostrar_at`, and `mostrar_rt` sent only to `/api/auth`). The front end never sees a token; on a 401 it calls `/api/auth/refresh` once and repeats the call. Every API endpoint needs a signed-in user unless it says `[AllowAnonymous]` (setup, sign-in, health).

The defaults are the decided values. Change them in the `Auth` config section only if needed (environment variables such as `Auth__KeepSignedInDays=30`):

| Setting | Default | Meaning |
|---|---|---|
| `Auth:AccessTokenMinutes` | 15 | Life of the access token (renewed quietly) |
| `Auth:KeepSignedInDays` | 30 | "Keep me signed in" ticked |
| `Auth:SessionHours` | 12 | Not ticked (the cookies also end when the browser closes) |
| `Auth:MaxFailedSignIns` / `Auth:LockoutMinutes` | 5 / 15 | The lock rule (spec §2.3) |
| `Auth:SignInPerMinute` | 10 | Sign-in and password-change calls per minute per address |
| `Auth:SigningKey` | (none) | Base64, 32+ bytes. Only for several servers sharing one key. Without it, a random key is kept in `App_Data/auth-signing-key.txt`, encrypted like the saved connection. Deleting it only signs everyone out. |

**Production must use HTTPS**: the cookies are marked `Secure` whenever the request arrives over HTTPS.

## 10. Permissions (task 0.6)

| What | How |
|---|---|
| The list | `backend/src/Mostrar.Application/Permissions.cs`: one row per screen (key such as `crm.lead`, its columns, whether it has a data scope) and the Salesperson / Accounts starting rights. The front end uses the same keys in `frontend/src/features/auth/permissions.ts` (`SCREENS`) and `app/nav.ts`. Keep them in step. |
| Protect an endpoint | `[HasPermission(Permissions.Leads, PermissionActions.Create)]`. Not signed in = 401, not allowed = 403. Our team's pages: `[Authorize(Policy = AuthPolicies.SuperAdmin)]`. |
| Data scope in a list | `query.WithinScope(await currentPermissions.GetAsync(ct), Permissions.Leads)`. Own = created by or assigned to the user (`IAssignable`), Branch = default plus allowed branches, All = no filter. |
| Cost fields | Put `[CostField]` on DTO properties such as cost price; they are left out of the JSON for roles without See cost. |
| Screens | `usePermission(SCREENS.leads, 'create')` to hide a button. Each page is wrapped in `ScreenGate`; the menu is filtered with `canOpen`. |
| Rules decided | Two roles: most generous wins. Owner role = full access, fixed. Super Admin: System pages only. A role change applies at the user's next request (permissions are read per request, not stored in the token). |

## 11. Page kit: lists, detail pages, files, search (task 1.1)

| What | How |
|---|---|
| A list page | State: `useListState('<module>.<list>', { filters, sort })` (search, filters, sort, page size and hidden columns are remembered **in the browser**, per list; no saved filters, decided 19 Nov 2026). Table: `DataTable` with `sort` + `onSortChange` (server sorting; give each sortable column a `sortKey`) and `hiddenColumns`. Toolbar actions: `ColumnChooser` and `ExportButton`. Mark the name and actions columns `hideable: false`. Examples: `features/settings/UsersSection.tsx`, `features/system/AuditSection.tsx`. |
| Excel export | Server: build the list query once (shared by list and export), then `ExportRules.Pick(columns, keys)`, `query.ToExportRowsAsync()` (refuses more than 10,000 rows) and `IExcelExporter.Build(title, columns, rows)` (ClosedXML). Columns are `ExportColumn<T>` with a key matching the screen. Endpoint `GET …/export` with `[HasPermission(screen, PermissionActions.Export)]`. Front end: `downloadFile(url)` from `shared/api/http`. |
| Attachments and Activity | Register an `IRecordType` (key such as `lead`, the permission screen, `IsVisibleAsync` that applies company and data scope). Then put `<RecordActivity type="lead" id={…} />` and `<RecordAttachments …/>` (`shared/records`) in the detail page's tabs. View on the screen = see and download; Edit = add files and notes; the uploader or anyone with Edit removes a file. Status changes: `IActivityRecorder.Add(type, id, ActivityKind.StatusChange, "Draft → Sent")` before the same `SaveChangesAsync`. |
| Files on disk | `IFileStore` (`DiskFileStore`): `App_Data/files/<yyyy>/<MM>/<random>.<ext>`, or the folder in `Files:Path`. Only photos (JPG, PNG, WebP) and PDF, checked from the first bytes; largest size in Settings → Workflow (default 10 MB, at most 50). Files are never served directly; `GET /api/attachments/{id}/content` checks rights first. |
| Top-bar search | Register an `IGlobalSearchProvider` per module (group name, order, `SearchAsync(term, take)`; check the user's View right and data scope inside it). `GET /api/search?q=` asks every provider; groups with no hits are left out. Front end: `app/shell/GlobalSearch.tsx` (Ctrl+K or /). |
| Detail page and long form | `Breadcrumbs`, `PageHeader`, `StatusSteps`, `DetailLayout` (main + summary; summary first on phones), `KeyValueList`; long forms end with `SaveBar` and include `LeaveGuard when={isDirty}`. Sample: the UI kit page (`/ui`, sections "Detail page" and "Long form"). |
| **First full module: Leads (task 1.2)** | Copy this pattern for the next modules. Back end: `Domain/Crm/Lead.cs` (one `ChangeStatus` method for every status move), `Application/Crm/LeadContracts.cs` (DTOs, validators, export columns), `Infrastructure/Crm/LeadService.cs` (list + export share one query; number taken inside the save transaction; also the `IRecordType`, the search provider and the `IUsageCheck<MasterItem>`), `Api/Controllers/LeadsController.cs`, tests in `tests/Mostrar.Tests.Integration/Crm/LeadsTests.cs`. Front end: `features/crm` (`LeadsPage` list, `LeadPage` detail, `LeadFormPage` add/edit, `leadsApi.ts`), routes in `app/router.tsx` (nested `leads`, `leads/new`, `leads/:id`, `leads/:id/edit`, each in `ScreenGate`). Status names come from Settings → Workflow through the module's `options` endpoint. **Follow-ups (task 1.3)** sit on the lead: `FollowUpsController` (`api/follow-ups`, `/options`, `/{id}/done`) calls `ILeadService`, scope from the `crm.followup` row; front end `FollowUpsPage`, `FollowUpDoneDialog` (also on the lead page), `followUpsApi.ts`; tests `Crm/FollowUpsTests.cs`. New shared parts: `ChoiceChips` (one-tap radio chips, on `/ui`) and `activityKinds` (Call, Visit, WhatsApp, Note). **Customers (task 1.4)**: `Domain/Crm/Customer.cs` (Customer, CustomerContact, CustomerShowroom; the state is read from the GSTIN in `Customer.Update`), `Application/Crm/CustomerContracts.cs`, `Infrastructure/Crm/CustomerService.cs` (also `CrmDefaults`, record type and search provider), `CustomersController` (`api/customers`, `/matches`, `/{id}/contacts|showrooms`) and `POST api/leads/{id}/convert` in `LeadsController` (customer, contact, showroom and the lead's Won status are saved in one transaction through `Lead.ConvertTo`); document type `Customer` (CU/0001) in `Numbering`; tests `Crm/CustomersTests.cs`. Front end: `CustomersPage`, `CustomerPage` (Customer 360: tabs, add the next ones as modules arrive), `CustomerFormPage` (add, edit and the convert form `/leads/:id/convert`), `CustomerPanels` (contacts and showrooms dialogs), `customersApi.ts`, `customerSchema.ts`. |
| **Public endpoint: website enquiries (task 1.5)** | The only endpoint open to other sites. `POST api/public/enquiries` (`PublicEnquiriesController`) uses policy `AuthPolicies.WebsiteKey`: the `WebsiteKeyHandler` scheme (`Api/Auth/WebsiteKeyAuthentication.cs`) reads `X-Api-Key`, finds the company through `IWebsiteEnquiryService.FindCompanyAsync` (exact match, `IgnoreQueryFilters([CompanyFilter])`) and signs in a **company-only** identity (claim `cid`, no user), so the company filter, numbering and audit work as usual with "created by" empty. Only endpoints that name this policy accept it; everything else stays on the JWT cookie. Rate limit `RateLimits.WebsiteEnquiry` (`Website:EnquiriesPerHour`, default 10 per address per hour), CORS policy `website-enquiry` (any origin, POST, `Content-Type` + `X-Api-Key`, no credentials; `UseCors` runs before `UseRateLimiter` so pre-checks are free). Hidden `website` field = spam trap (204, nothing saved). Logic in `Infrastructure/Website/WebsiteServices.cs` (also Settings → Website: `WebsiteSettings` table, one row per company, `EnquiryKey` `[NotAudited]`); tests `Crm/WebsiteEnquiryTests.cs`. Front end `features/settings/WebsiteSection.tsx`, `websiteApi.ts`. How the website posts: installation guide, *Connecting the website's Enquiry form*. |
| **Catalogue (task 1.6)** | Back end: `Domain/Catalogue/Product.cs` (Product, ProductVariant, ProductOption = finish or colour as a `MasterItem` id), `Application/Catalogue/ProductContracts.cs` (DTOs, validators, export columns, `[CostField]` on `VariantDto.CostPrice`), `Infrastructure/Catalogue/ProductService.cs` (list + export share one query; product and variants saved together with a diff; cost kept for people without See cost; bulk price update = `ChangesAsync` for preview and apply, tracked only when applying; also record type `product`, search provider and the `IUsageCheck`s for list items, GST rates and HSN codes), `ProductsController` (`api/products`, `/options`, `/export`, `/{id}/main-photo`, `/price-update/preview`, `/price-update`), new list `MasterList.ProductModel`; tests `Catalogue/ProductsTests.cs`. **Careful:** `AsNoTracking()` anywhere in a query makes the whole query untracked. Front end: `features/catalogue` (`ProductsPage` photo grid, `ProductPage`, `ProductFormPage` with a `useFieldArray` of sizes, `ProductPhotos`, `PriceUpdatePage`, `productsApi.ts`, `productSchema.ts`), routes `products`, `products/new`, `products/price-update`, `products/:id`, `products/:id/edit`. Photos are ordinary attachments of record type `product`. |
| **GST calculator (task 1.7)** | `Domain/Tax/GstCalculator.cs`: `GstCalculator.Calculate(sellerState, placeOfSupply, lines, charges, Company.RoundOff)` gives each line (gross, discount, taxable, CGST/SGST or IGST, amount) and the totals (discount, taxable, taxes, round off, grand total). Same state = CGST + SGST at half the rate each, rounded separately so they are equal; otherwise IGST. GST per line, rounded to paise (half away from zero). Other charges: `GstLineInput.Charge(amount, gst%)`, never discounted. `Domain/Tax/AmountInWords.Rupees(total)` gives "Rupees One Lakh Twenty-Five Thousand Only" (paise: "… and Fifty Paise Only"). Quotations, orders and invoices must use these two, never their own maths. Tests: `tests/Mostrar.Tests.Unit/GstCalculatorTests.cs` (the sample quotation's figures). |
| **Quotations (task 1.8)** | `Domain/Sales/Quotation.cs` (`Quotation` + `QuotationLine`; charges are lines with `IsCharge`; every status change is one method), `Application/Sales/QuotationContracts.cs`, `Infrastructure/Sales/QuotationService.cs`, `QuotationsController` (`api/quotations`, `/options`, `/preview`, `/export`, `/{id}/send|approve-discount|turn-down|customer-approved|customer-rejected|revise`). Lines are saved **by position** (row *i* updates stored line *i*); the header's version is bumped on every save so a lines-only change is still checked. Totals come from `GstCalculator` and are stored on the quotation and its lines. **Background jobs:** `Infrastructure/Jobs/BackgroundJobs.cs` runs hourly per company: a job scope sets `JobCompany.CompanyId`, and `ICurrentUser` then becomes a user-less identity of that company (company filter, audit "by System"). `Jobs:Enabled=false` turns it off (the integration tests do, and call `IQuotationService.ExpireDueAsync` themselves). Tests: `tests/Mostrar.Tests.Integration/Sales/QuotationsTests.cs`, `features/quotations/quotations.test.ts`. Front end: `features/quotations` (list, page, editor with debounced `/preview` for live totals, product picker). |
| **PDFs and public links (task 1.9)** | **PDF:** QuestPDF 2026.9.2, Community licence. `Infrastructure/Documents/Pdf.cs` sets the licence, registers the embedded fonts (`Documents/Fonts/*.ttf`, embedded as `Mostrar.Fonts.*`; no system fonts, missing glyphs print as boxes instead of throwing), colours of `docs/samples/doc.css` and Indian number formats; `QuotationPdf.cs` draws a `QuotationPrint` record (everything already formatted). Later documents (order, invoice, job card, design sheets) add their own `XxxPdf.cs` the same way. `Sales/QuotationDocuments.cs` loads the data (`IQuotationDocuments`: `PdfAsync`, `ShareAsync`, `PublicPdfAsync`). **Public link:** `Quotation.ShareToken` (43-char random key, new per version, unique index, `[NotAudited]`), `Quotation.LinkState(today)` decides Open / Expired / Replaced / NotSent. `PublicQuotationsController` (`GET api/public/quotations/{token}`, `[AllowAnonymous]`, rate limit `public-quotation` 60/hour/address, `no-store`, `noindex`, `no-referrer`) finds the key across companies, then works **as that company in its own scope** (`JobCompany`, like the background jobs) to draw the PDF; expired/replaced → small HTML page with 410, unknown or unsent → 404. The link's host comes from the request (`/share` endpoint), so production behind a proxy needs forwarded headers; in development it points at the API port 5080. **Send box:** `features/quotations/SendDialog.tsx` (`GET /api/quotations/{id}/share` texts, `whatsAppLink`/`emailLink` in `quotationsApi.ts`); a Draft is sent first (`/send`), WhatsApp opens in a tab opened during the click (pop-up blockers), else in the same tab. Migration `AddQuotationLinks` (fills keys for older rows with provider SQL). Tests: `Sales/QuotationsTests.Pdf_share_texts_and_the_customer_link`, `Tests.Unit/QuotationLinkTests.cs`, `quotations.test.ts`. |
| **Receipts (task 2.1)** | `Domain/Sales/Receipt.cs` (`Receipt`, `ReceiptStatus`, `ReceiptOutcome`; a company/branch document with `IAssignable` = the order's salesperson), `Application/Sales/ReceiptContracts.cs`, `Infrastructure/Sales/ReceiptService.cs` (list/export/create/cancel/PDF + `ReceiptSearchProvider`), `ReceiptsController` (`api/receipts`, `/options`, `/export`, `/{id}/pdf` with the Print right, `/{id}/cancel` with the **Delete** right). Rules: only an order that is not Cancelled/Closed takes receipts; total of valid receipts ≤ order total (400 on `amount`); date not in the future; a bank account is required unless the payment mode is named **Cash** (`IsCash`, a `shortcut:` until the lists get a flag); numbers through `INumberingService` in the same transaction; a receipt is never edited, only cancelled with a reason. `SalesOrderService`: `AdvanceReceived` = sum of valid receipts; `CancelAsync` needs `ReceiptsOutcome` ("Refund" or "Credit") when valid receipts exist and stamps `Receipt.OrderCancelOutcome` (a note until Billing has customer credit). PDF: `Documents/ReceiptPdf.cs`, A5 landscape, reuses `Pdf.cs`. Accounts' default on the Receipts row is Create, View, Export, Print (no Delete). Migration `AddReceipts` in both projects (`SystemScreensTests` expects it). Front end: `features/receipts` (`ReceiptsPage`, `ReceiptsPanel` for the order and customer tabs, `receiptColumns.tsx`, `ReceiptDialogs.tsx`, `receiptsApi.ts`); `OrderPage` has Receive payment, the Receipts tab and the refund-or-credit question. Test: `Sales/ReceiptsTests` (both DBs). |
| **Job cards (task 2.3)** | `Domain/Production/JobCard.cs` (`JobCard` company/branch document with `IAssignable` = the order's salesperson, `JobCardComponent`, `JobCardStage`, `JobCardStatus` with all seven statuses though only Open is used until 2.4; a card changes or is deleted only while Open), `Application/Production/JobCardContracts.cs`, `Infrastructure/Production/JobCardService.cs` (+ `JobCardRecordType` `job-card` for Activity/Attachments, `JobCardSearchProvider`), `JobCardsController` (`api/job-cards`, `/export`, `/options`, `/defaults?orderId=`, `/{id}`, `/{id}/pdf`; Create/Edit/Delete rights on the Job cards row, **Export added to that row**). A card is made on a Confirmed or In production order in one transaction (number from `INumberingService`, components, stages copied from active `ProductionStage` rows with their standard days); components are saved by position like quotation lines; the default target date is the promised date minus the last stage's days rounded up, never before today. `Visible()` adds an explicit `!IsDeleted` test: the list ignores the soft-delete filter on orders and customers, and EF then drops it for the whole query. PDF: `Documents/JobCardPdf.cs` (A4 portrait, no prices; newest `Snapshot N.png` attachment of the quotation's `ShopDesignId` in the design box; fixed six-line QC checklist; footer from the Job card print layout). Migration `AddJobCards` in both projects (`SystemScreensTests` expects it). Front end: `features/job-cards` (`JobCardsPage`, `JobCardPage`, `JobCardFormPage` new/edit with React Hook Form + Zod, `JobCardsPanel` on the order, `jobCardColumns`, `jobCardsApi`, `jobCardSchema`), routes `job-cards`, `/new?orderId=`, `/:id`, `/:id/edit`, **Make job card** and a **Job cards** tab on `OrderPage`. Tests: `Production/JobCardsTests` (both DBs), `job-cards/jobCards.test.ts`. |
| **Production board (task 2.4)** | Moves live on the domain: `JobCard.Start / FinishStage / PassQc / SendToRework / MoveBack` take the card's ordered `JobCardStage` list (stage `Status` Waiting/InProgress/Done, `StartedAtUtc`, `DoneAtUtc`, `Note`, `IsQc` copied from `ProductionStage.IsQc`); entering a QC stage sets status QC, the last stage done sets Packed, Rework stays until QC is reached again. `JobCard.IsLate` (static, calendar time, IST end of the target day) is worked out on every read, never stored. `SalesOrder.FollowJobs(anyStarted, allPacked)` moves Confirmed → In production → Ready (and Ready → In production on a move back); `Hold` now works from Confirmed / In production / Ready and stores `HeldFrom`, which `Resume` returns to; `IsOpen` (edit/cancel) = Confirmed or held from Confirmed. `JobCardService.MoveAsync` is the one place a job moves: Production board scope, version check, order not on hold, advance received ≥ required on Start (no override), Activity line on the card, the order follows its jobs (Activity line on the order). Move back needs `IsFullAccess` (the Owner role). Endpoints: `GET api/production/board` (View on `production.board`; columns from Settings plus any stage name only old cards still have; max 500 cards, Done and cancelled/closed orders left out), `POST api/job-cards/{id}/start|finish-stage|qc-pass|rework|move-back` (Edit on `production.board`, body `JobCardMoveRequest {version, note, toStage}`). Migration `AddProductionBoard` in both projects (stage `Status` default 1 = Waiting; the stages named QC are ticked by SQL). Front end: `job-cards/BoardPage` (`/production`, chips below 1024 px, columns above), `JobMoves` (buttons + one dialog for every move; rework photos upload to the card's attachments after the move), Stages timeline on `JobCardPage`, **QC check** tick in Settings → Workflow. Tests: `JobCardsTests.A_job_moves_through_the_board_and_the_order_follows` (both DBs), `Tests.Unit/JobCardMoveTests`, `job-cards/jobMoves.test.tsx`. |
| **Materials & stock ledger (task 3.1)** | `Domain/Inventory/Material.cs`: `Material` (typed code in capitals, one unit, `StockOnHand` and `AverageCost` kept on the row, `IsLow` = on hand ≤ minimum, computed) and `StockMovement` (one ledger line: `Type` Opening/GoodsReceipt/IssueToJob/ReturnFromJob/Adjustment stored as numbers, `QuantityIn` or `QuantityOut`, `Rate`, `Reference`, `Note`). **Stock and cost change only through the material:** `Material.StockIn(type, date, qty, rate, …)` returns the new line and updates the weighted average (4 decimals; when stock was 0 or less the rate becomes the cost); 3.3 (GRN) reuses it, 3.4 adds the stock-out method. `Application/Inventory/MaterialContracts.cs`, `Infrastructure/Inventory/MaterialService.cs` (+ `MaterialRecordType` `material`, `MaterialSearchProvider`, `MaterialsUseListItems` for categories, units, HSN codes and GST rates), `MaterialsController` (`api/materials`, `/export`, `/options`, `/{id}`, `/{id}/ledger`). Opening stock comes in on the material request: it follows the form only while it is the whole ledger and only for people with See cost; the unit is fixed once any line exists. Average cost, stock value, last purchase rate and ledger rate are `[CostField]`s (cost export columns only with See cost). The ledger reads all lines of the material to work out the running balance (`shortcut:` comment). Material categories are seeded for new installs. Migration `AddMaterials` in both projects (`SystemScreensTests` expects it). Front end: `features/materials` (`MaterialsPage`, `MaterialPage` with the Stock ledger tab, `MaterialFormPage`, `materialSchema`, `materialsApi`; the API sends the movement type as a number, mapped by `MOVEMENT_TEXT`). Tests: `Inventory/MaterialsTests` (both DBs), `Tests.Unit/MaterialStockTests`, `materials/materials.test.ts`. |
| **Suppliers & purchase orders (task 3.2)** | `Domain/Purchase/Supplier.cs` (typed fields, state code required, GSTIN checked against it, switched off never deleted) and `PurchaseOrder.cs` (`PurchaseOrder` + `PurchaseOrderLine`; the status changes only through `Submit / Approve / Return / MarkSent / Cancel`, `PurchaseOrderStatus` stored as numbers; `PendingApproval = 8` was added last, so the numbers are not in flow order). **Approval:** `Submit` goes to Approved when `GrandTotal <= limit` (limit = `ICurrentPermissions.PoApprovalLimit`, null for the Owner/full access or a blank limit), else Pending approval; `ApproveAsync` refuses a person whose limit does not cover the total; Return needs a reason. **GST:** `GstCalculator.Calculate(supplierState, ourState, …)` (supplier is the seller, our branch/company state the place of supply), totals stored on the order, lines saved by position like quotation lines. Rates, amounts and totals are `[CostField]`s and **saving, preview, PDF and the Send texts need See cost** (`RequireCost`). `Application/Purchase/*Contracts.cs`, `Infrastructure/Purchase/SupplierService.cs`, `PurchaseOrderService.cs` (+ `PurchaseOrderRecordType` `purchase-order`, search providers, `PurchaseOrdersUseListItems` for GST rates and units), `PurchaseOrderDocuments.cs` (PDF through `QuotationPdf` with `PrintWords` for the other title, labels and badge; Send texts built in code, no public link), `SuppliersController` (`api/suppliers`), `PurchaseOrdersController` (`api/purchase-orders`, `/options`, `/preview`, `/{id}/submit|approve|return|sent|cancel|pdf|share`). New permission row **`purchase.supplier`** (Suppliers, in the Inventory module). Migration `AddPurchaseOrders` in both projects (`SystemScreensTests` expects it). Front end: `features/purchase` (`SuppliersPage`, `SupplierPage`, `SupplierFormPage`, `PurchaseOrdersPage` + `PurchaseOrdersPanel`, `PurchaseOrderPage`, `PurchaseOrderFormPage` with live totals, `SendPoDialog`, `purchaseApi`, two schemas), routes `/suppliers` and `/purchase-orders`. Tests: `Purchase/PurchaseOrdersTests` (both DBs), `purchase/purchase.test.ts`. |
| **Customer's design links (task D.9)** | Same key as the quotation link (`Quotation.ShareToken` + `LinkState`), only for a quotation with `ShopDesignId`. `ISharedDesigns` (`Application/Design/SharedDesignContracts.cs`) → `Infrastructure/Design/SharedDesigns.cs`: finds the key across companies, then works as that company in its own `JobCompany` scope. `PublicDesignsController` (`api/public/designs/{token}`, `[AllowAnonymous]`, rate limit `public-design` 600/hour/address because one 3D page loads every model and backdrop): `GET` = `SharedDesignDto` (design via `IShopDesignService.GetForLinkAsync`, no rights check and `EffectivePermissions.None`; only the design's theme, backdrops and props; backdrops as `SharedBackdropDto` without rate or source link; logo as a data address), 404/410 ProblemDetails with the message to show; `GET sheet` = design sheet PDF (`IShopDesignSheets.CustomerSheetAsync`) or the small HTML notice; `GET backdrops/{id}/image` and `props/{id}/model` only while open and only when the design uses them. Send box lines added in `QuotationDocuments.ShareAsync` (`DesignLinks.Sheet` / `DesignLinks.View`). Front end: route `/view/:token` **outside** `SetupGate`/`AuthGate` (`features/site-designer/share/SharedDesignPage.tsx`, `sharedDesignApi.ts`); `DesignViews views={['3d','walk']}`; the scene takes file addresses from `Library.files` (`SceneFiles`, default the library's own) and `markReferences` draws "Design reference" on Reference backdrops (`scene/watermark.ts`, canvas). In development the link host is the API (5080), which does not serve the React app: open `/view/<key>` on 5173. Test: `Design/ShopDesignsTests.Share_from_the_shop`. |
| **Alerts and the bell (task 1.11)** | `Domain/Workflow/Alert.cs`: a plain company row (`ICompanyOwned` only: **not audited, not soft-deleted**), one per person + kind + record (unique index on UserId, Kind, RecordType, RecordId), with `Text`, `Path` (front-end address), `ReadAtUtc`, `ClearedAtUtc`. `Infrastructure/Notifications/AlertService.cs` (`IAlertService` in `Application/Notifications`; the namespace is not `Alerts` because the static class `Domain.Workflow.Alerts` clashes). `RefreshAsync` runs **inside the hourly job after the quotation expiry** (and once at API start): it calls `WorkflowDefaults.EnsureAsync`, builds the wanted set from the rules in Settings → Notifications (`WantedAsync`: follow-up due, quote expiring, design waiting; **add each later alert as one more query there**), then updates existing rows (new wording = unread again), clears rows no longer wanted, adds new ones and deletes rows cleared over 30 days ago. Recipients = rule roles + named users + the record's responsible person (when the rule says so), active users only. The design alert's person and page come from the newest version of the quotation number. `AlertsController`: `GET api/alerts` (own, newest first, max 50, unread count), `POST api/alerts/{id}/read`, `POST api/alerts/read-all`; no permission row (a person only ever reads their own). Migration `AddAlerts` in both projects. Not done on purpose: email/WhatsApp copies (no mail server), per-person data-scope check on role recipients. Front end: `app/shell/Bell.tsx` (Radix popover, polls every 60 s) + `alertsApi.ts`. Tests: `QuotationsTests.The_bell_shows_follow_up_quote_and_design_alerts_for_the_right_people` (both DBs), `app/shell/bell.test.tsx`. |
| **Design library (task D.1)** | `Domain/Design/DesignLibrary.cs`: `PaletteColour` (material, `#RRGGBB`, `UsedFor` flags, optional link to a Finish/Colour list item), `DesignTheme` (one nullable colour column per `ThemeSlot` + `BackdropId`; `SurfaceOf(slot)` says which colours a part takes), `UnitType` (mm sizes, shelves stored as "400,800"), `Backdrop` (picture in the file store via `ImageKey`, not an attachment, so salespeople can add one with only "add backdrops"), `DesignProp` (one per catalogue size; real size = the size's L × W × H; `PhotoCard` / `Uploaded` / `Builder`), `ExtraCharge` (amount **or** %). `Domain/Design/GlbFile.cs` checks uploads: glTF 2 binary, ≤ 1.5 MB, ≤ 20,000 triangles counted from the JSON chunk (works for Draco/meshopt files). `Infrastructure/Design/DesignLibraryService.cs` + `DesignLibraryDefaults.EnsureAsync` (starting palette, 6 unit types, 5 charges at ₹0/GST 18%, 9 prop types in the new `MasterList.PropType = 12`; each part only while the company never had any; called at setup, on library load and on quotation options). Usage checks: a size that is a prop, prop types / linked finishes, GST rates / HSN codes of charges. `DesignLibraryController`: `api/design/library` (whole library in one call), `colours`, `themes`, `unit-types`, `backdrops` (POST multipart needs Site designs: add backdrops; edit/delete the libraries row), `backdrops/{id}/image`, `props`, `props/{id}/model` (PUT multipart / DELETE / GET), `charges`. `QuotationOptionsDto.ExtraCharges` feeds "Add from list…" in the editor (a % is of the items' taxable value: `chargeAmount` in `designSchema.ts`). Migration `AddDesignLibrary` in both projects. Front end: `features/design-library` (URL tabs `/design-library/:tab`, `LibraryTabs`, `BackdropsTab`, `PropsTab`, `LibraryParts`, `libraryRights`); `features/catalogue/shrinkPhoto.ts` (shared photo shrink; 2048 px for backdrops). Tests: `Design/DesignLibraryTests.cs` (both DBs), `Tests.Unit/GlbFileTests.cs`, `design-library/designLibrary.test.ts`. Not done on purpose: textures, backdrop tinting, 3D preview of a model (D.1b), walk height and link validity (D.6/D.9). |
| **3D models for props (task D.1b)** | The prop builder was dropped (Mostrar has Blender models). `GlbFile.Inspect` now also returns `GlbSize` (the box of the default scene's meshes through node scale/rotation/matrix, from the POSITION min/max, in whole mm: X = length, Z = depth, Y = height); a file without bounds is refused. `DesignProp.ModelLengthMm/WidthMm/HeightMm` + static `SizeWarning` (model scaled evenly to the catalogue height, warns when length or depth is more than 10% off), sent as `DesignPropDto.SizeWarning`; `PropSource.Builder` (3) removed, never reuse. Migration `AddPropModelSize` in both projects. Front end: `three` 0.187.0, `@react-three/fiber` 9.8.2, `@react-three/drei` 10.7.9 (+ `@types/three`); `design-library/ModelView.tsx` (lazy chunk, ~1 MB: Vite's `chunkSizeWarningLimit` is 1100), `PropViewDialog.tsx` (View 3D, local error boundary), `propLook.ts` (`partOf`, `lookOf`, `fitScale`, for D.4/D.5 too). Draco decoder copied to `public/draco` (no outside CDN; ignored by oxlint). FBX conversion: `tools/props/convert_fbx.py` (section 13). Tests: `GlbFileTests` (4), `DesignLibraryTests` (size + warning, both DBs), `designLibrary.test.ts` (+3). |
| **Shop designs and floor plan (task D.2)** | `Domain/Design/ShopDesign.cs`: `ShopDesign` (`BranchEntity`, `IAssignable`; number `SD/…` + revision letter from `QuotationDesign.LetterFor`, never reused; Draft / Superseded; `NewRevision` copies the header and supersedes this one, `Reopen` when the newest is deleted), `ShopWall` (order, name, length, height, `CornerDegrees` inside the room, default 90), `ShopOpening` (type, from-left, width, from-floor, height or null = full; static `Overlap`). `StatusRecord.ShopDesign = 8` (Draft, Superseded) in Settings → Workflow. `Application/Design/ShopDesignContracts.cs` (validator checks openings fit their wall and do not overlap: field key `walls[i].openings[j]`), `Infrastructure/Design/ShopDesignService.cs` (walls and openings keep their ids on save: D.3 units point at walls; a New or Contacted lead → Requirement taken on the first design, with an Activity line; record type `shop-design` for site photos; search group "Site designs"), `Infrastructure/Sales/PartyChecks.cs` (customer-or-open-lead, showroom and salesperson checks, shared with quotations). `ShopDesignsController` (`api/site-designs`, `/export`, `/options`, `/{id}`, `/{id}/new-revision`, `DELETE` newest Draft only). The Site designs permission row gained **Export**. Migration `AddShopDesigns` in both projects. Front end: `features/site-designer` (`SiteDesignsPage` + `PartySiteDesigns` tab on lead and Customer 360, `SiteDesignPage`, `SiteDesignFormPage` reusing the quotation `PartyPicker`, `siteDesignSchema.ts`, `plan/plan.ts` (`tracePlan`: clockwise from the first corner, screen axes, gap ≤ 50 mm = closes) and `plan/FloorPlan.tsx` (SVG to scale)). Tests: `Design/ShopDesignsTests.cs` (both DBs), `plan/plan.test.ts`, `siteDesigns.test.ts`. |
| **Units (task D.3)** | `Domain/Design/ShopDesign.cs`: `ShopUnit` (`CompanyEntity`; design, wall or null = free-standing, unit type, name, optional code, width/height/depth/base/glass, shelf heights as "400,800", pillar after, `PlaceOnWall(wall, fromLeft)` or `PlaceFree(x, y, rotation 0–359)`, boards: count + length × width; `CopyTo` for revisions). Size rules shared with unit types in `DesignRules.UnitSizes`. Saved with the design: `SaveShopWallRequest.Units` and `SaveShopDesignRequest.FreeUnits` (`SaveShopUnitRequestValidator`, field keys `walls[i].units[j].*` / `freeUnits[j].*`); `ShopDesignService.SyncUnitsAsync` keeps ids, a removed wall takes its units, a new unit (or a type change) needs an active unit type. `/options` now sends `UnitTypes` (and makes sure the starting library exists). A unit type in use can only be switched off. Audit record type "Shop unit". Migration `AddShopUnits` in both projects. Overlaps, units past the wall end and units over openings are **warnings in the browser only**. Front end: `plan/units.ts` (`fillWall`, `freeStretches`, `leftovers`, `shiftAfter`, `nextCode`/`codeLetter`, `unitLayout` with plan corners and warnings, `planUnits` shapes for `FloorPlan`), `UnitsPanel.tsx` (Units tab, Fill wall dialog, unit dialog), `FloorPlan` draws units and drags free-standing ones (pointer events, 10 mm steps). Tests: `ShopDesignsTests.Units_on_walls_and_free_standing` (both DBs), `plan/units.test.ts`. |
| **Props on units (task D.5)** | `Domain/Design/ShopDesign.cs`: `ShopPlacement` (`CompanyEntity`; unit, prop, `Shelf` 0 = deck / 1… shelf, `Board` 0 / 1…, quantity 1–500, `Positions` "x,z;x,z" in mm in the unit's frame or null = Auto, body / metal colour; `CopyTo`). Saved nested in the unit: `SaveShopUnitRequest.Placements` (validator: one position per piece, shelf or board not both, at most 40 per unit), `ShopUnitDto.Placements`; `ShopDesignService.SyncUnitsAsync` keeps ids, a new placement (or a prop change) needs an active prop, colours checked as Prop surface; revisions copy them; `/options` sends `Props` and `PropTypes`. A prop in use can only be switched off; prop colours count as used palette colours. Audit record type "Prop placement". Migration `AddPropPlacements` in both projects. Front end: `props/props.ts` (pure: `levelsOf`, `arrange`, `maxFit`, `suggestedCount`, `fitWarnings`, `countProps`, `scenePieces`, `movePiece` / `swapPiece` / `removePiece` / `levelAt`), `props/PropsPanel.tsx` (Props tab), `props/PropCount.tsx`, `scene/PropInstances.tsx` (one `InstancedMesh` per prop × colours × model part; grey block without a model or when it fails to load), `ElevationView` draws pieces and lets the editor drag / swap / remove them (`onPlacements`). Fit warnings are browser-only. Tests: `ShopDesignsTests.Props_on_unit_levels` (both DBs), `props/props.test.ts` (10). |
| **Printed sheets (task D.8)** | `GET api/site-designs/{id}/sheets/{WallElevation\|PropLayout\|DesignSheet}` (View right; scope through `IShopDesignService.GetAsync`). `Infrastructure/Design/ShopDesignSheets.cs` loads the design, the library options, company name and logo and the revision's `Snapshot N.png` files (damaged pictures left out); `Infrastructure/Documents/ShopDesignPdf.cs` draws them with QuestPDF, the drawings as **SVG strings in mm** (`SvgWriter`; text in the embedded Plex fonts). The layout maths is a server copy of the screen's in `Domain/Design/DesignLayout.cs` (plan trace, unit corners, dimension chain, unit levels, even prop arrangement): **change both sides together**; `DesignLayoutTests` repeat the screen's test cases. Integration test `Printed_sheets` keeps the PDFs in a folder when `MOSTRAR_SHEETS_DIR` is set. |
| **Make quotation (task D.7)** | `Infrastructure/Sales/DesignQuoteLines.cs` counts a shop design into lines (`DesignLine`: prop size + colours named in the text, or a backdrop line with unit and rate) and a **fingerprint** (SHA-256 of ids and counts only, so renames and price changes are not "changes"). `Quotation.ShopDesignId` + `DesignFingerprint` (`LinkDesign`, copied by Revise) and `QuotationLine.FromDesign` (round-trips through the editor's `SaveQuotationLineRequest.FromDesign`). `QuotationService.MakeFromDesignAsync` (`POST api/quotations/from-design/{shopDesignId}`, Quotations Create; one quotation per design **number**, a second call returns it) and `UpdateFromDesignAsync` (`POST api/quotations/{id}/update-from-design`, Edit; Draft in place, else `ReviseCoreAsync` first, same transaction); line-check errors are turned into one 422 message (`DesignStepAsync`). `ShopDesignStatus.Quoted = 4` (`MarkQuoted`, locks, `CanRevise`), Workflow status "Quoted". DTOs: `QuotationDto.ShopDesign` (`QuotationDesignLinkDto`: newest revision, `Changed`, `CanUpdate`), `ShopDesignDto.Quotation` + `CanMakeQuotation`. Migration `AddDesignQuotations` in both projects (`SystemScreensTests` expects it). Front end: Make / Open quotation on `SiteDesignPage`, banner + Shop design row on `QuotationPage`, `fromDesign` kept in `quotationSchema.ts`. Tests: `ShopDesignsTests.Make_quotation_and_update_it_when_the_design_changes` (both DBs), `quotations.test.ts`. |
| **Design revisions (task 1.10)** | `Domain/Sales/QuotationDesign.cs` (`DesignStatus` InDesign → SentForApproval → ChangesAsked / Approved; every change is one method; `LetterFor(n)` gives A…Z, AA…). A revision belongs to the quotation **number** (`QuotationNumber`, no foreign key, so every version shares it); unique index (CompanyId, QuotationNumber, Revision), and the next letter counts deleted rows so a letter is never reused. `Application/Sales/QuotationDesignContracts.cs`, `Infrastructure/Sales/QuotationDesignService.cs` (`IQuotationDesignService`; the one place statuses change is `ChangeAsync`, which writes an Activity line **on the quotation**), `QuotationDesignsController` (`api/quotations/{id}/designs`, `/{designId}`, `/send|ask-changes|approve|unapprove`, `DELETE`). Rights are the Quotations row (View to read, Edit to change; data scope through the quotation). Renders and PDFs are ordinary attachments of record type `quotation-design` (`QuotationDesignRecordType`, same screen). Approving unapproves any other approved revision of the number; the PDF reads the approved one (`QuotationDocuments`). A quotation with revisions cannot be deleted. Migration `AddQuotationDesigns` in both projects. The Site designer (D.6/D.7) should add its snapshots as attachments of the same record type and link its revision to this row. Front end: `features/quotations/DesignPanel.tsx` + `designsApi.ts`. Tests: `QuotationsTests.Design_revisions_go_from_Rev_A_to_an_approved_Rev_B` (both DBs), `designs.test.ts`. |

## 12. Good to know

| Topic | Note |
|---|---|
| "File is locked" when building | The API is running and locks its files. Stop it, build, start it again. |
| A page shows "X is not defined" right after an edit | Vite's file watcher sometimes misses a quick second save. Save the file again (or restart `npm run dev`) and reload. |
| Where things are | `backend/` (.NET 10 Web API), `frontend/` (React + Vite), `docs/` (brief, process map, spec, build plan, design system, site designer, guides) |
| Rules for code | `CLAUDE.md` in the repo root |
| Logs | `backend/src/Mostrar.Api/logs/`, one file per day, kept 30 days |
| Secrets | Never in git. `App_Data/` and `logs/` are ignored. Passwords go in user secrets. |
| Uploaded files | `App_Data/files` (or `Files:Path`). Not in git. Delete the folder together with the database when starting again. |
| Commits | The project owner commits and pushes; Claude does not |

## 13. Converting Mostrar's FBX props (Blender, task D.1b)

Mostrar sends props as FBX files made in Blender; the app takes one `.glb` per size. Converting is a one-time job on a developer PC.

1. Install **Blender** (free) from blender.org → Download, run the installer with the default choices. Check it in a terminal: `& "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --version` (the folder name has the version you installed).
2. From the repo root, for each folder of FBX files:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" -b -P tools/props/convert_fbx.py -- "inputs/from-mostrar/2026-11-18/3d-models" "inputs/from-mostrar/2026-11-18/glb"
```

3. Open `convert-report.md` in the output folder. Each row is one size: H × L × D in mm, triangles, file size and which materials became **body** / **metal**. A file whose objects stand side by side is split into sizes, shortest first; check the count against the sizes in the file name (the Note column says when they differ).
4. If a part is named wrong, add it to `tools/props/parts.json` and run again, for example `{"J1 NECK NEW 23,27,34": {"Material.002": "metal", "Material.001": "keep"}}` (`keep` = keep the model's own colour).
5. Upload each `.glb` on its prop (Design library → Props → Upload .glb) once the product size exists, and check it with **View 3D**.

The `.glb` files stay in `inputs/` and are not in git (like the FBX files).
