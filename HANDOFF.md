# HANDOFF: read this first in every new chat

| | |
|---|---|
| Last updated | 19 Nov 2026, end of task 0.12 |
| Next task | The next unticked task in docs/04-build-plan.md after 0.12 (phase 1 starts with 1.1) |
| Start a new chat with | Open Claude Code in `E:\ClaudeWorkspace\MostrarERP`, then say: *"Read HANDOFF.md and CLAUDE.md, then start the next task. Explain it first and ask me your doubts."* |

---

## 00. Where we are

| Task | Status |
|---|---|
| 0.1 Scaffold | Done, committed (5cc3d77) |
| 0.1b – 0.5 | Done, committed by the owner (0a50cfc). The owner still has to run the setup wizard on their own PC (API prints the key). |
| Guide renames | Done, committed (a0219fa). |
| 0.12 System screens | Built, **not committed yet** (owner commits). **System** page (Super Admin only, same side-list layout as Settings, `/system/audit|errors|switches|info`, `SystemController` with `[Authorize(Policy = AuthPolicies.SuperAdmin)]`). **Audit log:** reads `AuditLogs` across companies (filters company if >1, person, module, record type, record no., action, IST from/to dates, search inside the values; sort newest/oldest/type/action; server paging); row → dialog Field / Old / New + "All changes to this record". Names and modules of record types in `Application/SystemAdmin/AuditRecordTypes.cs` (**add every new audited entity there**, else it shows under "Other"). **Errors:** new `ErrorLogs` table (platform record, not audited), written by `AppExceptionHandler` → `IErrorRecorder` (own scope/DbContext, never throws) for every unexpected 500; rows older than 30 days removed on each write; search incl. trace id; dialog with stack trace. **Feature switches:** new `ModuleSwitches` table (company record, audited, unique CompanyId+ModuleKey); six optional modules in `Application/Modules.cs`; no row = on. `PermissionService` reads switched-off modules and `EffectivePermissions.WithOffScreens` takes their screens away from everyone incl. full access; `/api/auth/permissions` now also sends `offScreens`; `ScreenGate` shows "This module is switched off"; Roles grid marks rows "Module off". **Info:** version (+commit), environment, runtime, OS, database type/version/name, last + pending migrations, server time IST/UTC, running since, companies, active users. Migration `AddSystemScreens` in both projects. New shared helpers `formatDateTime`, `formatDuration`. Test-only `GET /api/test-only/boom` throws for the error-log test. Checks: see the line under this table; Chrome desktop + 375 px + dark against `mostrar_demo_12` (dropped; one error row was inserted by hand for the picture). User manual §2 "If a module is switched off" + new chapter 11 System, 7 pictures, Word files; decisions in spec §1. |
| 0.11 Settings: workflow, templates, notifications | Done, committed (ae9bd1f). Settings side list now has **Workflow**, **Templates**, **Notifications** (all on the `settings.workflow` permission row). **Workflow:** Rules card (quote validity 15, advance % 0 = no rule and no Owner override, negative stock No, follow-up required Yes; one "Save settings"), Production stages (add/edit, half-day steps 0.5–365, up/down arrows, on/off, last stage on stays on, delete only unused via `IUsageCheck<ProductionStage>`), Status names (pick record, rename only, blank = standard; keys in `Domain/Workflow/Statuses`). **Templates:** print options per document (8 documents: logo L/C/R, signature, bank details, terms, footer; quotation terms start from the sample without the advance line) and 4 message texts (WhatsApp, email subject, email body; clickable blanks inserted at the cursor; live preview with example values; unknown `{Word}` refused per field). **Notifications:** 8 alert rules (on, person responsible / roles / named users, email + WhatsApp copies, days for the 4 timed ones; starts all on, in app only, set A timings). Starting rows: `WorkflowDefaults.EnsureAsync` (setup + first open on older databases). New tables WorkflowSettings, StatusLabels, PrintLayouts, MessageTemplates, AlertRules, AlertRecipients; ProductionStages' unique name index replaced by a (CompanyId, SortOrder) index. Migration `AddWorkflowSettings` in both projects. Fixed in passing: name links in Settings tables now left-align when they wrap. Checks: see the line under this table; Chrome desktop + 375 px + dark against `mostrar_demo_11` (dropped). User manual §3 Workflow, Templates, Notifications + 8 pictures + Word files; decisions in spec §2.8–2.10 and process map §1/§3. |
| 0.10 Settings: tax & lists | Done, committed (df6ac9d). **Settings → Tax** (GST rates: add, on/off, delete only unused, % locked once used; Rounding card "Nearest rupee"/"No rounding" for quotations, orders and invoices, stored as `Company.RoundOff`; HSN/SAC codes: new `HsnCodes` table, 4/6/8 digits, SAC = starts 99, optional usual rate, search, paging, show switched-off) and **Settings → Lists** (one screen, list picked in a drop-down; add/edit/on-off/delete-if-unused; up/down arrows reorder at once, hidden while searching; names/codes unique per list; whole list shown, max 500). "In use" = `IUsageCheck<T>` implementations collected by `UsageChecker` (today only HSN codes → tax rates); **every later module that points at a list item, rate or HSN code must register one.** Uniqueness of rate %, HSN code and item name is checked by the services among live rows (the old unique indexes were dropped because soft-deleted rows would block re-adding). Starting items in `MasterLists.Starting` (seeded by `MasterSeeder` in setup; older databases don't get them). Settings side list now has "Tax" and "Lists" (slug `lists` kept). Migration `AddTaxAndLists` in both projects. Checks: see the line under this table; Chrome desktop + 375 px against `mostrar_demo_10` (dropped); arrows moved into the Actions column after the phone check. User manual §3 Tax + Lists, 6 pictures, Word files; decisions in spec §2.6–2.7. |
| 0.9 Settings: numbering | Done, committed (84a1053). `INumberingService.NextAsync(type, branchId)` (Infrastructure/Numbering): one `ExecuteUpdate` on the counter row inside the caller's transaction (row lock until commit; rollback = no gap); refuses to run without a transaction; creates a missing series/counter with a second DbContext (never reads counter rows, so it cannot wait on its own lock). Tables `NumberSeries` (format, per-branch switch) and `NumberCounters` (NextNumber, LastUsed; BranchId 0 = shared, not a foreign key). Setup seeds the 12 starting formats; the Numbering screen fills in missing rows for older databases. **Settings → Numbering**: list (cards on phones) + edit dialog (format with live example, per-branch switch, next number Owner-only via `IsFullAccess`, warnings). Migration `AddNumbering` in both projects. Checks: 47 unit + 88 integration (both DBs, incl. 50 saves at once = 50 unique numbers), 36 front end, lint, build; Chrome desktop + 375 px against `mostrar_demo_09` (dropped). User manual §3 Numbering + 4 pictures + Word files; decisions in spec §2.5. |
| 0.8 Settings: users & roles | Done, committed (8a47316). **Users** section (search, role/branch filters, show switched-off, Locked badge; add with a temporary password; edit roles, default + allowed branches, on/off; reset password = temporary password + unlock + sign out everywhere). **Roles & permissions** section (role list / phone dropdown, grid per screen with Records scope, See cost and limits, Save only when changed, Copy → filled-in new role, Compare side by side with "Show only differences", delete only when unused). Rules: last active Owner stays; nobody switches themselves off; only Owners touch the Owner role or Owners; non-Owners can't change their own roles/role or grant rights they lack. Permission load now reads "active" and default branch live, so switching off / a new branch applies at the next request. No model change, no migration. WhatsApp number left out (owner's choice). Checks: 27 unit + 80 integration (both DBs), 33 front end, lint, build; Chrome desktop + 375 px (fixed a sideways scroll from hidden grid labels). User manual chapter 3 (Users, Roles) + 5 pictures + Word files; decisions added to spec §2.3–2.4. |
| 0.7 Settings: company, branches | Done, committed (3e31502). Company profile (GSTIN/PAN/PIN checks), logo + signature (PNG/JPG ≤1 MB, stored in DB), several bank accounts with one printed, branches (search, paging, switched off never deleted, last active stays on); Settings page with side list (chips on phones). Migration `AddCompanyProfile` in both projects. Checks: 27 unit + 70 integration (both DBs), 30 front end, lint, build; Chrome desktop + 375 px (fixed a 2 px overflow in the shared Pagination). User manual chapter 3 + Word files. Docs updated for **no financial years**. |
| 0.6 Permissions engine | Done, committed (a0219fa). Permission list (one row per screen, scope per row), Owner full and fixed, Salesperson/Accounts starting rights, `[HasPermission]`, Super Admin policy, `WithinScope` data-scope helper, `[CostField]` hiding, `GET /api/auth/permissions`, menu built from permissions, `ScreenGate` "no access" page, `/ui` Super Admin only. Migration `AddPermissions` in both projects (RolePermissions, UserBranches, role limits). |
| Guides (docs/guides) | `01-installation-guide`, `02-developer-setup`, `03-user-manual` (renamed 18 Nov 2026; the first was "setup-for-users", which wrongly suggested it was for Mostrar's staff), each as Markdown **and Word (.docx) with screenshots**. 0.5 added "1. Signing in" (7 new `login-*.jpg` pictures) and "Sign-in settings" for developers. Rebuild the .docx with `python docs/guides/tools/md2docx.py` after any guide change. |

Checks at the end of 0.12: back end builds with 0 warnings; 70 unit + 116 integration tests pass (integration on SQL Server **and** PostgreSQL); front end 53 tests, lint clean, build clean. Chrome check of System → Audit log, Errors, Feature switches, Info, plus the Owner's menu and "switched off" page and the Roles grid, at desktop, 375 px and dark mode against `mostrar_demo_12` (since dropped).

Not done yet, on purpose:
- Task 0.11 only stores workflow rules, templates and alert rules: quotations, job cards, PDFs and the alert engine (1.11) read them later. Status display names are not yet shown anywhere (no status lists exist yet); a read endpoint for all signed-in users will be needed when the first module shows statuses.
- Status-name saves have no Version check (last save wins); alert recipient-only changes don't bump the rule's Version.
- Spec §6 "Advance required … the Owner can change it" is marked **[Confirm]**: the owner chose no override for the advance rule on 19 Nov 2026; ask when building Sales orders.
- Discount and PO limits are stored and sent to the front end; the quotation and purchase modules enforce them later.
- No real business endpoint exists yet, so `[HasPermission]`, `WithinScope` and `[CostField]` are only exercised by tests (test-only controller and a throwaway "scope probe" database).
- Role assignments and allowed branches are not separate audit rows: a user save bumps the user's Version and "updated by", but the audit log does not list which roles changed. Add role-change audit later if the Owner wants it.
- System lists (audit log, errors) have no Excel export yet (comes with the shared export in task 1.2). System → Companies (spec §1 item 2, multi-company **[Confirm]**) is not built; the System pickers already handle several companies.
- Users have no Excel export yet (comes with the shared export in task 1.2).
- `npm run gen:api` (named in CLAUDE.md) does not exist yet; setup and auth API types are hand-written in `features/*/…Api.ts`. Add OpenAPI type generation in a later task.
- The setup guide's last picture (`setup-7-complete.jpg`) still shows the old "Open the app" button (now "Go to sign in"); the guide text says so. Retake it the next time the wizard is run.

**Tick tasks in docs/04-build-plan.md only after the owner has committed them.**

---

## 01. How the owner wants to work (important)

- **The owner does not write code.** Explain every task in plain words first (what it is, why Mostrar needs it, "done when"), in a short table.
- **Ask doubts before building; NEVER assume** (the owner had to repeat this on 18 Nov 2026; don't make them say it again). Every point not already written down as decided is a question: use the question tool with 2–4 clear options, recommended first, and wait for the answer. Never go ahead on the "recommended" option without a reply. **Always ask with the question tool (clickable radio-button options), never as a typed list in chat**; more than 4 questions = several question-tool calls. Don't present guessed details as facts in task explanations. Show a picture or mockup when a choice is visual (the owner is a visual thinker).
- **Keep token use low** (asked 18 Nov 2026): one fresh chat per task, short messages, read pages as text instead of screenshots (pictures only for the guides), read only the file parts needed, full both-database test run once at the end of a task.
- Show the plan before writing code (build plan's task prompt).
- **Never commit or push.** The owner commits and pushes. Offer the commands when a task is done.
- **Keep the guides current, every task.** Update `docs/guides/03-user-manual.md` (with new screenshots in `docs/guides/images/`), and `01-installation-guide.md` / `02-developer-setup.md` when setup or tooling changes. Screens built = screenshots taken.
- Give a short progress line when the owner asks "progress?".
- Click-by-click steps for anything the owner must do (installers, GitHub, passwords).
- Passwords the owner types in chat may be stored in .NET user secrets (via a terminal tab on their PC), never in files in the repo, and never repeated back.

---

## 02. Decisions made (do not re-ask)

**Product**
- Mostrar Pack (Coimbatore): jewellery displays and packaging. ERP + CRM in one app.
- Roles at go-live: **Owner (Admin), Salesperson, Accounts**; plus our **Super Admin**.
- **Site designer** (docs/06): the salesperson measures the shop in mm, designs in 3D on site, and quotes from the prop counts. All 20 answers are in docs/06 §2. Colour and material palette provided by us; prop builder in the app; counters included; backdrops priced per piece, sq ft or lump sum.
- From Mostrar we need only a sample **quotation** and **tax invoice**; the **job card** is our own design (docs/samples).
- Website showcase module publishes to mostrarpack.netlify.app (docs/03 §12).

- **System screens (task 0.12, 19 Nov 2026):** feature switches only for the six optional modules (Site designer, Inventory & purchase, Dispatch, Supplier bills & expenses, Website showcase, Reports), main flow always on; everything starts on; a switched-off module is gone for everyone incl. the Owner; audit log for the Super Admin only (no Owner copy); a change opens in a dialog with Field / Old / New; errors kept 30 days.

**Tech**
- .NET 10 (SDK 10.0.404), EF Core **10.0.15** (EF 11 needs .NET 11), React 19 + Vite 8 + TypeScript 7, own UI kit (Radix + CSS Modules), React Router 8, TanStack Table **9** and Query 5, React Hook Form + Zod 4, Lucide 1.x, Vitest 5.
- **Separate projects** `backend/` and `frontend/`, **one production server** (the API serves the built React app). Hosting provider not chosen yet.
- SQL Server **or** PostgreSQL, chosen in the setup wizard. Same code; two migration projects.
- Tests use the **local** SQL Server (default instance, Windows login) and PostgreSQL 18 (user postgres; password in test user secrets). No Docker.
- Audit log kept forever. Log files: one per day, kept 30 days.
- No EF retry strategy (each save and its audit rows share one transaction). Only `SaveChangesAsync`.
- Setup key is auto-generated and printed in the log (or `Setup:Key`). Development also goes through the wizard.
- GST rates seeded: 0/5/18/40 active, 12/28 inactive (GST 2.0).
- Passwords: 8+ characters with a letter and a number.
- **No financial years (18 Nov 2026):** document numbers never restart (`QT/0001`, no `{FY}` token), reports use from/to dates, no year closing. A raised invoice can be cancelled any time if no payment is recorded (otherwise credit note).
- **Settings (task 0.7):** side list of sections; several bank accounts, one printed; logo/signature PNG/JPG ≤1 MB in the database; Thrissur/Calicut not seeded (Owner adds if they are branches); Excel export comes with Leads (1.2).
- **Workflow, templates, notifications (task 0.11, 19 Nov 2026):** three Settings entries (Workflow, Templates, Notifications); advance rule default 0% (no rule) and **no Owner override** once set; stage days in half-day steps, starting days as in process map §3; status names rename only (no colours); stage on/off for all jobs now, per product type with the Catalogue; one set of print options per document; quotation terms start from our sample (no advance line); separate WhatsApp and email texts; only the 4 messages of the spec; alerts all on, in app only; timings set A (quote 2 before, design 3 after, delivery 3 before, payment 1 after); recipients = roles and/or named users plus "person responsible".
- **Tax & lists (task 0.10, 19 Nov 2026):** Settings has two entries, "Tax" and "Lists" (list chosen in a drop-down); starting items: units, finishes, lead sources (spec) + payment modes and lost reasons, other lists empty; HSN/SAC codes start empty (accountant fills them); a used GST rate keeps its % (add a new one instead); rounding to the nearest rupee applies to quotations, orders and invoices alike and can be set to "No rounding"; list order set with up/down arrows.
- **Numbering (task 0.9, 19 Nov 2026):** starting formats LD SD QT SO JC DC INV RC CN PO GRN SP + `/{SEQ:4}`, one series for all branches; prefix typed in the format (no {PREFIX}); per-branch = one switch per document type, needs {BR}; next number Owner only, never at/below the last used; format may change after use (old numbers stay); past the digits the number grows. The owner asked for fewer questions on technical detail: decide those, ask business/visual choices.
- **Users & roles (task 0.8, 18 Nov 2026):** Owner types a temporary password (new user and reset); reset also unlocks and signs out; users switched off, never deleted (switch-off signs out at once); WhatsApp number later; only Owners give/take the Owner role; non-Owners can't edit their own roles/role or grant rights they lack; role list + one grid; compare side by side with differences marked; Salesperson/Accounts keep names, rights editable; custom roles deleted only when unused; Copy opens a filled-in new role; reset password unlocks; users list filters role, branch, show switched-off.
- **Permissions (task 0.6, 18 Nov 2026):** one grid row per screen (about 30; Settings split into 5 sections), data scope per row; two roles = most generous wins; Owner role full access and fixed (`IsFullAccess`); Super Admin sees System pages + UI kit only, never business data; "Branch" scope = default branch + allowed branches; a page you may not view shows "You don't have access to this page. Ask your Owner."; starting rights per spec §2.4 as approved (Salesperson 5% discount, no cost; Accounts sees cost; PO limits ₹0 except Owner).
- **Sign-in (task 0.5, 18 Nov 2026):** sign in with **email or mobile number** (mobile stored as 10 digits, unique); "Keep me signed in" tick box = 30 days, otherwise browser session capped at 12 hours; "Forgot password?" = "ask your Owner" until email sending exists; wrong login and wrong password get the same message, then "Too many tries. Try again in 15 minutes." Tokens live only in HttpOnly SameSite=Strict cookies. Changing the password signs out the user's other devices. Values are in the `Auth` config section (can move to Settings later).
- Brand mark: the Instagram "M" logo in a gold ring. Full ERP menu with "coming soon" pages. `/ui` showcase also in production, hidden, later Super Admin only. Top bar shows look-only placeholders until their tasks.
- Two contrast fixes vs the reference app: `--ink-3 #646c79`, `--warn #8c5b0d` (WCAG AA).

---

## 03. Where things are

| Path | What |
|---|---|
| `CLAUDE.md` | Rules for all code (read every time) |
| `docs/01–06` | Brief, process map, modules spec, build plan, design system, site designer |
| `docs/guides/` | Setup for users, setup for developers, user manual (+ images) |
| `docs/samples/` | Quotation, job card, invoice samples (HTML/PDF); site-designer references and 3D concept |
| `inputs/from-mostrar/2026-11-18/` | Mostrar's 6 FBX models, 14 prop photos, 2 CMR PDFs (FBX/PDF not in git) |
| GitHub | https://github.com/Deepak7725/MostrarERP (private). Chrome is signed in to GitHub; the built-in browser pane is not. |

**Running it:** API `http://localhost:5080` (`dotnet run --project src/Mostrar.Api --launch-profile http` from backend), front end `http://localhost:5173` (`npm run dev` from frontend). See docs/guides/02-developer-setup.md.

---

## 04. Pitfalls already met (save time)

- **A running API locks its DLLs.** Stop it before `dotnet build` / `dotnet test`, then start it again.
- Shell heredocs with quotes break in this environment. Write longer Python or edit scripts to a scratch file and run that.
- Strict analyzers (`latest-recommended`, warnings = errors): use `ArgumentOutOfRangeException.ThrowIfNegative`, `[LoggerMessage]` logging, an invariant culture `formatProvider`, no "Collection" class suffix; test projects allow underscores (tests/.editorconfig).
- Lucide 1.x renamed icons: `CircleExclamationPoint`, `TriangleExclamationPoint`, `LoaderCircle`, `ChartColumn`, `SquareKanban`, `Building`.
- TanStack Table 9: `tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })`, `useTable`, `table.FlexRender`; row type needs `T extends RowData`. Docs are in node_modules/@tanstack/react-table/skills.
- EF 10 named query filters: `HasQueryFilter("Company", …)` and `IgnoreQueryFilters([AppDbContext.CompanyFilter])`.
- `UseSerilogRequestLogging()` must come **before** `UseExceptionHandler()`, or handled 4xx errors are logged as 500s with stack traces.
- The first SQL Server test-database create after a restart can take more than 30 seconds; the fixture allows 2 minutes.
- Our sample PDFs use GSTIN `33ABCDE1234F1Z5`, which is invalid (the check digit should be 7).
- **Vite's file watcher sometimes misses a second quick save** to the same file and keeps serving the old copy ("useState is not defined" in the browser while tests pass). `touch` the file (or restart `npm run dev`) and reload.
- **Unique indexes and soft delete don't mix:** a deleted row keeps its value, so a unique index blocks adding the same name/code again. Check uniqueness in the service among live rows (task 0.10 does this for rates, HSN codes and list items); keep a unique index only where values must never be reused (document numbers, branch codes).
- React Hook Form leaves **disabled** inputs out of the submitted values; use `readOnly` for a locked field that must still be sent.
- To check screens without using the owner's wizard run: start the API with `Setup__DataPath` set to a temp folder and `Setup__Key` set, POST `/api/setup/complete` into a throwaway database, then delete that database and folder afterwards.
- Lock counters and "last sign-in" are written with `ExecuteUpdateAsync` (no audit row, no Version bump) on purpose. Refresh tokens are a plain, non-audited table.
- **Authorization handlers are created for every request**, even on an install with no database yet. Anything they need from the database must be resolved lazily (PermissionService takes `IServiceProvider`), or setup and /health return 500.
- **Document services must take their number inside their own transaction:** `BeginTransactionAsync` → `numbering.NextAsync(...)` → `SaveChangesAsync` → `CommitAsync` (example in `INumberingService`'s comment). Give each document table a unique index on (CompanyId, Number) as a last guard.
- Chrome (owner's) is maximised, so `resize_window` cannot reach phone width there: show the page in a 375 px iframe instead, or use the built-in browser's mobile preset.

---

## 05. Open items with Mostrar

- Answers to brief §10 (one or two companies, branches, Tally, e-invoicing, languages, advance rule…).
- Their sample quotation and tax invoice. The prop list with H × L × D mm and photos (30–50 props). Default backdrop pricing. Who builds the props.
- Hosting decision (which server). Netlify token for the website publish.
