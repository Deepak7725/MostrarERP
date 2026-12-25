# Mostrar ERP + CRM

One web app (CRM + ERP) for Mostrar Pack, a jewellery-display and packaging maker in Coimbatore. It covers:

> **enquiry → quotation → 3D design → order → job card → production → dispatch → GST invoice → payment**

## Read first
| Doc | Use it for |
|---|---|
| [HANDOFF.md](HANDOFF.md) | **Start here in every new chat:** where the build is, decisions already made, how the owner wants to work, known pitfalls. Older tasks: [docs/history.md](docs/history.md) |
| [docs/guides/](docs/guides/) | 01 Installation guide (first-time setup on the server), 02 Developer setup, 03 User manual, with screenshots, 04 Go-live pack (sign-off checklist, training sheets, switch-over plan); `roles/` (3 role handbooks) and `processes/` (10 step-by-step process guides), each with screenshots and a Word file. **Update them in every task.** |
| [docs/01-project-brief.md](docs/01-project-brief.md) | Goals, users, scope, tech decisions, phases |
| [docs/02-process-map.md](docs/02-process-map.md) | The flow, every status, alerts, who does what |
| [docs/03-modules-spec.md](docs/03-modules-spec.md) | Screens, fields and rules per module. **This is the build reference.** |
| [docs/04-build-plan.md](docs/04-build-plan.md) | The task list, phase by phase, with "Done when" checks. Work one task ID at a time. |
| [docs/06-site-designer.md](docs/06-site-designer.md) | The **Site designer**: measure the shop in mm, 3D design and walk-through, props, quotation from the design, PDF sheets |
| [docs/05-design-system.md](docs/05-design-system.md) | **The UI rules**: tokens, fonts, app shell, components, page patterns, quality bar. Must match Mostrar Inventory (https://mostrar-inventory.onrender.com). |

Items marked **[Confirm]** in the docs are not decided. Do not hard-code a guess: make it a setting with the documented default, or ask.

## Working with the project owner
- The owner does not write code. Before each task: explain it in plain words (what, why, "done when"), then **ask doubts** with 2-4 options (recommended first) instead of assuming. Show the plan before coding.
- Never commit or push; the owner does. Offer the commands at the end.
- Every task that adds or changes screens also updates docs/guides (user manual + screenshots in docs/guides/images). Setup or tooling changes update the setup guides.
- The guides are written in Markdown and also delivered as **Word files with screenshots**: after editing a guide, run `python docs/guides/tools/md2docx.py` to rebuild the .docx files, then open them (or export to PDF with Word) and check the pages.
- Keep HANDOFF.md section 00 current at the end of each task.

## Website link
- The public website lives in a **separate folder**: `E:\MOSTRAR_WEBSITE`. It is a static site (plain HTML/CSS/JS, not in git) hosted on Netlify at mostrarpack.netlify.app.
- The ERP does **not** publish to the website (Website Showcase module dropped 25 Nov 2026). Only the website Enquiry form posts into the ERP as a lead (task 1.5, Settings → Website).
- **Website rules** (follow its README.md too):
  - Back up `index.html` before editing it (no git there).
  - Keep website scripts **classic and inline** (no separate ES-module files): the site is also opened as a local `file://` page, and Chrome blocks module files there.
  - `/assets/*` is cached for a year (immutable), so new or changed assets need **new file names**; new styles go in new CSS files.

## Users
- **Super Admin:** our development team. Runs setup, is hidden from client screens, and cannot be changed by client users.
- **Client roles at go-live:** Owner (Admin), Salesperson, Accounts. Roles and permissions are data (Settings → Roles & permissions), never hard-coded checks on role names.

## Stack
| Part | Choice |
|---|---|
| Back end | .NET 10 (LTS), ASP.NET Core Web API, EF Core 10 |
| Databases | **SQL Server or PostgreSQL**, chosen in the first-time setup screen. The same build must run on both. |
| Front end | React + TypeScript + Vite; own component kit with CSS Modules + Radix UI primitives; Lucide icons; TanStack Query, TanStack Table, React Hook Form + Zod, React Router; own bar chart (no chart library); fonts Marcellus, IBM Plex Sans, IBM Plex Mono (self-hosted) |
| 3D (Site designer) | Three.js via React Three Fiber + drei; props as compressed `.glb` (gltf-transform, meshopt or Draco) |
| PDF / Excel | QuestPDF / ClosedXML |
| Logging | Serilog |
| Tests | xUnit on both databases (local SQL Server and PostgreSQL); Vitest for the front end |

Use the latest stable versions when scaffolding, then pin them (no floating versions).

## Deployment shape (decided)
- `backend/` and `frontend/` are **separate projects** and stay separate: no Razor pages and no React code inside the API project.
- **Production, combined (default):** one address. `deploy/publish.ps1` copies `frontend/dist` into the API's `wwwroot`. The API serves `/api/*` and `/health`, and falls back to `index.html` for every other path (client-side routes).
- **Production, split (decided 9 Dec 2026):** the app and the API on two addresses **under one parent domain** (same site), e.g. app `https://mostrar.sabareeza.com`, API `https://apimostrar.sabareeza.com`.
  - `publish.ps1 -Part Api -AppUrl …` builds the API without `wwwroot` and writes `Hosting__AppUrl` into `web.config`. `publish.ps1 -Part Web -ApiUrl …` builds static files with `deploy/web.static.config` (React routes fall back to index.html on IIS).
  - API: `Hosting:AppUrl` (empty = combined) is the **only** CORS origin, with credentials and no wildcard, and the base of the customer's 3D view link (`Api/Auth/Hosting.cs`).
  - Front end: `VITE_API_URL` at build time (empty = relative `/api`). Every API address goes through `apiUrl()` in `shared/api/http.ts`; fetch sends `credentials: 'include'`; the 3D loaders send cookies.
  - The two addresses must stay same-site, or the SameSite=Strict cookies stop travelling. Cookies are host-only on the API's address.
- **Updates of a live site:** `publish.ps1 -Update …` from committed work into a new folder (no `web.config`; `release-files.txt` lists every file). After the upload, **System → Info** must say *All files right* for the screens and the API (task F.50). It runs the tests first and stops at a failure (`-SkipTests`: emergency only; task J.6).
- **Origin check (both shapes):** a change request (POST/PUT/PATCH/DELETE) whose `Origin` is neither the API's own address nor `Hosting:AppUrl` gets 403 (CSRF guard against sibling subdomains). The website enquiry endpoint is left out.
- **Development:** two processes. API on `http://localhost:5080`, Vite on `http://localhost:5173`, with Vite forwarding `/api` and `/health` to the API.
- Auth uses same-site cookies. CORS exists only for the public website enquiry form and, with split hosting, for the app's own address.

## Folder layout
```
MostrarERP/
  CLAUDE.md
  docs/
  backend/
    Mostrar.sln
    src/
      Mostrar.Api/                   controllers, auth, setup endpoints, Program.cs
      Mostrar.Application/           services, DTOs, validators, permission keys
      Mostrar.Domain/                entities, enums, domain rules (no EF, no HTTP)
      Mostrar.Infrastructure/        EF DbContext, configurations, numbering, files, PDF, Excel
      Mostrar.Migrations.SqlServer/  EF migrations for SQL Server only
      Mostrar.Migrations.PostgreSql/ EF migrations for PostgreSQL only
    tests/
      Mostrar.Tests.Unit/
      Mostrar.Tests.Integration/     runs every test on BOTH databases
  frontend/
    src/
      app/          layout, router, providers, menu
      features/     one folder per module: auth, settings, crm, catalogue, quotations, orders,
                    job-cards, materials, purchase, dispatch, invoices, receipts, collections,
                    payables, reports, dashboard, dataImport, design-library, setup, system,
                    ui-kit, site-designer (3D: scene/, plan/, props/, easy/, share/)
      shared/ui/    design-system components (Button, Field, Card, Badge, Table, Dialog…)
      shared/       hooks (usePermission…), api client, utils (money, dates)
      styles/       tokens.css (light + dark), fonts, global reset
```

## Commands
Run from `backend/` unless stated.

| Task | Command |
|---|---|
| Build | `dotnet build` |
| Run API | `dotnet run --project src/Mostrar.Api` |
| Unit tests | `dotnet test tests/Mostrar.Tests.Unit` |
| Integration tests (both databases) | `dotnet test tests/Mostrar.Tests.Integration` (uses the local SQL Server and PostgreSQL; see "Test databases" below) |
| Restore the pinned EF tool (once) | `dotnet tool restore` |
| Add migration, SQL Server | `dotnet ef migrations add <Name> --project src/Mostrar.Migrations.SqlServer --startup-project src/Mostrar.Migrations.SqlServer --output-dir Migrations` |
| Add migration, PostgreSQL | `dotnet ef migrations add <Name> --project src/Mostrar.Migrations.PostgreSql --startup-project src/Mostrar.Migrations.PostgreSql --output-dir Migrations` |
| Every model change | Add the migration to **both** projects with the same name, then run the integration tests |
| Front end dev (from `frontend/`) | `npm run dev` |
| Front end tests / lint / build (from `frontend/`) | `npm test` · `npm run lint` · `npm run build` |
| Component showcase | `http://localhost:5173/ui` (every shared component, light and dark) |

Each migrations project has its own `IDesignTimeDbContextFactory` that sets its provider, so no extra flags are needed. **Every model change gets a migration in BOTH projects, with the same name.**

## First-time setup and the database choice
- **Every install, including development, starts with the setup wizard** at `/setup` (task 0.4). The API prints a setup key in its console and log until setup is done (also in `App_Data/setup-key.txt`; `Setup:Key` in config wins).
- The wizard saves the database choice to `backend/src/Mostrar.Api/App_Data/setup.json`, with the connection string encrypted by ASP.NET Data Protection (keys in `App_Data/keys`, protected with DPAPI on Windows). That file locks setup for good: every `/api/setup/*` endpoint then answers 404 (checked by `SetupLockedFilter` before the body is read).
- **App_Data is never committed and must be backed up with the database.** Without the same `keys` folder the saved connection cannot be decrypted.
- To start again on a dev PC: stop the API, delete `App_Data/setup.json` (and the database), start the API, run the wizard.
- A `Database` config section (`Provider`, `ConnectionString`) still works when no setup.json exists; it is for tests and special deployments only and also locks setup. `Database:MigrateOnStartup` (on in Development and Production, off in tests) applies new migrations when the API starts, so an update brings its database changes.
- `Setup:DataPath` moves App_Data (the integration tests use a temp folder per run).
- **Test databases:** each test run creates `mostrar_test_<id>` on the local SQL Server **and** PostgreSQL, migrates both, and drops them at the end (`tests/Mostrar.Tests.Integration/Database/DatabasesFixture.cs`). Docker is not used.
  - Settings (`TestDatabases` section, user secrets of the integration test project or environment variables): `SqlServer` (default: localhost, Windows login), `PostgreSql` (default: localhost:5432, user postgres), `PostgreSqlPassword`.
  - Set the PostgreSQL password once per machine: `dotnet user-secrets set "TestDatabases:PostgreSqlPassword" "<password>" --project tests/Mostrar.Tests.Integration`. Never put passwords in tracked files.
- **Writing a database test:** join `[Collection(DatabasesGroup.Name)]`, take `DatabasesFixture`, and use `[Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]` so it runs on both.

## Both databases: rules (must follow)
1. **One `AppDbContext`**, with the provider chosen at startup from the saved setup config:
   - `UseSqlServer(..., x => x.MigrationsAssembly("Mostrar.Migrations.SqlServer"))`
   - `UseNpgsql(..., x => x.MigrationsAssembly("Mostrar.Migrations.PostgreSql"))`
2. **No `if (provider == …)` in business code.** Anything provider-specific lives in `Infrastructure` behind one interface. (Our older Aegent API scattered `IsPostgreSQL` checks through its repositories; do not repeat that.)
3. **No raw SQL** in services. If a heavy report truly needs it, use Dapper with one `.sql` file per provider (`ReportName.SqlServer.sql`, `ReportName.PostgreSql.sql`) in `Infrastructure/Reports`, both covered by integration tests.
4. **Dates:** store `DateTime` in **UTC** only (`Kind = Utc`; Npgsql rejects anything else for `timestamptz`). Use `DateOnly` for pure dates (invoice date, follow-up date). The front end shows IST.
5. **Money:** `decimal` with explicit precision: `HasPrecision(18,2)` for amounts, `(18,3)` for quantities, `(9,4)` for rates/percentages.
6. **Keys:** `long` identity primary keys. No `rowversion`, `xmin`, `nvarchar(max)` assumptions or provider column types.
7. **Concurrency:** an app-managed `int Version` concurrency token on editable documents.
8. **Text search:** go through the shared `ITextSearch` helper. It does case-insensitive matching on both databases (SQL Server is case-insensitive by default; PostgreSQL is not).
9. **Names:** let EF map table and column names; do not quote or hand-write names.
10. A change is not done until the integration tests pass on **both** databases.

## Back-end conventions
- **Thin controllers:** controllers call an Application service and return DTOs. Never return EF entities.
- **Validation:** FluentValidation on every input DTO. Errors are returned as RFC 7807 `ProblemDetails`, with field errors the UI can show beside the field.
- **Errors:** services throw the exceptions in `Application/Errors` (`NotFoundException` 404, `InputValidationException` 400 with field errors, `ConflictException` 409, `BusinessRuleException` 422). `Api/Errors/AppExceptionHandler` turns them into ProblemDetails with a `traceId`; a stale `Version` (`DbUpdateConcurrencyException`) becomes 409. Anything else is a 500 that never shows internal details.
- **Permissions:**
  - Every endpoint has `[HasPermission(Permissions.Leads, PermissionActions.Create)]` (key "crm.lead.create"). Screens (one row per screen) and the default role grids are defined once in `Application/Permissions.cs`; setup seeds them (`RoleSeeder`). Super Admin pages use `[Authorize(Policy = AuthPolicies.SuperAdmin)]`.
  - **Data scope** (Own / Branch / All, set per screen) is applied in queries through one shared helper: `query.WithinScope(permissions, Permissions.Leads)` (`Application/Authorization/DataScopeQuery`). Records with a responsible person implement `IAssignable`.
  - Cost fields: mark DTO properties `[CostField]`; they are left out of the JSON when the user lacks "See cost".
  - Permissions are read per request through `ICurrentPermissions` (not stored in the token), so a role change applies at the next request. List only actions and scopes that something checks (`PermissionBoxesTests`). Two roles: the most generous wins. The Owner role is `IsFullAccess` and cannot be changed.
- **Base classes** (`Domain/Common`): business records inherit `CompanyEntity` (documents: `BranchEntity`); platform records that belong to no company inherit `AuditableEntity`. They bring Id, stamps, soft delete and `Version`. Stamps have private setters; only the save pipeline sets them. Line rows of a document implement `IDocumentPart`, so a changed line raises the document's `Version` (load the document before saving its rows).
- **Global query filters** (named, EF 10): `AppDbContext.CompanyFilter` (only the current user's company) and `AppDbContext.SoftDeleteFilter` (hide deleted rows), applied automatically to every type implementing `ICompanyOwned` / `ISoftDeletable`. Never bypass them except in Super Admin system screens, and then only the one you need: `IgnoreQueryFilters([AppDbContext.CompanyFilter])`. EF drops an ignored filter for the WHOLE query; for the soft-delete filter `Persistence/SoftDeleteGuard` (an EF query interceptor added in `DbContextOptionsConfigurator`) puts `!IsDeleted` back on every other table, so a name look-up of deleted customers or users never brings deleted documents into a list.
- **Current user:** `ICurrentUser` (user, company, branch, Super Admin). In the API it is `HttpCurrentUser`, read from the access token's claims; outside a request (and before sign-in) it is "nobody" and sees no company data. Tests use `TestUser`.
- **Users and roles** (`Domain/Identity`): `User` (Super Admins have no company; `PasswordHash` via `IPasswordHasher`, ASP.NET Identity's PBKDF2; email stored lower-case and unique), `Role` per company (Owner, Salesperson, Accounts are `IsSystem`), `UserRole`. Passwords: 8+ characters with a letter and a number (`Rules.StrongPassword`).
- **Masters:** `TaxRate` (GST 0/5/18/40 active, 12/28 inactive by default), `MasterItem` (all simple lists of spec §2.7, one table keyed by `MasterList`), `ProductionStage`. GST state codes and GSTIN check-digit validation live in `Domain/Tax` (front end: `shared/lib/india.ts`).
- **Audit:** `AppDbContext.SaveChangesAsync` (via `Persistence/Auditing/AuditTrail`) fills Created/Updated By/At, CompanyId and BranchId defaults, bumps `Version`, turns `Remove()` into a soft delete, and writes `AuditLogs` rows with old and new values in the **same transaction**. Do not write audit rows by hand. Mark sensitive properties `[NotAudited]`. Audit rows are kept forever.
- **Saving:** always `SaveChangesAsync`; synchronous `SaveChanges` throws. There is no automatic retry strategy (it cannot wrap the audit transaction); a failed save fails the request.
- **Document numbers:** only through `INumberingService`, inside the same transaction as the document save.
- **Status changes:** go through one method per document that checks the allowed transitions (the status lists are in docs/02-process-map.md, section 2). No direct `Status = …` assignments elsewhere.
- **GST:**
  - One `GstCalculator` decides CGST+SGST vs IGST (from company/branch state vs place of supply) and does per-line rounding.
  - Quotations, orders and invoices all use it.
- **Lists:** standard paged request/response (`page`, `pageSize`, `sort`, `filters`, `search` → `items`, `total`). The server does all paging and sorting. Use `Application/Paging`: `PageRequest`, `ApplySort` (whitelist of sortable keys, `-key` for descending; unknown keys are a 400) and `ToPagedResultAsync`. Search with `ITextSearch.Apply`.
- **Logging:** Serilog, levels in the `Serilog` config section. Console, plus one file per day in the API's `logs/` folder, kept 30 days. Request logging is on. Never log passwords, tokens or connection strings.
- **Auth:** JWT access token (15 min) + refresh token (stored hashed, one use, rotated; a reused key ends the session), both in HttpOnly SameSite=Strict cookies, never in response bodies (`Api/Auth`, `Infrastructure/Identity/AuthService`). Sign in with email or mobile number. Every endpoint needs a signed-in user who has done the first-login password change, unless it says `[AllowAnonymous]` or `[Authorize(Policy = AuthPolicies.SignedIn)]`. Settings in the `Auth` config section. Passwords use ASP.NET Core Identity's `PasswordHasher`.
- **Setup:** setup endpoints work only while no database is configured, and need the setup key. Connection settings are saved encrypted with ASP.NET Data Protection.

## Front-end conventions
- **One folder per module** in `src/features/<module>`, holding its pages, components, hooks and API calls.
- **API types** are written by hand in each module's `…Api.ts`, with the names of the C# record. Change both in the same commit (generated types were decided against).
- **Server data** goes through TanStack Query. No ad-hoc `fetch` in components.
- **Design system:** follow `docs/05-design-system.md` exactly.
  - Use only the tokens in `styles/tokens.css` and the components in `shared/ui/`. No raw hex colours, px font sizes or one-off buttons.
  - Need a new component? Add it to `shared/ui/` (CSS Module + Radix primitive) and document it; never style it inline in a page.
  - Record pages start with `RecordHeader` (name first; number, badge, up to three facts), not `PageHeader`.
  - Lines inside a form or a record use `LinesTable`; lists use `DataTable`.
  - Page layout classes come from `shared/ui/page.module.css`.
  - Every screen must pass the quality bar in section 8 of the design doc (light and dark, 375–1440 px, keyboard, loading/empty/error states).
- **Forms** use React Hook Form + Zod, showing the server's field errors from ProblemDetails.
- **Permissions:**
  - `usePermission(SCREENS.leads, 'create')` hides buttons the user cannot use (`features/auth/permissions.ts`, same screen keys as the API).
  - The menu is built from the user's permissions (`canOpen` in `app/nav.ts`); every page sits behind `ScreenGate`, which shows "You don't have access to this page".
  - Hiding is not security: the API checks again.
- **Formatting:**
  - Money uses the shared `formatINR` helper (₹, en-IN grouping, 2 decimals).
  - Dates use `dd-MMM-yyyy` in IST.
  - Use the shared helpers; never format inline.
- **Site designer (3D):**
  - Store sizes as whole **mm** (`int`) in the database and API; convert to metres only inside the 3D scene. The person may type and read mm, cm or inch: convert only with the helper in `shared/length/lengthUnit.ts` and its `LengthField` / `LengthInput` boxes (the choice covers the Site designer, Products and the Design library; PDFs take `?unit=`) (no inline maths); never send anything but mm to the API.
  - Generate walls, cabinets, glass and shelves from the numbers. Only props are model files.
  - Repeated props use instancing. Keep it at 30 fps or more on an iPad with 1,000 props.
  - Load the 3D code lazily (its own route chunk), so other pages stay fast.
  - Never scrape Pinterest. Backdrops are uploaded by users.
- **Phones:** every page must work at 375 px width. The production board and follow-ups are designed phone-first.
- **Text:** plain, short English labels. Statuses show the display names from Settings.

## How to work on this project
- Build **one task at a time** from `docs/04-build-plan.md`. Start each task by reading the spec sections that task lists, and show the plan before writing code.
- If the spec is unclear or a **[Confirm]** item blocks the work, stop and ask. Do not invent business rules.
- If a decision changes something in the docs, update the doc in the same change and say so.
- **Never commit or push.** The user reviews and commits.
- Never put real passwords, connection strings or keys in code or in `appsettings.json`. Use user-secrets or environment variables locally.

## Definition of done (every task)
1. The code builds with no new warnings.
2. Unit tests pass, and integration tests pass on **SQL Server and PostgreSQL**.
3. Migrations are added in both migration projects (if the model changed).
4. The permission keys exist, the endpoints are protected, and data scope is applied.
5. The screen works at phone width, and lists page, sort and export.
6. The docs are updated if behaviour differs from the spec.
