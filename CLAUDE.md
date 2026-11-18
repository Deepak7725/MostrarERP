# Mostrar ERP + CRM

One web app (CRM + ERP) for Mostrar Pack, a jewellery-display and packaging maker in Coimbatore. It also publishes chosen catalogue items to the company website. It covers:

> **enquiry → quotation → 3D design → order → job card → production → dispatch → GST invoice → payment**

## Read first
| Doc | Use it for |
|---|---|
| [docs/01-project-brief.md](docs/01-project-brief.md) | Goals, users, scope, tech decisions, phases |
| [docs/02-process-map.md](docs/02-process-map.md) | The flow, every status, alerts, who does what |
| [docs/03-modules-spec.md](docs/03-modules-spec.md) | Screens, fields and rules per module. **This is the build reference.** |
| [docs/04-build-plan.md](docs/04-build-plan.md) | The task list, phase by phase, with "Done when" checks. Work one task ID at a time. |
| [docs/06-site-designer.md](docs/06-site-designer.md) | The **Site designer**: measure the shop in mm, 3D design and walk-through, props, quotation from the design, PDF sheets |
| [docs/05-design-system.md](docs/05-design-system.md) | **The UI rules**: tokens, fonts, app shell, components, page patterns, quality bar. Must match Mostrar Inventory (https://mostrar-inventory.onrender.com). |

Items marked **[Confirm]** in the docs are not decided. Do not hard-code a guess: make it a setting with the documented default, or ask.

## Website link
- The public website lives in a **separate folder**: `E:\MOSTRAR_WEBSITE`. It is a static site (plain HTML/CSS/JS, not in git) hosted on Netlify at mostrarpack.netlify.app.
- The **Website Showcase** module (spec §12) publishes `/data/catalogue.json` plus hashed WebP photos. Publishing either pushes to Netlify (default) or serves a live read-only feed.
- **Website rules** (follow its README.md too):
  - Back up `index.html` before editing it (no git there).
  - Keep website scripts **classic and inline** (no separate ES-module files): the site is also opened as a local `file://` page, and Chrome blocks module files there.
  - `/assets/*` is cached for a year (immutable), so new or changed assets need **new file names**; new styles go in new CSS files.
  - Never put cost, stock, customer or internal fields in the published file.
  - Never put the Netlify token in code. It lives encrypted in Settings → Website.

## Users
- **Super Admin:** our development team. Runs setup, is hidden from client screens, and cannot be changed by client users.
- **Client roles at go-live:** Owner (Admin), Salesperson, Accounts. Roles and permissions are data (Settings → Roles & permissions), never hard-coded checks on role names.

## Stack
| Part | Choice |
|---|---|
| Back end | .NET 10 (LTS), ASP.NET Core Web API, EF Core 10 |
| Databases | **SQL Server or PostgreSQL**, chosen in the first-time setup screen. The same build must run on both. |
| Front end | React + TypeScript + Vite; own component kit with CSS Modules + Radix UI primitives; Lucide icons; TanStack Query, TanStack Table, React Hook Form + Zod, React Router, dayjs, Recharts; fonts Marcellus, IBM Plex Sans, IBM Plex Mono (self-hosted) |
| 3D (Site designer) | Three.js via React Three Fiber + drei; props as compressed `.glb` (gltf-transform, meshopt or Draco) |
| PDF / Excel | QuestPDF / ClosedXML |
| Logging | Serilog |
| Tests | xUnit + Testcontainers (both databases); Vitest for the front end |

Use the latest stable versions when scaffolding, then pin them (no floating versions).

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
      features/     one folder per module: settings, crm, catalogue, quotation, orders,
                    production, inventory, dispatch, billing, dashboard, website, setup, system,
                    site-designer (3D: scene/, plan/, elevation/, props/)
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
| Integration tests (both databases, needs Docker) | `dotnet test tests/Mostrar.Tests.Integration` |
| Add migration, SQL Server | `dotnet ef migrations add <Name> --project src/Mostrar.Migrations.SqlServer` |
| Add migration, PostgreSQL | `dotnet ef migrations add <Name> --project src/Mostrar.Migrations.PostgreSql` |
| Front end dev (from `frontend/`) | `npm run dev` |
| Regenerate API types (from `frontend/`, API running) | `npm run gen:api` |

Each migrations project has its own `IDesignTimeDbContextFactory` that sets its provider, so no extra flags are needed. **Every model change gets a migration in BOTH projects, with the same name.**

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
- **Permissions:**
  - Every endpoint has `[HasPermission("crm.lead.create")]`. Permission keys are defined once in `Application/Permissions.cs` and seeded into the database.
  - **Data scope** (Own / Branch / All) is applied in queries through one shared helper.
  - Cost fields are removed from DTOs when the user lacks "See cost".
- **Global query filters** on `CompanyId` and soft delete (`IsDeleted`). Never bypass them except in Super Admin system screens.
- **Audit:** a `SaveChanges` interceptor fills Created/Updated By/At and writes the audit log (old and new values). Do not write audit rows by hand.
- **Document numbers:** only through `INumberingService`, inside the same transaction as the document save.
- **Status changes:** go through one method per document that checks the allowed transitions (the status lists are in docs/02-process-map.md, section 2). No direct `Status = …` assignments elsewhere.
- **GST:**
  - One `GstCalculator` decides CGST+SGST vs IGST (from company/branch state vs place of supply) and does per-line rounding.
  - Quotations, orders and invoices all use it.
- **Lists:** standard paged request/response (`page`, `pageSize`, `sort`, `filters`, `search` → `items`, `total`). The server does all paging and sorting.
- **Auth:** JWT access token (short-lived) + refresh token (stored hashed, rotated). Passwords use ASP.NET Core Identity's `PasswordHasher`.
- **Setup:** setup endpoints work only while no database is configured, and need the setup key. Connection settings are saved encrypted with ASP.NET Data Protection.

## Front-end conventions
- **One folder per module** in `src/features/<module>`, holding its pages, components, hooks and API calls.
- **API types** are generated from the API's OpenAPI file (`npm run gen:api`). Never hand-write a DTO type.
- **Server data** goes through TanStack Query. No ad-hoc `fetch` in components.
- **Design system:** follow `docs/05-design-system.md` exactly.
  - Use only the tokens in `styles/tokens.css` and the components in `shared/ui/`. No raw hex colours, px font sizes or one-off buttons.
  - Need a new component? Add it to `shared/ui/` (CSS Module + Radix primitive) and document it; never style it inline in a page.
  - Every screen must pass the quality bar in section 8 of the design doc (light and dark, 375–1440 px, keyboard, loading/empty/error states).
- **Forms** use React Hook Form + Zod, showing the server's field errors from ProblemDetails.
- **Permissions:**
  - `usePermission('crm.lead.create')` hides buttons and menu items the user cannot use.
  - The menu is built from the user's permissions.
  - Hiding is not security: the API checks again.
- **Formatting:**
  - Money uses the shared `formatINR` helper (₹, en-IN grouping, 2 decimals).
  - Dates use `dd-MMM-yyyy` in IST.
  - Use the shared helpers; never format inline.
- **Site designer (3D):**
  - Store sizes as whole **mm** (`int`) in the database and API; convert to metres only inside the 3D scene.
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
