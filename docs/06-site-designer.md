# Mostrar ERP + CRM: Site Designer (3D showroom design at the customer's shop)

| | |
|---|---|
| Version | 0.1 |
| Date | 18 Nov 2026 |
| Related | [01-project-brief.md](01-project-brief.md) · [02-process-map.md](02-process-map.md) §1, §10 · [03-modules-spec.md](03-modules-spec.md) §5, §13 · [04-build-plan.md](04-build-plan.md) Phase 1D · [05-design-system.md](05-design-system.md) §5.9 |
| Today's way of working (reference) | [samples/site-designer/today-wall-elevation-cmr.pdf](samples/site-designer/today-wall-elevation-cmr.pdf) · [samples/site-designer/today-prop-layout-cmr.pdf](samples/site-designer/today-prop-layout-cmr.pdf) |
| Concept | [samples/site-designer/concept-3d.html](samples/site-designer/concept-3d.html) (open in a browser, drag to turn) |

---

## 1. Why this module

**Today:**
1. The salesperson visits the jewellery shop and measures the walls with a tape.
2. Back in the office, someone draws the walls in AutoCAD: the **wall elevation**, with the showcase sizes and section names in mm.
3. Someone else then draws the **prop layout sheet**, showing which props go in each unit (for example "W5: Necklace Buster x 72") and the colour theme.
4. Only after that can a quotation be made. The customer has to wait days to see anything.

**With the Site designer:**
- The salesperson enters the measurements **in the shop**, on a laptop, iPad or Android tablet.
- The app builds the **3D shop** while they are still there, places Mostrar's props inside the showcases, and lets the customer walk through it.
- The app then makes the **quotation** from the props it placed.
- The wall elevation and prop layout sheets are produced by the app, so nobody redraws them in AutoCAD.

This is the **first step of every sale** (process map §1, step 2).

## 2. Answers from Mostrar (18 Nov 2026)

| # | Question | Answer | What it means for the build |
|---|---|---|---|
| 1 | How do they measure? | Tape measure | Manual entry only. No laser-meter or camera measuring in v1. |
| 2 | Unit | **mm, cm or inch** (decided 30 Nov 2026) | A **Show sizes in** drop-down on the design form and page; the person types and reads every size in it (inch as decimals, cm to 0.1, inch to 0.01) and it is remembered in the browser, not per design. Storage stays whole mm (`int`) in the database and API; conversion is only in the form and in the labels (`site-designer/lengthUnit.ts`). **Extended the same day (owner): one choice for the whole app**: Products (form, page) and the Design library (unit types, backdrops, eye height, props) follow it, and the **printed PDF sheets** take `?unit=Mm|Cm|Inch` (footer "Sizes in …"); only the customer's link sheet stays mm; Data import files stay cm. Helper in `shared/length/`; PDF side `LengthUnits` (Application/Design). |
| 3 | Naming | They name the parts whatever they like | Walls, sections and units have **free-text names**; there is no fixed code system |
| 4 | Showcase sizes | Different for every shop | No fixed size list. Settings holds **starting sizes**, and each unit is edited freely. |
| 5 | Who builds the showcases | Mostrar does the **props (models) and the interior design**, not the cabinets | Cabinets and glass appear in 3D as context only and are **not priced**. Props and backdrops are what Mostrar sells. |
| 6 | Unit codes (W/N/C) | Not their own system | Codes are optional; the app suggests W1, N1, C1… and the user can change them |
| 7 | Number of prop types | About 30 to 50; Mostrar will provide the list | A **prop library** of 30–50 items, each linked to a catalogue product |
| 8 | 3D files | Photos for all, 3D files for some | Each prop has an uploaded 3D model **or** a stand-in shape until one is made |
| 9 | Jewellery on props | **No**, props only | No jewellery models are needed |
| 10 | Walk-through | **Whole shop** | A floor plan with every wall and free-standing counter, plus a walk mode |
| 11 | Device and internet | Laptop, iPad and Android tablets, **with internet** | Runs in the browser and needs to be online. No offline mode in v1. |
| 12 | Sharing in the shop | The salesperson can share | Share the quotation and a 3D view link on WhatsApp straight from the shop |
| 13 | AutoCAD export | Decide later | Not in v1. The app makes PDF sheets instead. |
| 14 | Pricing | **Per prop, plus extra charges** that vary from customer to customer | Quotation lines = prop counts × price list rate. Extra charges are picked from a list and edited on each quotation. |

**Follow-up answers (18 Nov 2026)**

| # | Question | Answer | What it means for the build |
|---|---|---|---|
| 15 | Counters in the middle of the shop | **Yes.** They design everything in the CMR sheet: wall units (W), niches (N) and counters (C). | Free-standing counters and islands are part of v1, with their boards and props |
| 16 | Backdrop pricing | It will go into the quotation; the exact method is not fixed yet | Each backdrop has a **pricing method** (per piece, per sq ft or lump sum) and a rate. Both can be edited on the quotation line (§7). |
| 17 | Who makes the 3D props | Their employee or our team, from **photos plus H × L × D** that Mostrar gives for each item | Two routes: the in-app **prop builder** (§5.2) for most items, and a `.glb` upload for detailed models. **Changed 26 Nov 2026:** Mostrar's props exist as Blender models, so every prop is a `.glb` model and the prop builder is dropped (§5.2). |
| 18 | Prop list | Coming later | D.1 starts with sample props; the real list is imported when it arrives |
| 19 | Colours | **We provide a colour palette** for props, backdrops, walls and everything else | A shared **colour and material palette** (§5.5). Every surface in the design picks from it. |
| 20 | Backdrop upload | Salespeople can upload backdrops | Salespeople get "upload backdrop" (§9) |

## 3. How it works (the salesperson's steps)

```mermaid
flowchart LR
  A[Lead / customer] --> B[New shop design]
  B --> C[Floor plan: walls in order]
  C --> D[Openings: doors, entrance, pillars, gaps]
  D --> E[Units: showcases, niches, counters]
  E --> F[Theme and backdrops]
  F --> G[Fill with props]
  G --> H[Show in 3D / walk through]
  H --> I[Make quotation]
  I --> J[Share on WhatsApp]
```

| Step | Screen | What the salesperson does | What the app does |
|---|---|---|---|
| 1 | **New shop design** | Picks the lead or customer and the showroom, checks the floor (it starts as "Ground floor"), and adds site photos | Creates design revision A, linked to the lead |
| 2 | **Floor plan** | Enters the walls **in order around the room**: name, length in mm, height in mm, and the turn to the next wall (90° by default; any angle allowed) | Draws the room outline in 2D from above and shows whether it closes |
| 3 | **Openings** | On each wall, adds doors, the entrance, windows, pillars and gaps (name, mm from the left, width, height, mm from the floor). Examples are "Waiting area" and "Pooja photo". | Blocks those parts of the wall from units |
| 4 | **Units** | Taps **Fill wall** and picks a unit type and width, then edits any unit: name (Vessels, Bridal…), width, height, depth, base height, glass height, shelves. Free-standing counters and islands are dragged onto the floor plan. | Splits the free length into units with pillars between them, and shows any left-over mm |
| 5 | **Theme and backdrops** | Picks a theme for the whole floor (for example "Gold, beige and acrylic"), then changes the backdrop of any single unit | Applies colours and textures in 3D |
| 6 | **Fill with props** | Picks props from the library. **Auto-fill** puts a chosen count per unit or shelf, arranged evenly. Single props can be dragged, removed or swapped. | Keeps a live count of every prop and shows a warning if a prop does not fit the shelf |
| 7 | **Show** | Opens full screen: **3D orbit**, **walk mode** (eye height 1600 mm; joystick on touch, WASD keys on a laptop), and the **wall elevation** and **floor plan** views | Takes snapshots for the design revision |
| 8 | **Make quotation** | Checks the counts, adds extra charges, and sets the discount within their limit | Creates the quotation lines from the counts (see §7) |
| 9 | **Share** | Sends on WhatsApp: the quotation PDF, the design sheet PDF and a **3D view link** | The link is view-only and expires like the PDF link |

The salesperson can save at any step and continue later from the office. Every save is a draft of the current revision.

*Decided 26 Nov 2026 (task D.2):* the walls go all the way round the room, and the **shop front is a wall too** (the Entrance is an opening on it). The angle typed for each wall is the **corner inside the room** to the next wall (90 = normal, 270 = sticks into the room). The plan warns "the room does not close" when the last wall ends **more than 50 mm** from the first corner (a warning only; it still saves). The walls table and the plan sit side by side and the plan redraws as you type. **New revision** copies the walls and openings into the next letter (same number); the older one becomes Superseded and is locked; only the Owner deletes, and only the newest revision. A design starts from the Site designs list or the **Shop designs** tab of a lead or Customer 360; the first design of a New or Contacted lead moves it to Requirement taken.

*Decided 19 Dec 2026 (task F.10, client's question 18 Dec):* **walls stay compulsory.** Every design starts with its walls (Start from a template makes that quick); wall showcases and niches need a wall. Each wall is seen on its own in **Elevation** and all together in **3D** and **Walk**; walls need not close into a room. A wall standing apart from the others is not offered.

*Decided 17 Dec 2026 (task E.5):* **drag and drop on the editor's 2D plan**, finger or mouse. **Wall units slide along their own wall** (not onto another wall): 10 mm steps, pulled within about a fingertip (12 px) to a wall end, an opening's edge or the next unit (past its pillar; before a unit the dragged unit keeps its own pillar). **No overlaps while dragging:** a unit stops at the free spot nearest the finger instead of covering an opening or a unit at its height (a unit hung above a door slides over it); a unit that already overlaps may be dragged anywhere, so it can be pulled clear. **Free-standing counters** move in 10 mm steps, stop against other units (a fast drag ends right against them) and slide along them; the **turn handle** (a gold dot on the last touched counter) turns it in 15° steps, any angle can still be typed. Under the plan a line shows a hint, and while dragging the sizes: wall unit *From left · free on the left · on the right*; counter *X · Y · angle · gap to the nearest unit or wall*. Each drag or turn gives a message with **Undo** (only the place and angle go back). The 3D, Walk and Elevation follow, as they read the same form. Typed values and the old warnings stay as before. Front end only: no API or database change.

*Decided 18 Dec 2026 (task E.10):* **Import a plan by tracing.** A **Plan picture** box on Walls & openings takes a **PDF** (the browser reads it with pdf.js, loaded only then, and asks which page when there are more) or a **JPG/PNG/WebP photo**; either becomes one JPG of at most 3,000 px before upload (one picture per design revision, kept by New revision, file shared). It shows at 50% under the editor's 2D plan only (**Show plan picture** switch, saved), never in 3D, on the design page, on PDF sheets or on the customer's link. **Set scale:** tap both ends of a known length, type it (in the chosen unit). **Trace walls:** tap the corners in order; tapping the first again closes the room (or **Finish here**); taps the other way round are reversed; lengths round to 10 mm, corners within 5° of 90/180/270 snap to it; the picture moves with the room (first corner at the plan's start, wall 1 to the right); replaces the walls with Undo. **Line up with wall 1** (walls typed already): tap where wall 1 starts and ends; the picture turns, moves and takes its scale from wall 1. A new picture on a design with walls is first laid over the room and Line up starts. After the owner's sample photos (18 Dec 2026, `docs/samples/shop-visit-2026-12/plans/`): **Turn 90°** for sideways photos; the scale box also takes **feet-inches** (`15'-1"`); a closed trace **evens out opposite walls** (least squares on the lengths, corners kept) so a photo taken at a slight angle still closes. Elevation sheets are not floor plans: they can be shown but not traced. **Sample plan download** (owner, 18 Dec 2026: show customers an example instead of asking them to follow rules): the Plan picture box links to a static 2-page PDF, `frontend/public/downloads/mostrar-shop-plan-template.pdf`, built by `docs/guides/tools/plan_template.py` (page 1 a sample shop plan with the six things that make a plan traceable, page 2 the shop visit measuring sheet). Rebuild it with that script; it is not made by the API. Saved on `ShopDesign` (`PlanPicture*`: key, type, mm per pixel, x, y, angle, shown; migration `PlanPicture`), uploaded with `PUT /api/site-designs/{id}/plan-picture` after Save. Reading CAD (DXF) is not in this task; no zoom inside the plan yet (Full screen is the big view).

*Decided 17 Dec 2026 (task E.4):* **Start from a template** on Walls & openings draws the whole room from a shape and a size: *Rectangle*, *Shop front* (entrance), *Corridor* (entrance on the short front end), *L-shape* (back-right quarter cut out: half width × half depth) and *U-shape* (middle third of the front in by half the depth); ready sizes or typed width, depth, wall height (start 3,000) and entrance width (start 1,200, centred, full height). Walls already drawn are replaced at once with **Undo**. The box shows a **live picture of the room** being picked (the editor's plan drawing, wall names and lengths, entrance in gold; labels that would cover each other are left out) beside the choices, above them on a phone; each shape button carries a small outline of its shape (owner, 17 Dec 2026: the salesperson must see the room before drawing it). **Fill wall** gets quick buttons *Full showcase wall*, *Niche run* and *Showcases with corner towers* (types found by name: Wall showcase, Niche, Tower; still changeable) and a tick *A tower in each corner* (pillar beside each tower; no tower where an opening takes the corner). Front end only: no API or database change.

*Built 18 Dec 2026 (task F.7):* the **Fill wall** and **Start from a template** boxes show the whole shop in 3D as it will be (template: 3D first, **2D plan** one tap away); nothing changes until the box's button. **Save draft** keeps the editor open (a new design moves to its edit page). Turning the plan picture by 90° waits with the plan-picture import (on hold).

*Decided 26 Nov 2026 (task D.3):* **Fill wall** fills each free stretch between openings on its own, with pillars **only between units** (none at the ends), and shows the **left-over mm**, which the salesperson uses up by widening a unit by hand; filling a wall that has units asks before replacing them. Changing a unit's width or pillar moves the units after it in the same stretch. Units are edited on a **Units tab** beside Walls & openings, with the same live plan. Free-standing units are dragged on the plan (10 mm steps) or typed (x, y, angle); turn buttons step 15°, any angle can be typed. Overlaps, units over an opening and units past the wall end are **warnings only**. Codes: the first letter of the unit type and the next number for that letter (editable). Removing a wall asks first and removes its units. **Boards are allowed on any unit.** Backdrop and finishes per unit come with the theme in D.4.

*Decided 27 Nov 2026 (task D.4):* the views sit in **one card beside the editor** (and on the design page) with a **2D plan | 3D | Elevation** switch and a **Full screen** button, so a change shows at once. The 3D orbit is a **dollhouse**: no ceiling, and the walls between the camera and the room are cut low. Colours are **plain palette colours with the look of their material type** (no palette textures; backdrop pictures are the only images). **All six unit finishes** can be changed per unit (backdrop, cabinet, shelf, pillar, glass tint, board); the shop has floor, ceiling and wall finish and **any single wall may have its own finish**. Picks change the 3D at once and are stored with **Save**, like the walls. A new design starts with the **first theme**; older designs without one use neutral colours. **One wall thickness for the shop, 230 mm** to start. Glass follows a new **Glass in 3D** setting on each unit type (Front for wall showcases and niches, Box on top for counters and islands, All round for towers, None for Other), drawn only where the glass height is above 0. The **elevation** shows one wall at a time, picked from a list. The 3D view **works on phones too** (smaller). The status **Shown to customer** comes with D.6.


*Decided 9 Dec 2026 (UX task):* on a computer or a tablet held sideways the editor page **does not scroll**: the editor card scrolls inside itself (tabs **Shop · Walls & openings · Units · Props** at its top, each wall's header stuck while its units scroll) and the views card stays fixed at full height. On a phone there is one page scroll, with the views stuck at the top (40% of the screen; 35% on phones since F.41) and the tabs under them. Shop details, Look and Floor pattern moved into the **Shop** tab; the prop count moved to the end of the **Props** tab. Removing a wall or a unit, Fill wall and Copy units act at once with **Undo** in the message (no confirm).

*Decided 27 Nov 2026 (task D.5):* props are placed on a unit's **levels**: the deck (top of the base), each shelf and each board. The salesperson **fills one level at a time** with **one prop** (a single piece swapped to another prop is the only exception) and a count; the count starts at the prop's *Default per unit*, else one tidy row across the level, half a piece apart (owner, 21 Dec 2026: newly uploaded props have no default and "the most that fit" packed a shelf solid; `props.ts oneRow`), never more than fit in the level's widest free stretch beside its trays, bases and boards (task F.16: *Room for n beside what is here*; 0 = no room, Fill greyed); the pieces are spread evenly, front row first. Each level's props have their own **body / metal colours** (theme by default) and D.7 counts each colour as its own line. Single pieces are **tapped, dragged, swapped or removed on the wall elevation**; moving one makes that level Manual (each piece's position stored), and "Spread evenly" (before F.52: "Arrange evenly") makes it Auto again. *Same props on…* (task F.17, 21 Dec 2026) copies one unit's props (every level, count, colour, place) to the units ticked or every unit of its type, **replacing** their props, one unit at a time through the E.12 guard: a unit whose copy would stick out is named and left as it was; trays and bases are copied only when *Also copy trays and bases* is ticked; a live 3D picture in the dialog, one message with Undo (`props/copyProps.ts`, `SamePropsDialog`). *Fill empty levels…* (task F.19, 21 Dec 2026) puts **one tidy row** (`oneRow`, on the free gap beside trays, bases and boards as in F.16) of one prop on every empty level (deck, shelf, board row, base top) of the whole design or the picked unit's wall; levels that already have props are left alone. The prop type comes from the unit type's *Fill empty levels with* (Design library → Unit types; blank = **Automatic**: Necklace on levels 250 mm high or more and on Dikko rows, else Earring, then Ring); within the type, the tallest active prop that fits a row. *Choose a prop* (21 Dec 2026, task F.20) is a list window with a small photo per prop: active props that fit the level's height first, grouped by prop type in the master list's order; props too tall last, greyed with their height, and not pickable. Each level goes through the E.12 guard; one that would stick out (or where no prop fits) stays empty and is named. Live 3D picture in the dialog, one message with Undo (`props/fillLevels.ts`, `FillLevelsDialog`). Props that do not fit, are too tall, stand off the level or sit on a level that no longer exists are **warnings only**. The live **Prop count** (prop + colours) is on the Props tab and the design page. On wall showcases the boards stand at the back, so their props stand on the deck in front of the board; on counters the boards lie on the deck and the props stand on them. In 3D every prop + colours is one instanced mesh per model part; a prop without a model is a grey block.

*Decided 27 Nov 2026 (task D.6):* **Walk** is a fourth view in the same card (**2D plan | 3D | Walk | Elevation**, Full screen works for it too): first person at the **eye height** from the Design library's **Walk mode** tab (default 1,600 mm, 1,000–2,000), ceiling on, no cut-down walls. The walk starts **just inside the Entrance looking in** (the room centre facing the first wall when there is none). **Only the walls stop the walker** (units can be walked through, so nobody gets stuck). Touch: a stick bottom left to move, drag elsewhere to look; laptop: W A S D or arrows (left/right arrows turn), mouse drag to look; turn and "back to the start" buttons. **Take snapshot** is offered in 3D and Walk on the **design page** (the saved design, not the editor) and saves *Snapshot N.png* to the revision's **Files** (the attachments, beside the site photos); it needs the Site designs Edit right, so Accounts can look and walk but not take snapshots. **Shown to customer** is set **by hand** (Mark shown to customer, with a confirmation, Edit right) on a Draft; the revision is then **locked** and a New revision is made from it.

*Decided 27 Nov 2026 (task D.7):* **Make quotation** on the design page saves a **Draft quotation** for the design's lead or customer (a lead that became a customer is quoted as the customer) and opens the editor. Props are grouped by catalogue size + body colour + metal colour (a blank colour is the theme's) and the **colours are named in the line text** (palette colours are not linked to the catalogue's Finish / Colour lists); the rate is the price list's. Each backdrop (a unit's own, else the theme's) is **one line**: per piece = units using it, per sq ft = width × (height − base) of those units, lump sum = 1; rate from the library, **GST 18%** to start, both editable. **No extra charges are added by themselves** (the editor's "Add from list…"). The revision becomes **Quoted** (locked); a design has **one quotation** (any later revision opens it). **"Design changed after this quotation"** shows only when the newest revision **counts different lines** (sizes, colours, backdrops, counts; not names or rates). **Update quotation** replaces only the lines counted from the design; typed lines and charges stay and a product keeps its discount %; a Draft is changed in place, a Sent / Approved / Rejected / Expired quotation becomes the next version first (a quotation waiting for discount approval must be approved or turned down first).

*Decided 27 Nov 2026 (task D.9):* sharing goes through the **quotation's own Send on WhatsApp / Email box**: for a quotation made from a design it adds *Design sheet: …* and *See your shop in 3D: …* below the template text (no new template blanks). Both links use the **quotation's link key**, so they open once the quotation is sent, last **until its Valid till** and say "replaced" once it is revised; they show the **design revision on that quotation**. The 3D page (`/view/<key>`) has **3D and Walk only** (no plan, elevation or prop count), the company logo and name, the shop, floor and revision, and "View only · works till …"; no prices, notes or editing. Only the theme, backdrops and props the design uses leave the server. *(The "Design reference" mark on Reference backdrops was removed on 18 Dec 2026 with the Reference option, below.)* Snapshots on the design sheet are left as taken (no mark).

*Changed 25 Dec 2026 (task H.10):* the 3D page is now a full page of its own (`share/SharedDesignPage.tsx`, look in design §5.5a), no longer the design page's card: logo, shop, large 3D view, **Walk**, a gold **Present**, the **Design sheet (PDF)** link, and **Call us** and **WhatsApp** from the company's phone in Settings (`companyPhone` in the answer; blank = no buttons; WhatsApp only when it is an Indian mobile number, with "Hello, I am looking at the 3D design of …"). The revision is no longer shown. A number typed with a 0 in front gets only Call, as it may be a landline. An expired or replaced link names the company and says why; an unknown link names nobody; neither has a phone button, because those answers carry no phone. A lost connection offers **Try again**. Where the browser cannot show 3D the page says so and keeps the design sheet and the phone buttons.

## 4. Records

All sizes are whole **mm** (`int`). Positions on the floor plan are mm from the room's first corner.

**Shop design** (one per floor per enquiry)

| Field | Notes |
|---|---|
| Design no.\* | Numbering series `SD/{SEQ:4}` |
| Lead or Customer\*, Showroom | |
| Floor name\* | Free text, for example "First floor" |
| Salesperson\* | |
| Revision\* | A, B, C… This is the same **Design revision** used by the quotation (spec §5), so an approval works the same way. |
| Theme | From the theme library (§5.4). *Added in D.4, with the shop surfaces and one wall thickness for the shop (starts at 230 mm).* |
| Shop surfaces | Floor, ceiling and wall finish, each picked from the colour palette (§5.5), so the customer sees their own shop |
| Site photos, Notes | |
| Status\* | Draft → Shown to customer → Quoted (and Superseded when a new revision is made). *Task D.2 builds Draft and Superseded; D.6 adds Shown to customer (marked by hand, locks the revision); D.7 adds Quoted (set when a quotation is made from the revision, also locks it). Deleting the only quotation made from a Quoted revision puts it back to Draft (decided 3 Dec 2026). Changes asked and Approved were dropped on 27 Nov 2026: the quotation's Customer approved / rejected and its Design revisions (spec §5) record the customer's answer.* |

**Wall**: name\* (free text), order\*, length\*, height\*, turn to the next wall in degrees (default 90), wall finish (palette; blank = the shop default). *Thickness is one value on the shop design (decided 27 Nov 2026).*

**Opening** (on a wall): type\* (Door, Entrance, Window, Pillar, Gap, Other), name, from-left\*, width\*, from-floor, height.

**Unit** (showcase, niche, counter, island or anything else)

| Field | Notes |
|---|---|
| Name\* | Free text: Vessels, Kolusu, Bridal section… |
| Code | Optional. The app suggests W1 / N1 / C1… |
| Unit type\* | From the Design library. *Decided 17 Dec 2026 (task E.6, owner's sketch):* Mostrar's six main types are the one-tap Add buttons: Shelf showcase (1490 × 2225 × 600), Dikko board showcase (same box, **Dikko rails** every 50 mm across the back; 0 or 20–300 mm), Niches (1200 × 1200 × 450, hung at 900, **openings across × down** 1–6 each, start 2 × 2, 60 mm frame, glass and a spotlight puck in each; flat wall units only; rows are the prop levels), Front counter (2000 × 1050 × 500, 150 glass), Drawer unit (1950 × 900 × 500, base 850, 3 drawers; placed flush behind the last counter, facing the staff), High tower (600 × 2400 × 600). Sizes in cm on the sketch. Older types are switched off (kept for old designs; the Owner switches them on again in the library). *Decided 17 Dec 2026 (task E.7):* a Dikko board's **shelf heights are its rows** (no shelf drawn; props hang in one line against the back on the rails), set as rows + first row + gap between rows or typed one by one (up to 12); the seeded Dikko type starts with 3 rows (150, 500, 850); **Every empty row** fills them with one prop and a count per row, and **All rows** sets one count and spacing on every filled row; each placement keeps an optional **left margin, right margin and gap between props** (0–5,000 mm; blank = even as before; margins typed = first and last prop at the margins; gap typed = group centred), on every level but an L counter's; the quotation counts the same placements, so it follows. Wall sections show wall types and towers, Free-standing shows glass-box types and towers. *Changed 18 Dec 2026 (task F.6):* five switched on, one of each: Wall showcase, Dikko board, Counter, Niche (one opening, 600 × 600 × 450, 900 mm from the floor), Niche case (2 × 2); Drawer unit and High tower start switched off; an older company gets this list once (same-named types reused, the rest switched off). |
| Placement\* | **On a wall** (wall + from-left) **or** **free-standing** (x, y, rotation on the floor plan) |
| Width\*, Height\*, Depth\* | Starting values come from the unit type |
| Base height, Glass height, Shelf heights | The 3D view uses these. Shelf heights are a list measured from the base. |
| Backdrop | From the backdrop library, or the theme default. *Added in D.4 with the theme.* |
| Boards | For units that hold display boards (any unit type, decided in D.3) (like "2 boards x 4 props" on the CMR sheet): number of boards and board size, for example 2 × (572 × 559 mm, the CMR 22.5″ × 22″ board) |
| Finishes | Cabinet, shelf, pillar, glass tint and board finish, each from the palette; blank = the theme. *Added in D.4.* |
| Pillar after | Width of the pillar or gap after this unit (for example 42) |

**Placement** (a prop in a unit)

| Field | Notes |
|---|---|
| Unit\*, Prop\* (catalogue product + variant) | |
| Quantity\* | |
| Arrangement\* | **Auto** (an even grid on a chosen shelf or board) or **Manual** (a stored position for each piece: mm across the unit and to the front; the height is the level's; pieces face the front). *Task D.5: the level is the deck, a shelf or a board.* |
| Finish | Body and metal colours from the palette. The default comes from the theme (Prop body / Prop metal) and can be changed per placement. |
| Spacing | *Task E.7:* left margin, right margin, gap between props (mm, each optional; Auto only). Blank = even. On a Dikko board the level can be a **row** on the rails. |

**Base** (on a unit's deck or a shelf; task E.8a, 17 Dec 2026, shop-visit points 4 and 13)

| Field | Notes |
|---|---|
| Unit\*, On\* | *Task F.36 (23 Dec 2026):* the deck (shelf 0, where a new base starts) or a shelf number, like trays. Everything on the base goes along. A shelf that is taken out: the base is kept, shown as *Shelf 3 (gone)*, and Save waits until it is moved. |
| On base | Blank = it stands on the deck or a shelf; a number = a **sub-base** on that base of the same unit (one level only: not on another sub-base). Removing a base removes its sub-bases. |
| Shape\* | Rectangle, Rounded corners (15% of the shorter side), Round (as deep as it is wide), Oval, Hexagon |
| Width\*, Depth\*, Height\* | 20–3,000 mm across; 10–1,000 mm high (all tiers together) |
| Tiers\*, Step in | 1 = a plain block; 2–5 = stepped, each tier this many mm smaller all round (10–500, starts at 40); the top tier keeps at least 20 mm |
| Colour | Palette (Board colours); blank = the theme's board colour |
| Printed design | A backdrop picture printed on the **top**, the **sides** or **both** (blank = none) |

Rules: bases stand on a **flat deck** (not a stepped or tilted one) or on any flat shelf or niche row, never on a Dikko board's hanging rows (F.36); on a shelf the API checks the same as the screen: height (with sub-bases, trays and props), depth, width, niche dividers and neighbours (`DesignLayout.ShelfProblem`, `TooTallOnShelfBase`); when the deck has no room a new base goes on the first shelf with room; boards, bases, trays and props may share a deck (21 Dec 2026, see the tray rules); up to 20 per unit. Bases are spread evenly across the deck and centred front to back; sub-bases across the top tier of their base, unless moved by hand (E.8c). Six one-tap presets from the reference pictures (counter slab 900 × 350 × 40 rounded, 3-tier round 450 × 90 (with a 50 mm sub-base it fits under the 150 mm glass of the usual 200 × 50 cm front counter), round riser 250 × 60, oval riser 400 × 250 × 50, hexagon riser 300 × 260 × 80, small block 120 × 120 × 100; Add sub-base gives a 120 × 120 × 50 block). Drawn in 3D, Walk, the wall elevation, the shared 3D link, and the wall elevation and prop layout PDFs (as front outlines). Copied to a new revision. **Prices (E.8b, done 18 Dec 2026):** the one-tap buttons come from the **Base types** library (§5.6); each base keeps its base type and its own **price** (starts from the type's, editable on the base, ₹0 to the extra-charge maximum, two decimals). The Prop count lists them (Base count) and Make / Update quotation groups identical bases (type, shape, size, tiers, step, colour (blank = the theme's board colour), print, price) into one Nos line "Base: <type> – <shape> W × D × H mm, n tiers, colour, printed …" at the price; it is part of the design fingerprint, so changing a base shows Design changed. **Props on bases, moved by hand (E.8c, done 18 Dec 2026):** the top tier of every base and sub-base is a level (*Base n* / *Sub-base n*): its box (a round, oval or hexagon top is used as its box), with the room left above it (the deck's room less the heights below); a placement has **On base** (0 = not on a base; then shelf and board are 0). A base keeps an optional **From left** (mm from the left end of the deck, or of its base's top tier; blank = spread evenly); typed in the Bases panel or set by dragging the base on the wall elevation (10 mm steps); a sub-base moves with its base, and props placed by hand on a moved base move with it. **Spread evenly** clears every From left. Removing a base sends its props back to the deck (Auto); a moved base may not run past what it stands on or overlap its neighbour (Nothing may stick out). Prop layout PDF and 3D follow. Migration `PropsOnBases`.

**Nothing may stick out (task E.12, 18 Dec 2026).** After each change in the editor (a box left, a drag let go, a tap) the whole design is checked; a change that brings a new problem is refused, the old values come back and an alert names it. Checked: wall units past their wall, over an opening, taller than the wall or overlapping; counters through a wall or overlapping; props that do not fit their level; bases past the deck or their base, or too tall. Problems an old design already has stay until fixed, but Save refuses while any remain. The check is in the screen only; the server still accepts such designs, so old designs keep opening.

**Tray** (on a unit's deck or a shelf; task E.9, 18 Dec 2026, shop-visit points 7 and 12)

| Field | Notes |
|---|---|
| Unit\*, On\* | The deck (shelf 0), a shelf number, or (21 Dec 2026) the top of base / sub-base n (`OnBase`, shelf 0), like props |
| Count\* | 1–50 identical trays; **Fill** types the most that fit. Laid out like Auto props of the tray's size (rows, front row first) |
| Pads\* | Ring slots, Earring pads or Pendant pads; **rows** (front to back) × **columns** (across), 1–12 each |
| Width\*, Depth\*, Height\* | 50–1,500 mm across; 10–200 mm high |
| Tray colour, Pad colour | Palette (Board / Prop colours); blank = the theme's board / prop body colour |
| Tray type, Price | The Design library tray type it came from (§5.7) and the price of one tray, pads included |

Rules: trays need a flat deck or a shelf, not a Dikko board's rows; up to 20 groups per unit. **Mixed levels and standing trays (shop visits, 21 Dec 2026):** bases, trays, props and counter boards may share one level (counters, L counters, showcases, niches, Dikko decks) as long as their footprints do not overlap; the front end checks it with the E.12 guard (`scene/overlaps.ts`: *A and B overlap: move one…*; on a niche unit a tray or base must sit inside one opening). Each tray group has **Standing** (default false: Flat) and an optional **FromLeftMm** (blank = spread across the level; a number packs the trays side by side from there). Standing trays stand on their front edge against the back panel, leaning back 15° (`DesignLayout.TrayLeanDegrees`): only in units with a back panel (the server refuses Standing on a counter type) and never on a base. **No lids, trays on bases (owner, 21 Dec 2026, after testing on Render):** trays have no lid any more (migration `TraysOnBasesNoLids` drops `HasLid` from tray types and tray groups, so lidded ones became lid-free; *Ring box with lid* left the starting list); a group may lie flat on the top of a base or sub-base (`OnBase`, like props: server refuses a base the unit does not have, a shelf and a base together, and Standing on a base; the screen checks the fit and overlaps on that top; trays on a removed base go back to the deck). A new tray group or base goes into the first free gap; Fill uses the widest free stretch. The 2D plan stays units only. Migration `TraysStandAndMix`. Drawn in 3D (pads instanced), Walk, the shared 3D link, the wall elevation and the PDFs (front outlines). Counted on the Props tab (Tray count), on the design sheet and on **Make quotation**: one Nos line per identical group, e.g. *Tray: Ring tray 4 × 5 – 4 × 5 ring slots, 350 × 250 × 40 mm* at the tray price; the order and job card follow the quotation. Copied to a new revision. Nothing may stick out (E.12) covers trays. **Place and nudge (task F.14, owner 21 Dec 2026; since F.52 Place is for trays only, props have Arrange):** every tray group, and every prop group on a flat level (deck, shelf, base top; not a Dikko row or an L counter's two arms), has **Place** (Left / Centre / Right / Spread; Centre = the middle of the level across and front to back) and **Move** ◀ ▶ ▲ ▼ (10 mm a tap, repeats while held; ▲ = back, ▼ = front). Each step runs the E.12 guard; a refused step is undone with its alert and the hold stops. Trays gained `FromFrontMm` (null = the middle; rows packed going back from there; refused on a standing tray; migration `TrayFromFront` in both projects; `DesignLayout.TrayPlaces` and `trays.ts trayPlaces` agree, so the PDFs match). Props need no new field: Place and the arrows set their *placed by hand* positions; Spread arranges them evenly again. The fit and overlap checks stay in the screen (as F.12); the server checks the numbers. **Dragging in 3D (task F.15, owner 21 Dec 2026):** in the editor's 3D view a press on a tray or a prop (one that Place and the arrows can move) drags its **whole group**, read flat at the height pressed and turned into the unit's own across / front-back mm (`scene/drag.ts toUnitMm`, 10 mm steps). The group walks towards the finger one 10 mm step at a time (`dragTo`: across first, then front to back) through `nudgeTrays` / `shiftPieces` and the E.12 guard (quiet, no alert per step); a refused way stays shut until a step the other way succeeds, so the group stops at the last spot that fits and can slide along what blocks it. It stays on its own level (no dropping onto another level or unit); standing trays move across only. On release one message: *Trays 1 moved* (with *Stopped at the last spot that fits.* when it was blocked) and **Undo**, or *not moved: there is no room that way*. A press anywhere else turns the camera as before; a hand pointer shows over what can be dragged. Not in Walk, on the design page or on the customer's link. No API or database change. Toasts now show above the full-screen view. **Tap to pick (task F.18, owner 21 Dec 2026):** in the editor's 3D view a tap (a press that moves 6 px or less: R3F `delta`) on a unit, or on a tray or prop in it, picks that unit on the **Props** tab (switching to it) and outlines it with a gold box drawn over everything (4 px lines, drei `Edges`, so it is easy to see on a tablet) (only while the Props tab is open). **Look at this unit** (the last 3D button, shown when a unit is picked) turns and zooms the camera to it: a wall unit from its front, a free-standing unit from the side the camera is on (its front may face a wall), from above. Drags (camera, F.15 trays and props) never pick. Not in Walk, the design page or the customer's link. **Small props easier to grab (task F.21, owner 21 Dec 2026):** a finger or pen press that misses lands within about **5 mm on screen (24 points)** of a tray or prop still grabs it (the nearest wins; rays in rings 8, 16 and 24 points round the press, `FINGER_REACH_PX` in `ShopScene.tsx`, the one number to tune on a real tablet); floor and walls now pass a press to this check. A mouse stays exact. Further away the camera turns as before. **One prop or the whole row (task F.22, owner 22 Dec 2026):** a switch *Move: One prop / Whole row* above the editor's 3D view, starting on One prop each time (not in Walk, the design page or the customer's link). One prop moves only the prop pressed (`GroupHit.piece`); besides the E.12 guard each step goes through `overlaps.ts pieceBlocked`, which refuses a new overlap with anything on that surface, the other props of its row included, and going further off its level; what a prop already overlaps does not hold it. Whole row moves as in F.15; trays always move as a group. A yellow outline shows what is being dragged. The row becomes *placed by hand*; Undo gives the old layout back. No API change. **Drag a base (task F.23, owner 22 Dec 2026):** in the editor's 3D view a press on a base slides it left and right in 10 mm steps with its sub-bases, props and trays (`GroupHit.base`; the same `fromLeftOf` / `propsAfterMove` as the Props tab and the Elevation, so only `fromLeftMm` and the props' positions change); a press on a sub-base moves only that along its base's top. Each step goes through `overlaps.ts baseBlocked` (a new overlap on its deck or base top, or going further off it, is refused; what it already overlaps does not hold it) and the E.12 guard. The other bases keep their even spread. A base is grabbed only when pressed itself; a finger near a prop or tray of the same unit grabs that instead; a tap (under 6 points) does not move it. Yellow outline round the base; one message *Base 1 moved* with Undo, which carries the base and what stands on it back. The One prop / Whole row switch does not change it. **Only what is seen (task F.24, owner 22 Dec 2026):** a press, and each ray of the finger's reach, stops at the first solid thing (`firstHit` in `ShopScene.tsx`), so trays, props and bases behind a wall, shelf or cabinet are left alone; see-through materials let it pass. **Trays beside bases on a deep deck (F.26, 22 Dec 2026):** when no stretch of a level is free from front to back, a new tray group (or one moved there with *On*) takes one row at the front, else one at the back (`trayRow`); Fill on a group with a From front fills its own row only. **Remove in 3D (F.25, 22 Dec 2026):** in the editor a tap on a prop, tray group, base or sub-base outlines it in yellow and shows its name with **Remove** (a prop: *Remove row (n)* with Whole row; trays: *Remove one* / *Remove all n*; a base: *Remove with all on it*, its sub-bases, props and trays go along and the other bases keep their places). No question; the message has Undo, which puts back only what was removed. Dikko and L-counter props too. The base's bin on the Props tab still sends its props to the deck. On a finger press a prop wins over the base under it only within 8 px (was 24).

**Extra charge line** (on the quotation, see §7).

## 5. Libraries (Owner; salespeople can add backdrops)

### 5.1 Prop library (30–50 items)
Each prop is a **catalogue product variant** (spec §4) with a 3D part added:

| Field | Notes |
|---|---|
| Product + variant\* | Gives the name, real size and price |
| Real size (H × L × D mm)\* | Given by Mostrar for every item. Every model is scaled to it, so a 300 mm bust is always 300 mm in the shop. |
| Photos\* | Front photo at least; side and back help the person making the model |
| 3D source\* | **Uploaded model** (`.glb`, §5.2). Until it has one, the prop is a grey block of its real size and shows **"Needs 3D model"**. |
| Finish slots | Which parts of the model take a palette finish, for example "body: velvet", "stem: metal", "base: acrylic" |
| Category\* | Necklace, Earring, Jumka, Kada, Bracelet, Bangle, Ring, Chain, Other. Used for auto-fill and for the "product key" on the sheet. |
| Default per unit or board | The suggested count for auto-fill (blank = one tidy row) |

**Who makes the models:** Mostrar's employee or our team, from the photos and H × L × D that Mostrar gives. Mostrar's props are already modelled in Blender: the existing files are converted to `.glb` once (§5.2) and new ones are exported as `.glb`.

Limits for uploaded models: at most **1.5 MB** after compression and about 20,000 triangles. The app checks both and refuses a model that is too big.

### 5.2 3D models (changed 26 Nov 2026: no prop builder)
Mostrar's props already exist as **Blender models** (26 FBX files received on 18 Nov 2026), so the in-app prop builder was dropped. Every prop gets a real model:

- **Existing FBX files** are converted once by our team with Blender and a script (`tools/props`): one `.glb` per size (a file with several sizes holds one object per size), parts named `body` and `metal`, checked against the 1.5 MB and 20,000-triangle limits.
- **New props:** Mostrar's designer exports them from Blender as glTF Binary (`.glb`), one file per size, with the parts named `body` and `metal`.
- **Size:** on upload the app reads the model's own H × L × D. In the design it is scaled evenly to the **catalogue height**; if its length or depth is then more than 10% off the catalogue size, the prop shows a **size warning** (nothing is stretched).
- **Colours:** parts named `body` or `metal` take the palette colour of the theme's "Prop body" / "Prop metal" (or the one the salesperson picks); other parts keep the model's own colour.
- **View 3D** in the prop library shows the model beside the product photo, at its scaled size, with swatches to try the colours.
- **No model yet:** the prop is a **plain grey block** of its real H × L × D (marked "Needs 3D model" in the library). Photos are never placed in the 3D scene.

### 5.3 Backdrop library
Salespeople and the Owner add backdrops by uploading a picture from their device.

| Field | Notes |
|---|---|
| Name\*, Tags | For example "Arch, gold line", "Fluted beige" |
| Image\* | Uploaded JPG, PNG or WebP. The app makes a texture of up to 2048 px. |
| Real size or repeat | Either "stretch to the unit" or "repeat every W × H mm" |
| Colours | Optional palette colours to tint it, so one pattern can be shown in several colourways |
| Pricing method and rate | **Per piece**, **per sq ft** (area worked out from the unit size) or **lump sum**, with a default rate. Both can be changed on the quotation line (§7). |

*Changed 18 Dec 2026 (owner):* the **Source** choice (Own design / Reference (Pinterest)), the **source link** box and the "Design reference" mark on shared links are removed (columns `Source` and `SourceLink` dropped, migration `RemoveBackdropSource`). Every backdrop is just an uploaded picture. The app still never searches or scrapes Pinterest.

### 5.4 Themes
A theme is a **named set of palette picks** for a whole floor (for example "Gold, beige and acrylic"): prop body, prop metal, back panel, board, cabinet, shelf, pillar, glass tint, wall, floor, ceiling, and default backdrop. Each unit, wall or placement can still be changed on its own.

### 5.5 Colour and material palette (we provide it)
One shared palette that **every surface in the design picks from**: props, backdrops, boards, cabinets, walls, floor and ceiling. We set up the first palette, and the Owner can add to it.

| Field | Notes |
|---|---|
| Name\*, Code | For example "Navy velvet", "Champagne gold", "Ivory suede", "Clear acrylic", "Walnut", "Italian marble" |
| Material type\* | Velvet, Suede, Leatherette, Metal, Acrylic, Glass, Wood, Paint, Marble, Fabric, Other. This sets how it looks in 3D (shine, roughness, see-through). |
| Colour\* | Hex colour, shown as a swatch |
| Texture | Optional image for wood grain, marble or fabric weave, with its real repeat size in mm |
| Used for | Which surfaces it may be picked for: Prop, Backdrop, Board, Cabinet, Wall, Floor, Ceiling (one or more) |
| Catalogue finish | Link to the catalogue's Finish and Colour lists (spec §2.7), so a quotation line names the same finish the customer picked |
| Active, Sort order | |

- In the shop, the salesperson picks colours from **swatches**, and the 3D view changes at once.
- The palette is the single source for colours. Free hex picking is not allowed in a design, so every colour can be made in the workshop.
- The first palette is drawn up by us and checked by Mostrar before D.1 is finished (see build plan).

### 5.6 Base types (task E.8b)
Owner-managed list (Design library → Base types, like extra charges): name, kind (base or sub-base), shape, usual width/depth/height, tiers and step, **price of one** (₹, starts at 0), active. Starts with the six presets and a 120 × 120 × 50 Sub-base block. Designs copy the size and price, so changing a type changes no design; a deleted type (soft delete) still names the bases picked from it.

### 5.7 Tray types (task E.9)
Owner-managed list (Design library → Tray types, like base types): name, pads, rows × columns, width/depth/height, **price of one tray with its pads** (₹, starts at 0), active. Starts with Ring tray 4 × 5 (350 × 250 × 40), Earring tray 4 × 3 (300 × 350 × 30) and Pendant tray 2 × 3 (300 × 250 × 30). **[Confirm]** sizes and prices with Mostrar. Designs copy the size and price. The tray and base type boxes show a **live 3D picture** of the one tray or base being typed (owner, 18 Dec 2026: every box that changes the design shows it live).

## 6. The 3D view

| Topic | Rule |
|---|---|
| Library | **Three.js** through **React Three Fiber** and **drei**, inside the React app (`features/site-designer`). No separate desktop software. |
| Scale | 1 scene unit = 1 metre. The database stores mm, and the scene converts. |
| Built shapes | Walls, floor, cabinets, glass, shelves, pillars and the cornice are **generated from the numbers**. Nobody models them by hand. |
| Props | Loaded from the `.glb` library and **instanced**, so 72 busts cost the same as one. Stand-in shapes are used when there is no model. |
| Views | **Floor plan** (2D from above, with dimensions), **Wall elevation** (2D front, with dimensions and section names, like today's AutoCAD sheet), **3D orbit**, **Walk mode** |
| Touch | One finger turns the view, two fingers zoom and pan, and walk mode has an on-screen joystick. Every action also has a button. |
| Speed target | At least 30 frames per second on an iPad from 2021 or later and a mid-range Android tablet, for a shop of 40 units and 1,000 props. Textures are at most 2048 px. Shadows are soft and fixed (no live ray tracing). |
| Snapshots | "Take snapshot" saves a PNG to the design revision. The design sheet uses these snapshots. |
| Arched tops | Task D.10 (29 Nov 2026): each wall-type unit has a **Top shape**: Flat, **Round arch** (half circle across the inside width) or **Shallow arch** (rise = 1/6 of the width). The corners above the curve are filled in the cabinet colour, and a 20 mm **edge trim in the pillar colour** runs along the curve. The arch is lowered when needed so it stays 50 mm above the top shelf and 40 mm below the top of the opening (the top panel, or the canopy above shorter glass). Shown in 3D, Walk, Elevation and every printed front view. The 2D plan stays a rectangle. Counters and islands stay flat. No spotlights. Never priced. |
| More shapes, units on the wall | Task D.11 (2 Dec 2026, owner, after photos of real store walls: arched niches, rounded niches above a counter, a honeycomb): **Shape** adds **Rounded rectangle** (corners 15% of the shorter side), **Pill** and **Circle**, drawn as a front panel in the cabinet colour with the shape cut out of the opening and a 20 mm trim in the pillar colour; and **Hexagon** (flat top and bottom), a real six-sided body with its shelves and levels cut to its width. A wall unit can be hung **On the wall** at **From floor** mm (1–20,000; counters and free-standing units stay on the floor). The overlap warning only counts units that also overlap in height. Unit types carry a starting shape and From floor. Shown in 3D, Walk, Elevation and every printed front view; the 2D plan stays a rectangle. No fluted wall (reversed in D.18, 3 Dec 2026: fluted or panelled stretch per wall). Never priced. |
| Shared 3D link | Opens a view-only page (orbit and walk, no editing, no prices) for the link's validity period |
| Not in v1 | Jewellery on props, AR (camera), AutoCAD/DXF export, offline use |

**As built (F.27 to F.31, 23 Dec 2026):**
- **Unsaved copy:** `designDraft.ts` keeps the form in the browser's own storage (`mostrar.design-draft.<user>.<design>`) half a second after a change and drops it on save. On this device only; rows the server no longer knows come back as new.
- **Units in 3D:** a tap on a unit chooses it (yellow box, bar with Turn, Duplicate, Remove); only the chosen unit drags. `useUnitMoves.ts` holds the one set of rules for the 2D plan and 3D: 10 mm steps, stops at other units, counters stop at walls, wall units are pulled to ends, openings and neighbours (60 mm in 3D). Not in Walk, the design page or the customer's link.
- **Bases:** the bin on the Props tab sends what stood on the base to the deck; Remove in 3D takes it along. Both on purpose.
- **Shadows:** one light with a room-sized shadow picture (2048 px); units and props throw shadows, glass, walls and the ceiling do not. They are drawn again only when the shop changes (`shadows.ts`), so turning the view costs the same as before. The fill light was lowered so they show; colours look slightly less bright than before.
- **When Save does not simply work (F.32, after a second review):** a 409 opens *This design was saved meanwhile* (Save mine = the same changes on the newer version; Use the newer one). A locked revision shows `LockedRevision.tsx`, which carries the kept changes to a new revision or to the newer one. A failed plan picture upload no longer counts as "not saved". A failed background refresh never closes an open editor. Each open editor keeps its own copy (F.33).
- **Undo by code (F.32):** `unitByCode.ts` finds the unit again after others were added or removed; when it is gone, Undo does nothing.
- **After a third review (F.33):**
  - *Opened lines (F.34):* name and bin keep a line of their own (`.itemTop`), the boxes start below; a line held open by a mistake stays open once a box in it is changed (`onEdit`).
  - *Mistakes (F.35):* while walls or units have messages, every change re-checks them, not only typing (`recheck`). A line with a mistake cannot be closed until it is right.
  - *Taps:* a press has to slide more than 6 px (`DRAG_SLOP_PX`) before anything moves: 2D plan, turn handle, elevation and 3D. On the plan only the finger that took hold drags.
  - *Undo:* `wallNow` finds a wall again by id, else name; `putBackOnUnits` serves Same props on… and Fill empty levels. What is gone is named in a message.
  - *Stick-out check:* counts problems by kind, not by text, so a problem the design already has may change size (290 mm over, then 100 mm over); a new one is refused. Save still refuses while anything sticks out.
  - *Row:* the units after a widened one move when its box is left, before the check (`moveRow`).
  - *Save:* `showProblem` names the wall or unit, opens the tab, unit and line, and brings the wrong box or the notice into view. An Undo tapped while the save is on its way stays as an unsaved change. Save gives up after 60 s.
  - *Never twice:* a new design carries a `clientKey` (kept in the unsaved copy too); the API answers the same key with the design it already made (`ShopDesigns.ClientKey`). Limit: two requests at the very same moment.
  - *Session:* only a refusal from the server ends it; no answer, 429 or 5xx during the renewal does not (`renewSession`, whole app).
- **Drags (F.32):** a counter cannot leave a closed room, or cross a wall of an open one, by dragging (typing X and Y still can). A second finger cancels a 3D drag and zooms. The first change after a save is checked for sticking out too. The base bin on the Props tab has Undo.
- **Bases on shelves (F.36):** `ShopBase.Shelf` (0 = deck; a sub-base has 0 and follows its base; migration `BasesOnShelves`). Props and trays on a base keep `OnBase`, so they follow by themselves; props placed by hand are shifted (`propsAfterMove`).
  - `baseOnShelf` (`scene/overlaps.ts`) finds the place on the new level: as it is, spread, then the free gaps (in a niche, the middle of a free opening). `newBaseAt` does the same for a new base, `spreadBases` for Spread evenly, level by level.
  - The stick-out check lets a removed **shelf** through and says what to move (`shelfGone`); this also holds for trays and props standing on it. A removed board, or shelf heights it cannot read, are refused.
  - Shelves are numbers, not names: taking out a middle shelf moves what stood above down one number, as for trays; only the highest number becomes *(gone)*.
- **Up and down in 3D (F.37):**
  - *Units:* `useUnitMoves` `liftStart` / `lift` / `liftEnd` round one press (`Nudge`), so a hold is one Undo. 10 mm a step; after 10 steps 10–50 mm by the clock (about 250 mm a second). Stops flush at units, openings, wall top and floor; 0 = On the wall off. Every wall type; not glass Box or free units. The pillar stays on the floor in 3D, elevation and PDF.
  - *Things:* `props/nextLevel.ts`: decks and shelves only (a base top is never the target), past levels that are too low or full, with `baseOnShelf`, `trayOnLevel` and the props' own fit. One prop joins the same props there, a whole row stays its own row.
  - *Undo* (`levelBack`) puts back only the thing, whatever else changed; refused when its old place or shelf is gone.
  - *Ids:* `addPiece` never copies the row's id, and `withKnownIds` sends a repeated id as new. Before, one prop dragged to another shelf or swapped on the elevation overwrote the rest of its row at the next Save.
  - *Phone:* the bar of the chosen thing is under the picture (`data-under-picture`; `Workspace` makes room) and messages come at the top.
- **First view:** `roomView` in `geometry.ts` fits the whole room to the shape of the picture.

## 7. From design to quotation (pricing)

Pricing is **per prop, plus extra charges**.

1. **Make quotation** groups every placement by product + variant + finish and counts it. Example: "UVI Neck bust, H 300, beige: 192 Nos".
2. Each group becomes a quotation line with the price list rate (spec §5). The salesperson's discount limit still applies.
3. Bases and sub-bases become lines too (task E.8b, §4): one Nos line per identical group, at the base's price. Trays too (task E.9): one Nos line per identical group, pads priced in the tray.
4. Backdrops become lines too, using their **pricing method** (per piece, per sq ft from the unit's backdrop area, or lump sum) and rate. The method and rate can be changed on the line.
5. **Extra charges** are added from a list in Settings, for example Design charge, Transport, Installation, Packing or Site visit. Each has a default amount or %, a GST rate and an HSN/SAC code. **The amount is edited on each quotation**, because it varies by customer.
6. The quotation keeps a link to the **design revision**. If the design changes after the quotation was made, the quotation shows "Design changed after this quotation" with a **Update quotation** button. That button counts the design lines again (a sent quotation becomes the next version first; see the D.7 decisions in §3). Since F.47 (24 Dec 2026) it keeps what was typed on base, tray and backdrop lines with the same text, and names the lines it could not match (spec §5). **Customer approved** on the quotation also counts for this revision (a line in its Activity), and deleting a newer revision keeps a quoted one locked.
7. Cabinets, glass and lighting are drawn for context only and are **never** priced (answer 5).

## 8. Printed sheets (PDF)

These are made by the app and replace today's AutoCAD drawings. They use the same design as the other printed documents (design system §6).

| Sheet | Contents | Replaces |
|---|---|---|
| **Wall elevation** | One strip per wall: the units drawn to scale with mm dimensions (unit widths, pillars, heights, base and glass, arched tops with their trim), section names above, openings marked, and "Entrance" arrows | `today-wall-elevation-cmr.pdf` |
| **Prop layout** | Each unit drawn from the front with its props, its code, and a label such as "Necklace bust x 48" or "2 boards x 4 props"; the theme name; and a **product key** (category → units). A floor-plan page is included for the whole shop. | `today-prop-layout-cmr.pdf` |
| **Design sheet** (customer copy) | Cover with the shop name, floor, revision and date; 3D snapshots; the floor plan; totals by prop. **No cost.** | (new) |

Built in task D.8 (owner's answers, 27 Nov 2026): **Print** on the design page offers the three sheets as PDFs of that revision. Props are **simple outlines at their real size** (no pictures; since task J.8, 28 Dec 2026, the design sheet's **props table** shows each prop's product photo, about 12 mm, left of its name; bases, trays and props without a photo print without one). The prop layout is a **floor-plan page, then one row of units per wall and one row of counters and islands**, with the product key at the end (consecutive codes joined, C12–C28). Wall elevation and prop layout are **A3 landscape**; the design sheet is **A4 portrait** with **every snapshot of the revision**, newest first (up to 12). All strips of a sheet share one scale. Neighbouring units with the same name share one section bracket. A label reads "Necklace bust x 18" per prop (up to three lines), or "NECKLACE · 2 boards x 4 props" when every prop is on the boards.

## 9. Who can do what

| Action | Owner | Salesperson | Accounts |
|---|---|---|---|
| Create and edit shop designs | All | **Own** leads and customers | — |
| Show, walk through, take snapshots | Yes | Yes | View only |
| Make quotation from a design | Yes | Yes (own discount limit) | — |
| Share on WhatsApp | Yes | Yes | — |
| Add backdrops | Yes | **Yes** | — |
| Prop library, palette, themes, unit types, extra charges list | Full | View | — |

## 10. Settings added (Settings → Site designer)

*Decided 25 Nov 2026 (task D.1):* these live on one **Design library** page (Sales menu) instead of Settings. Starting rows: our first palette (Mostrar checks it), 6 unit types with sizes from the CMR sheets (the Owner checks them), 5 extra charges at ₹0 with GST 18%, 9 prop types (a Settings list). A prop's real size is the catalogue size's L × W × H (not typed again). Backdrops are uploaded only (no "paste a link and the app downloads it"); the Pinterest page link is kept as text. Not built: palette textures and backdrop tinting (later, if needed); link validity comes with D.9; the eye height is the Design library's **Walk mode** tab (task D.6).

- **Unit types:** name, starting width, height, depth, base height, glass height, shelf heights, colour in the floor plan, where the glass goes in 3D (Front, Box on top, All round, None; added in D.4).
- **Colour and material palette** (§5.5), **Themes** (§5.4), **Prop library** with 3D models (§5.1–5.2), **Backdrop library** (§5.3).
- **Extra charges list:** name, default amount or %, GST rate, HSN/SAC.
- ~~Shared 3D link validity~~: no setting (decided 27 Nov 2026, task D.9): the link works as long as the quotation's PDF link.
- **Walk mode eye height** (default 1600 mm).

## 11. Still to get from Mostrar
1. **Prop list** (coming later): the 30–50 props with **H × L × D mm** and photos for each, plus any existing 3D files.
2. **Backdrop pricing:** the default method (per piece, per sq ft or lump sum) and rates. Until then each backdrop line is priced by hand on the quotation.
3. **Who builds the props:** Mostrar's designer makes new props in Blender and exports `.glb` (§5.2); we converted the first FBX files.
4. **Palette check:** Mostrar reviews the first colour and material palette we draw up.

## 12. How we will check it (acceptance)
1. Re-enter the **CMR Vizianagaram first floor** from the two reference PDFs: right wall A (18,760 mm), left wall B, back wall C, the entrance, the waiting area, niches N4–N8 and counters C12–C38 with their boards.
2. The app's **wall elevation sheet** shows the same section names and widths as `today-wall-elevation-cmr.pdf`.
3. The app's **prop layout sheet** shows the same counts as `today-prop-layout-cmr.pdf`, for example W5 = 72 necklace busts and C29 = 2 boards × 20 props.
4. **Make quotation** turns those counts into lines and adds extra charges. The total checks by hand.
5. On an iPad, walk mode runs smoothly through the whole floor.
6. The shared 3D link opens on a phone without a login and stops working after it expires.

## 13. Not possible yet (task D.13, 3 Dec 2026)

Found while filling the Design library with 30 new unit types and building the sample **Concept floor** (SD/0008). This is a list for choosing future tasks. **None of it is built.** "How often" is a guess about real jewellery stores. "Size" is the change in the app: **S** = a day or less, **M** = a few days, **L** = a week or more.

| # | What it is | How often stores use it | Size |
|---|---|---|---|
| 1 | **Round or curved counters and displays** (a true round table, hexagon or oval island). Today a shape only shows on a **wall** unit; a free-standing unit stays a rectangle in the plan and 3D | Common in premium stores | M-L (new footprint in plan, 3D, overlap check, PDFs) |
| 2 | **L-shaped and corner counters** (two arms, one unit) | Common | M |
| 3 | **Sloped or stepped displays** (tiered risers, tilted trays, step plinths) | Very common | M |
| 4 | **Mirrors** (mirror back panel, mirrored sides, mirror strips) | Very common | S-M (a new "mirror" finish; real reflections would be L) |
| 5 | **Lit shelves and LED strips** | Very common | S to draw a glowing strip; L for real light and shadow |
| 6 | **Drawers and cupboards under a counter** (front lines, counts) | Very common | S-M |
| 7 | **Rotating towers and turntables** | Rare | S to draw (animation only), little value for the quotation |
| 8 | **Ceiling features** (false ceiling, cove light, pendant lights, chandeliers) | Common | M-L |
| 9 | **Floor patterns** (inlay, borders, two tile colours) | Fairly common | M |
| 10 | **Fluted or panelled walls** (decided "No fluted wall" in D.11) | Fairly common | M |
| 11 | **More than one floor** (mezzanine, stairs) in one design | Occasional | L |
| 12 | **Counters at an angle that fit a slanted wall** (non-90° corners exist, but units do not follow the angle) | Occasional | M |

**Planned (3 Dec 2026, owner):** items 4, 5, 6 → task **D.14**; 3 → **D.15**; 1 → **D.16**; 2 → **D.17**; 8 and 10 → **D.18**; 9 and 12 → **D.19** (docs/04-build-plan.md). Items 7 (rotating towers) and 11 (more than one floor) are left out for now.

**Built in D.14 (3 Dec 2026), items 4, 5, 6:** each unit type and each unit has **Drawers** (0–6, only on a base of 150 mm or more: front lines and handles on the base), **Lit shelves** (a warm glowing strip along the front of each shelf and under the top of the opening; drawn only, no real light) and **Mirror back** (a shiny silver back panel in place of the backdrop, not a true reflection; counters and towers have no back panel, so never mirrored). The unit type gives the starting values; a new revision copies them. They show in 3D, Walk, Elevation, the live unit picture and the wall elevation PDF; the 2D plan and quotations do not change (cabinets stay unpriced). Mirrored sides and mirror strips (part of item 4) are not built.

**Built in D.15 (3 Dec 2026), item 3:** each unit type and each unit has a **Deck**: *Flat*, *Tilted* (a tray rising to the back) or *Stepped* (2–4 even steps rising to the back, the front step already one step up), with **Back raised by** 20–600 mm (starts at 60 mm; must stay below the unit's top). Props stand upright at the surface height under them; Auto puts one row on each step; the free height for the deck is measured above its highest point. Boards on a tilted counter tilt with it; a stepped deck takes no boards; a hexagon's deck is always flat. Shown in 3D, Walk, Elevation, the live unit picture and the wall elevation and prop layout PDFs (`DesignLayout.RiseAt` = `props.ts riseAt`). The 2D plan, prop counts and quotations do not change.

**Built in D.16 (3 Dec 2026), item 1:** a **free-standing counter** (unit type glass *Box on top* or *All round*) has a **Shape** seen from above: *Rectangle*, *Round* (Width = diameter, the depth follows), *Oval* or *Hexagon* (points left and right). The unit type gives the starting shape; a counter against a wall stays a rectangle (`DesignLayout.SavedShape` = `geometry.ts savedShape`). The true outline shows in the 2D plan, 3D, Walk, the live unit picture, the overlap check (a 72-point outline; touching does not count, overlapping by more than about 2 mm does) and the floor plan on the design sheet PDF. Props stand in the largest rectangle inside the outline (`OutlineBox` = `outlineBox`), so rows do not shorten towards a curved edge. These shapes always have a flat deck and no drawers; lit shelves are not drawn on them. Front views (prop layout PDF) are unchanged. Prop counts and quotations do not change.

**Built in D.17 (3 Dec 2026), item 2:** a **free-standing counter** can be one **L-shape** unit: arm 1 runs the Width along the front, arm 2 the Depth on the **Corner on** side (Left / Right; turning cannot mirror an L), each arm with its own depth (**Arm 1 depth**, **Arm 2 depth**: 150 mm to 10 m, start 600 mm, each narrower than the other arm's length). The unit type gives the starting arms; a counter against a wall or a wall-type unit stays a rectangle; a new revision copies them. The L shows in the 2D plan (label in the corner square), 3D, Walk, the live unit picture and the floor plan PDF; the overlap check tests each arm. The deck and shelves are one level covering both arms (`DesignLayout.LArms` = `geometry.ts lArms`): Fill shares the pieces between the arms by how many fit in each (`DesignLayout.Arrange` = `props.ts arrange`), props on arm 2 face its outer side, boards lie across arm 1. Flat deck, no drawers, no drawn lit shelves; the prop layout PDF front view shows arm 1 only. Prop counts and quotations do not change (one unit). Migration `UnitLShape`.

**Built in D.18 (3 Dec 2026), items 8 and 10 (reverses the D.11 "No fluted wall" decision, owner 3 Dec 2026):** the design has a **false ceiling** (a band all round the room, *Drop* 50–1,500 mm below the ceiling = the tallest wall, 0 = none; *Band width* 150–5,000 mm, start 600), a **cove light** (a glowing strip along the band's inner edge; needs the false ceiling) and up to 40 **pendant lights** at plan points (X/Y in mm like free units; one shape: cord, brass dome, glowing bulb; *Pendants hang* 100–3,000 mm, start 800). Each wall has **Fluted or panelled** over one stretch (*From left*, *Width*, flute or panel width 20–3,000 mm, starts 50 / 600), full height up to the false ceiling, in the wall's finish; the columns are as near the chosen width as fit, panels about twice as tall as wide (`DesignLayout.PanelGrid` = `geometry.ts panelGrid`). Shown in 3D (the band is hidden along walls cut low in the dollhouse view), Walk, the shared link, the wall elevation PDF (band, cove line, flutes or panels) and the 2D plan and floor plan PDF (pendant rings). Not priced; a new revision copies them. A false ceiling over only one area, chandeliers, more pendant shapes and more than one stretch per wall are not built. Migration `CeilingAndPanels`.

**Built in D.19 (3 Dec 2026), items 9 and 12 (owner's answers: all recommended):** the design has a **floor pattern**: *Tile size* (two-colour checks, 200–2,000 mm, 0 = plain), *Border width* (a band along the walls, 50–3,000 mm, 0 = none) and *Centre inlay* (a circle in the middle of the plan, 300–10,000 mm wide, 0 = none), all in one **Second floor colour** from the palette (needed when any is set; the first colour is the shop's floor). The border is the room's outline moved in (`DesignLayout.InsetOutline` = `plan.ts insetOutline`). Shown in 3D, Walk and the shared link; the 2D plan (outlines) and the floor plan PDF (shaded) show the border and inlay, not the checks. Not priced; a new revision copies it. Migration `FloorPatterns`. **Slanted walls:** units on a wall already follow that wall at any angle; what clashed was the corner. **Fill wall** now stops short of a corner where its units would overlap units already on the wall meeting it there (any corner angle, 90° included; the first wall filled runs into the corner; the gap counts as left-over; saved units never move) (`units.ts cornerClearance`). Units cut at an angle to fit a corner, other inlay shapes and a pattern over only part of the floor are not built.

**Changed in D.20 (4 Dec 2026, owner):** the **false ceiling, cove light and pendant lights from D.18 are taken out** (card, 3D, Walk, shared link, 2D plan, PDFs; migration `DropCeilingFeatures` drops their columns, so old designs lose them). Fluted / panelled walls stay and now run the full wall height. **Lights inside units:** the D.14 **Lit shelves** tick now also gives the unit one real warm light (a point light halfway up the opening behind the glass on wall units, under the lid on counters and towers; `geometry.ts unitLight`), so the props on its shelves light up in 3D, Walk, the shared link and the live unit picture. At most **16** lit units cast light per design (wall units in wall order, then free units; `MAX_UNIT_LIGHTS`), so an iPad keeps its speed; the rest keep only the glow strips. One fixed warm white, no shadows, no new setting, the room light unchanged; Elevation, PDFs and quotation unchanged.

**Changed in D.21 (4 Dec 2026, owner):** a **Top spotlight** tick on each wall-type unit (and as a starting value on the unit type; counters, islands and towers never have one): one lamp in the middle of the top of the opening (of the hole on a circle, pill or rounded rectangle; of the hexagon), halfway between the back panel and the glass, shining down to the deck. Drawn in 3D, Walk, the shared link and the live unit picture as a small glowing disc, a scallop-shaped pool on the back panel and a faint see-through cone (`geometry.ts unitSpot`, `ShopScene TopSpot`), plus one real warm spotlight (same colour as Lit shelves, no shadows). Each spotlight takes one of the same **16** lights as Lit shelves (per unit: lit shelves first, then the spotlight; wall units in wall order); past 16 the lamp, pool and cone still show without real light. One lamp per unit, not priced, copied on a new revision; Elevation and PDFs unchanged. Migration `UnitTopSpotlight` in both projects (existing units and types start off).

**Changed in D.22 (4 Dec 2026, owner):** faster unit editing, front end only. **Duplicate** beside the pencil copies a unit (sizes, finishes, lights, props; new code, saved ids cleared): on a wall it goes straight after the unit when free, else into the first gap on that wall that fits it at its height (`units.ts duplicateAt`), else a "No room" message; other units never move. A free-standing copy goes 500 mm to the right (changed in F.4, below). **Copy units from** another wall replaces this wall's units (asks first) with copies at the same From left; units past the end, over an opening or inside the corner clearance of D.19 are left out and listed (`copyOnto`). **Tapping a unit on the 2D plan** opens its unit box from any tab (a drag of more than 6 px is not a tap). The **wall being worked on** (last touched in the Units or Walls tab, or tapped on the plan) is drawn with a wide gold band and an underlined name on the editor's plan only (not in PDFs).

**Changed in F.39 (23 Dec 2026, owner's answers all recommended), front end only:**
- **Real finishes** (changes the D.4 decision "plain palette colours, no palette textures"): `design-library/finish.ts` draws marble veins, wood grain and cloth nap in the shader by world size, tinted by the palette colour. No picture files. Used by the shop, props and the library previews.
- **Ceiling lights** in Walk, Present and the customer's link: a 1.5 m grid (`lampSpots` in `scene/walk.ts`), at least 500 mm from the walls, with soft arcs of light on the walls. **For the picture only:** never stored, quoted or printed, and a note says so in Present and on the customer's link. (D.20 took out the designed ceiling features; these are not those.)
- **Floor shine** (`FloorShine.tsx`) by floor material; it switches itself off below 24 fps. Tone mapping is Neutral, so palette colours stay true.
- **Present** on the design page and the customer's link: straight camera shots with a fade between them (`scene/tour.ts`): in at the entrance, then along each wall with units from about 3 m, never through a unit, counter or wall. Touch or a walking key takes over.
- A design with units **opens on 3D**.

**Changed in F.40 (23 Dec 2026, owner's answers all recommended), front end only:** a new design without typing or dead ends.
- **Floor** starts as *Ground floor* on a new design (`toValues`); saved designs, revisions and kept copies keep theirs.
- **Draw walls** opens the Units tab and the 3D view (`DesignViews show3d`), with one line that says the next step until units, then props, are there.
- **Props tab:** the levels first, then one *Bases and trays* row (`<details>`, the F.5 pattern). It names what is in it, starts open when the unit has any, and opens for a tap in 3D or a mistake.
- **New props can be seen:** `props/newPropColour.ts` compares the theme's prop colour with the back panel (or the board the props are on). Below a contrast of 2, a **new** row (Fill, Fill empty levels) starts in the palette's prop colour that stands out most, the same material first. Rows already there, copies and moved props keep their colour; no theme = plain colours as before. Limit: behind a backdrop picture or a mirror the colour is not known, so the theme's stays.
- **Design page header:** `designActions.ts` picks the main button (phone) or two (wider); the rest is under **More**. Delete is only ever in More.
- **Design library → Props:** ✕ has **Undo**. The file is fetched before the removal and sent back through the normal upload (same Edit right and checks); a model added meanwhile is not overwritten.

**Changed in F.42 (23 Dec 2026), front end only:** small points left from earlier tasks.
- **Messages stay above the 3D camera buttons** in the editor and in full screen (`Toast.module.css`, `data-camera-buttons`).
- **The open line follows its own row** (`followItem` in `props/openItem.ts`) when rows come or go, Undo included, and closes when its row is gone: never the next line. Opening a line when no unit was picked picks the unit shown.
- **The 3D buttons stay on their unit** when another unit is removed (`pick` in `pickedUnit.ts`).
- **Undo of an older height step** takes back that unit's later ones too; tapping one of those then says it was already put back. (Drag and turn Undos still go back to their own step only.)
- A tap in 3D scrolls the list once; a refused change keeps the keyboard's place; on a phone the tapped unit's row stays clear of the grown picture; every line the server refuses opens.

**Changed in F.41 (23 Dec 2026, owner's answers all recommended), front end only:** no dead ends after *Fill empty levels*.
- **A new base makes its own room** (`props/makeRoom.ts`): a free place first, on any level; else it goes where it fits beside bases and trays, and only the props under it stand on top of it, as many as fit. The rest of a row keeps its places and its id; the part that goes up gets a new id (two rows with one id would be saved as one). One message with both counts and **Undo**. The same for sub-bases. The result is checked with `newIssues`, so the stick-out guard never refuses it. **Trays push nothing off:** no room = a message and no change.
- **The bin of a base** (`clearBase`) does the reverse: what stood on it goes down beside what is there, as many as fit (from a sub-base to its base first), the rest comes off, with counts and **Undo**. Before, it was refused when the deck had no room.
- A unit just added is the chosen one.
- **One owner of the chosen unit:** the page's `picked` (`pickedUnit.ts` follows it by saved id, then code). `ShopScene` keeps its own choice only on that unit (`scene/choice.ts`), and drops it when rows of that kind come or go, so a button never acts on the next row. A unit picked in a list is chosen whole, and is not draggable until it is tapped in 3D.
- **Colours that show:** `newBoardColour` and `newPadColour` do for new bases, trays and pads what F.40 did for props; props put on a base are compared with that base.
- **The boxes start at the top** on another tab or unit; not when a line was tapped in 3D, while typing, or when Save jumps to a mistake.
- Search in *Choose a prop*, no ₹0.00 for a thing without a price, the 3D background follows a light/dark switch, Undo messages 12 seconds.

**Changed in F.5 (18 Dec 2026, owner):** the unit box shows only **Name** and **Width** (diameter or arm 1 length for counters) up front; every other field sits under a closed **More options** row (a `<details>` row, 44 px tap height, opens by itself when a field there has an error). On **Done** (or closing the box), number boxes left empty are filled from the unit type (`fillBlanks` in `siteDesignSchema.ts`; width and position keep their own error); the live 3D picture uses the same fill while a box is empty. Front end only.

**Changed in F.4 (18 Dec 2026, owner):** a **tap on a unit on the 2D plan** shows **Edit** and **Duplicate** just above it (below it near the top edge, kept inside the plan); Edit opens the unit box as the tap used to, Duplicate copies it in one tap. The plan and the Units list use the same code (`duplicateUnit.ts`). A free-standing copy now goes touching it on its right, else left, back or front, along its angle (`units.ts besideSpots`), at the first spot that brings no new stick-out problem (task E.12's check); none → "No room beside …" and nothing added. Each copy's message has **Undo** (removes the copy). The copy becomes the tapped unit, so repeated taps make a row. Bases and props (Elevation only) have no Duplicate yet.

**Changed in F.44 (23 Dec 2026, owner's screenshot):** **+ Counter** (any free-standing unit) looks for a free spot before it adds the unit (`units.ts freeSpot`). Before, it always used the average of the wall corners, which in an L-shape is the inner corner, so the stick-out check (task E.12) took the counter away again; in a U-shape it could stand outside the shop. Order: beside the last unit of the same type (right, then left, at its angle), else the free spot nearest the middle (100 mm steps), else the same turned 90°, else *No room for a new Counter* and nothing is added. A drawer unit still goes behind the last counter when that is free and inside the shop. While the walls do not close yet, the unit stands on the room side. **Duplicate** no longer puts a copy outside the shop (`inShop`). Doors and walking space are not looked at. Front end only.

**Changed in F.49 (24 Dec 2026, owner: all recommended):** free spots and speed, front end only. **On a wall**, a new unit and a copy go right after the last unit (the original), else to the free spot nearest to it (`units.ts freeOnWall`): clear of openings, units and their pillars, units of other walls, counters, and the walls themselves at a sharp corner; none = *No room on A for a new …* and nothing is added. `units.ts wallBlocks` gives the parts of a wall where a unit of that depth and height would hit something off that wall (exact, from the shapes; replaces `cornerClearance` and `duplicateAt`). **Fill wall** and **Copy units from** use it too, so a counter close to the wall leaves out only the units it blocks (before, the stick-out check refused them all); a corner tower is left out when units would fit between it and its corner. **Duplicate** of a counter: its four sides, else the nearest free spot (`freeSpot`); a copy with a problem of its own is refused with the reason. **Swap for** a bigger prop lowers the count to what fits (`props.ts swapRow`), one message with Undo, never raised; props placed by hand are spread evenly, beside what else is on the level, when the new ones do not fit in the old places; no room at all = refused as before. **Speed:** the stick-out check works the problems out once per kept change; a palette colour keeps its identity, so models are not painted anew at every redraw; the customer's link starts loading the 3D part at once (also on an expired link, about 320 KB). **Not done:** drawing only when something changes (`frameloop`), until tried on a real iPad; swapping one single prop on the elevation may still overlap its neighbours.

**Changed in F.52 (24 Dec 2026, owner: all recommended): patterns.** Front end only, no migration, no price or API change. **Arrange row** on a tapped prop in 3D and **Arrange…** on a prop row open `props/ArrangeDialog.tsx`. The maths is in `props/patterns.ts`, whole mm: `freeAreas` finds the free rectangles of a level (clear of bases, trays, other props, niche dividers; one row per step or rail), `arrangeRow` lays all rows of the same length and width on the level out as one pattern, closer together first, and says how many fit; `arrangeLevels` puts a pattern on every filled level of the given units only where every prop fits, each with its own count; `alignRow` tidies a flat level's row as it stands. Patterns store ordinary piece positions, so the elevation, sheets, quotation, customer link and new revisions need nothing new, and old designs do not change. Unlike moves by hand, patterns also check niche dividers, steps and the props of the row against each other. The **Place** chips stay for trays only; the typed margins of a prop row are under **More options**; *Arrange evenly* is now *Spread evenly*. The box's picture shows one level alone, or the whole unit when more levels change.

**Changed in F.53 (24 Dec 2026, owner: all recommended): anyone can design.** Front end only, no migration, no price or API change. Four people were played first (a child, one who reads little, a salesperson on an iPad, a customer): 18 to 23 taps to a furnished shop, and stops at buttons without pictures, a dead tap on a wall, *No room* beside a visible gap and lists of names. **Make my shop** (`easy/EasyShopDialog.tsx`) does it in three taps. The shop is made by the plain function `easy/easyShop.ts`: room from the template code, or the drawn walls (*My room*); each free stretch gets equal units stretched to the corners (`fillEven`, never under 300 mm); the wall with an entrance stays free; counters are tried with 900 mm, then 700 mm of passage, shorter before fewer; props in three looks. Its test runs all shapes, sizes, doors and unit types through the same check as Save. The tile drawings (`easy/pictures.tsx`) come from the same numbers as the 3D, so a new unit type has its picture at once. **Undo and Redo** (`useDesignHistory.ts`): the form as text, one step per settled change (400 ms; typing is one step), 30 steps, not the plan picture; a refill after Save is no step. **Unit buttons** have pictures, make a narrower unit in a small gap and are grey when nothing fits. **A bare wall tapped in 3D** opens Units at that wall; the camera goes round to a wall seen from its back, also after units are added, filled or copied there. **Theme** and the Props tab's **Swap for** are chosen by picture; a prop tapped for an empty level stands there at once. The Elevation's *Swap this one for* is still a list.

**Changed in F.52b (24 Dec 2026, owner: all recommended): see where it lands.** Front end only, no migration, no price or API change. It replaces the step-by-step walk of the 3D drags (F.15, F.22, F.23, F.30); the 2D plan and the Elevation work as before. All maths is in the plain file `scene/landing.ts`: a **mover** (`thingMover` for a prop, row, trays or base; `unitMover` for a unit) knows the thing's box, what it may line up with, why a spot is refused and how the unit looks with the thing there; `startMove` turns finger and arrows into landings. **The design is not touched during a drag;** it is written and checked once, on release. Green always agrees with that check, because `stickOut.ts judgeOf` runs the same problems over the design with the thing put there (known problems of the other units are remembered, so it stays quick). Over red the green copy waits at the last spot that fits on the finger's way, slid as near to the finger as it goes. So a thing may now pass its neighbour when there is room behind it. **Snap:** 10 screen px, at least 10 and at most 30 mm, never more than a quarter of the thing, and never onto something. **Cancelled** (second finger, or the device takes the touch away): nothing is written. If the unit changed meanwhile: *It has changed since.* **Drawing:** what is on its way lives in `scene/moving.ts`, outside the page's state, so only the copy and the words are drawn again; no shadows for the copy. **Arrows** (`scene/MovePad.tsx`): 10 mm a tap, a hold repeats, directions as seen on the screen and fixed during the hold; beside the thing on wide pictures, in the strip on phones; messages of taps in a row replace each other (`toast` `instead`). The arrow held first owns the move; a second finger on another arrow does nothing. **Something that already overlaps** one thing may be pulled apart, but not pushed onto another, and a unit already past its wall never goes further past. **Undo** of a later move brings the message of the one before back (`instead` in the Toast).

