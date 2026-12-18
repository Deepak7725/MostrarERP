# Live role test, 18 Dec 2026 (mostrar.sabareeza.com)

Tested on the live site in the built-in browser, as a real user in each role. Every test record starts with **RT18** and nothing was deleted.
Screens: mostrar.sabareeza.com. API: **apimostrar.sabareeza.com** (the real one).

## Status of the test

| Part | Status |
|---|---|
| Props (Owner): real props, 3D models, photos | **Done** |
| Salesperson: lead → follow-up → design → quotation → ask approval | **Done** |
| Owner: approve discount, mark sent | **Done** |
| Owner: bases and props on a counter | **Done** (saved in SD/0018) |
| Owner: order → job card → production → dispatch | **Done** (the order was made through the API because of B1) |
| Accounts: invoice → payment → outstanding → credit note | **Done** |
| QA: phone 375, tablet 768, dark mode, wrong inputs, refusals | Done (all three roles' refusals; phone check of the production board) |

## Blockers, by user

| # | Blocker | Owner | Salesperson | Accounts |
|---|---|:-:|:-:|:-:|
| B1 | **A quotation made on a lead can't become an order.** After the lead is turned into a customer, "Convert to order" still says "This quotation is still on a lead" and sends you to convert the lead again, which is already Won. The API would accept the order, but the screen blocks it: `QuotationPage.tsx:283` only looks at the quotation's own customer field. Every design-first sale goes through this. | ✗ | ✗ | |
| B2 | **No bank account is set up on live.** Payments by UPI, bank transfer, card or cheque need "Bank account", and the list is empty, so only cash can be recorded. Owner setup in Settings → Company; no code change. | | | ✗ |
| B3 | **A plan PDF can't be imported** ("This file could not be read"). The PDF reader file `pdf.worker…mjs` is refused by IIS because `deploy/web.static.config` has no `.mjs` type. Plan **photos** work. | | ✗ | |
| — | *Fixed during the test:* (1) The 18 Dec screens were built for the old API address (mostrarapi), so photos and backdrops gave 404 and design saves failed. You rebuilt them for apimostrar, copied the files, and switched off mostrarapi. **The docs (installation guide, HANDOFF, CLAUDE.md) still name mostrarapi.** (2) No PDF could be made (500). The server had the **32-bit** QuestPDF files (`questpdf_skia.dll` 7.0 MB, `questpdf_qpdf.dll` 4.6 MB) instead of the 64-bit ones (7.78 MB and 4.23 MB). You uploaded the right ones and every PDF works now, with item photos in the quotation PDF. (3) The API was off for about 10 minutes during that upload. | | | |

## Must fix (Owner and Accounts)

- **Money received on an order after its invoice is raised gets stuck.** The order's "Receive payment" made RC/0008 (₹30,000) as an advance. Advances are used only at the moment an invoice is raised (`InvoiceService.cs:244`), so this one is set against nothing. It also doesn't show as customer credit, and Outstanding shows RT18 owing ₹30,000 too much. Fix: once an order has a raised invoice, take payment against the invoice, or set free advances against open invoices.
- **Invoices from designs can't be raised until HSN codes are typed** on every base, tray and backdrop line ("Every line needs an HSN/SAC code"). Give base, tray and backdrop types an HSN in the library so the lines bring it.
- **Showcases are not on the quotation.** Cabinets, glass and lighting are never priced from a design (decided 27 Nov). Please confirm this is still what you want; the quotation only lists props, bases, trays and backdrops.

## Must fix (design and catalogue)

1. **Copy and paste units in the 2D plan** *(owner's request)*. Today copying is only a button in the Units list ("copy" per unit, "Copy units from"). Wanted: select a unit in the 2D plan, then Copy / Paste (Ctrl+C / Ctrl+V and a button on touch) and place the copy beside it.
2. **The unit box asks for too much** *(owner's request)*. About 17 number boxes are compulsory (width, height, depth, base height, glass height, pillar, from left, X, Y, angle, boards, drawers, steps, rise, two arm depths, rail gap). Emptying any of them blocks the save with "Enter the …". Wanted: only **name and width** up front, everything else filled from the unit type, an empty box means "use the type's value", and the rest goes under "More options".
3. **Live has none of the six main unit types from E.6** (no "Dikko board showcase"). Only new companies get them. Live needs them added (or a one-time import).
4. **Prices are ₹0** for every base, sub-base, tray and backdrop in the library, and for the new props (MP-047 PENTA NECK, MP-048, MP-049). Quotations from designs then show ₹0 lines. The owner enters the prices; no code change.
5. **No live 3D in the Fill wall and Start-from-a-template boxes** (owner's rule: every box that changes the design shows live 3D). The template box shows a 2D drawing only.
6. **Save draft closes the editor** each time, so a designer has to reopen it after every save.
7. **After "Turn 90°" the plan picture doesn't line up with the traced walls.**
8. **Prop model failed:** "EARRING SQ 5_5 – H711mm" is a flat grey panel (2 KB, 8 triangles), not the box. A new model file is needed. Its height in the name (711) is a typo; I entered 71 mm.
9. **29 products have no photo** (MP-012, 013, 014, 016, 018, 019, 020, 021, 022, 023, 024, 025, 026, 027, 030, 035, 036, 037, 038, 039, 040, 041, 042, 044, 045, 046, 047, 048, 049). HALF LADY.jpeg matches no product. The unnamed photos were too alike to guess, except prop-photo-05 (HEART EARRING STAND).
10. **Check designs saved this morning through the old API**: they may have lost bases, trays and plan pictures (E.8–E.10).

## Nice to have

- Red "Not changed: it would stick out" messages never close by themselves and follow the user to the next page.
- Opening the edit link of a design that already has a quotation says "superseded by a newer revision". The real reason is that it was quoted; the design page itself explains this correctly.
- No warning for impossible sizes: Fill wall accepted 50 mm units ("88 units"), a template shop 300 mm wide (walls of 150 mm), and a Dikko rail gap of 10 mm (minimum 20).
- 24 props show "Size check": the 3D model's footprint differs from the stored size (stored values left as they were). MP-021 "4×4 N EARRING PAD" has the size label 6×6. SULTHAN GOLDEN STAND is labelled "31 cm" but its model is 200 mm.
- Dispatch is only reachable from the order's Dispatch tab ("New challan"). When the order is Ready, a "Dispatch" button at the top would be easier to find.
- The quotation's Email button opens the user's own mail app (a mailto link), so nothing is sent from the server. This was not pressed in the test.
- Speed: each page shows the logo loader for 2–5 s, and "API: Connecting" for a few seconds. A big 3D prop (JUMANA 48 cm) took about 10 s to appear.

## What works well (checked)

- **Props:** 39 props, 37 with 3D models, all opening in View 3D at the right size. Heights come from the file names (23 products changed) and photos are set as main photos.
- **Lead and follow-up:** wrong mobile number, wrong email and past dates are all caught with clear messages.
- **Design (SD/0017):**
  - Plan photo: Turn 90°, Set scale (feet and inches accepted, "abc" refused), Trace walls (4 walls close).
  - Units: Fill wall, unit drag with Undo, Dikko rails shown in the live 3D, rows.
  - Bases: a 3-tier round base with a sub-base on a deck, a real prop on each (the World Cup on the base, pendant boxes on the sub-base).
  - Trays: 8 ring trays filled the deck by themselves.
  - Dikko board: "Every empty row" put 18 PENTA NECKs on 3 rows.
  - Saved and checked through the API.
- **Bases on counters (SD/0018, counter C1):**
  - A counter slab fits on the counter, and a sub-base goes on the slab.
  - Ring boxes went on the slab (room shown: 140), pendant boxes on the sub-base, and earring pads on the deck.
  - A 3-tier round that doesn't fit is refused with a clear message: "The bases need 1200 mm across; the deck has 1188 mm".
  - The counter's glass box is 148 mm high inside, so only low props fit there, which is correct.
  - Saved in SD/0018 (version 4).
- **Room template:** 5 shapes and ready sizes; it warns before replacing walls and offers Undo. Saved as SD/0018.
- **Quotation QT/0010 from the design:** 9 lines (props, bases, tray, backdrop) with photos on screen, and IGST for Andhra Pradesh is correct. A discount of 150% is refused ("Enter 0 to 100"). A 25% discount goes to the Owner for approval and can't be sent before it is approved. The Owner approved it and marked it as sent.
- **Owner:**
  - The customer approval is recorded.
  - Turning the lead into a customer works. A wrong GSTIN check digit and a missing address are both caught. The lead became CU/0007.
  - Order SO/0006 → job card JC/0005, filled in from the order, with a PDF.
  - On the phone, the production board moved the card through all 7 stages, with a confirmation box each time and a QC pass box. The job card became Packed and the order Ready.
  - Challan DC/0005: the details were filled in already, and a wrong driver phone number was refused. It was dispatched and the order became Dispatched. The challan PDF works.
- **Accounts:**
  - Arun sees only Make invoice and Receive payment on the order.
  - Invoice INV/0005 was raised for ₹55,935 (IGST) and its PDF works.
  - Taking more than the order total is refused with a clear message.
  - ₹10,000 cash against the invoice made it Part paid.
  - Credit note CN/0002 for 2 busts is ₹3,629 (25% discount and 18% IGST worked out correctly), and its PDF works. Crediting 30 busts was refused ("Only 27 is left to credit back"). The balance went to ₹42,306.
  - Arun can't add leads, approve discounts, change designs or products, or open Users and Roles. He sees cost prices, as his role allows.
- **Permissions (Salesperson):**
  - The Salesperson can't approve her own discount (refused by the API).
  - She can't open Users, Roles or the Company settings (she sees "You don't have access to this page").
  - She never sees cost prices.
- **Screens:**
  - At 375 px (phone) no page scrolls sideways.
  - Tablet width (768 px) and dark mode look right.

## Proposed tasks (for the build plan, after your OK)

| Task | What | Size |
|---|---|---|
| F.1 | **Done 18 Dec 2026 (not yet uploaded).** A quotation on a converted lead becomes an order (B1). Also link the lead's quotations and designs to the new customer | Small |
| F.2 | **Done 18 Dec 2026 (not yet uploaded).** Add the `.mjs` type to `deploy/web.static.config` (B3) and upload web.config. Add to the upload steps: use only the 64-bit QuestPDF files and check their sizes | Small |
| F.9 | **Done 18 Dec 2026 (not yet uploaded).** Payments taken on an order after its invoice is raised go against the invoice; HSN codes on base, tray and backdrop types | Medium |
| F.3 | Correct the API address in the docs (apimostrar) | Small |
| F.4 | Copy and paste units in the 2D plan (owner) | Medium |
| F.5 | Simple unit box: name and width only, the rest from the type, "More options" (owner) | Medium |
| F.6 | Add the E.6 main unit types to live (one-time) | Small |
| F.7 | Live 3D in the Fill wall and template boxes; Save draft keeps the editor open; plan picture lines up after Turn 90° | Medium |
| F.8 | Small polish: messages close by themselves, the right reason on locked designs, warnings for impossible sizes | Small |
| Owner (no code) | Bank account in Settings → Company (B2); prices for bases, trays, backdrops and new props; photos for 29 products; a new EARRING SQ model | — |

## RT18 records (kept, not deleted)

- Lead LD/0012 "RT18 CMR Jewellers Vizianagaram" and its follow-up.
- Designs SD/0017 Rev A (Quoted) and SD/0018 Rev A (Draft).
- Quotation QT/0010 (Converted, 25% discount approved), customer CU/0007.
- Order SO/0006 (Dispatched), job card JC/0005 (Done), challan DC/0005 (Dispatched).
- Invoice INV/0005 (Part paid), receipts RC/0008 (₹30,000 order advance, stuck) and the ₹10,000 receipt against INV/0005, credit note CN/0002.
- Props and products (real data, stay on live): MP-047 PENTA NECK, MP-048 and MP-049 BEEDING ER PAD, 23 new props, 37 models, and 15 photos.
