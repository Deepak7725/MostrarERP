# Live walk-through on mostrar.sabareeza.com (1 Dec 2026)

Done on the live site through the screens, with three real role sign-ins: **Nizam (Owner)**, **Priya Sales (Salesperson)**, **Arun Accounts (Accounts)**. All test records say "TEST DATA" in their notes. Test mobiles are 90000xxxxx, test emails end in `.test`.

## What was set up (Owner)
- 42 products / 62 sizes from the client's Excel item list (Settings → Import), photos for all 42 (15 real, 27 from the Excel).
- Users: Priya Sales (Salesperson), Arun Accounts (Accounts).
- Design library: 4 themes (Heritage Gold & Ivory, Modern White & Brass, Midnight Luxe, Temple Maroon & Antique Gold); 16 props covering all 9 prop types (Necklace, Earring, Jumka, Kada, Bracelet, Bangle, Ring, Chain, Other); 12 client 3D models uploaded.

## The clients
| Client | Scenario | Design | Quote | Order | Result |
|---|---|---|---|---|---|
| Sri Swarna Mahal, Coimbatore (LD/0001 → CU/0001) | Happy path, paid in full | SD/0001 Heritage, 9×7 m, 19 units (niche, wall showcase, island), 322 props | QT/0001 ₹2,16,082 (CGST+SGST) | SO/0001 | Advance ₹1,00,000 → job card → QC pass → DC/0001 delivered → installed → INV/0001 → paid → **Closed** |
| Kalyani Gold House, Chennai (LD/0002 → CU/0003) | Revised quote, 12% discount needs Owner approval, part payments | SD/0002 Modern White & Brass, counters + showcases + island, 114 props | QT/0002 v1 ₹79,320 → v2 12% off ₹71,854 (Pending approval → Owner approved) | SO/0003 | Advance ₹20,000 → INV/0003 → part payment ₹25,000 → **₹26,854 outstanding**; installation Planned (no photo yet) |
| Navrang Diamonds, Bengaluru (LD/0003 → CU/0002) | Inter-state IGST, QC rework, damaged goods credit note | SD/0003 Midnight Luxe, towers + showcases + island, 182 props | QT/0003 ₹1,14,318 (IGST) | SO/0002 | Advance ₹50,000 → QC **Rework** → pass → DC/0002 (VRL) → installed → INV/0002 → **CN/0001 ₹3,316** → paid |
| Ruby Arcade, Madurai (LD/0004 → CU/0004) | Design revision B, cancelled after advance | SD/0004 Rev A → **Rev B** (Jumka/Chain/Other props, clash fixed), "Other" unit type | QT/0004 ₹34,291 | SO/0004 | Advance ₹15,000 → **Cancelled**, receipt RC/0004 "To be refunded" |
| Pearl Bay Jewels, Kochi (LD/0005) | Lost lead | — | — | — | **Lost: Chose another supplier** |

Role checks: Priya sees "You don't have access" on Settings → Users; her 12% discount went to the Owner; Arun sees only Make invoice / Receive payment on orders.

## Findings (to fix or decide)
1. **Fixed today — .glb uploads failed (500).** The hosting refuses files named `.glb`. Models are now stored as `.bin` (one line in `DesignLibraryService.UploadModelAsync`); deployed as a new `Mostrar.Infrastructure.dll`.
2. **Company GSTIN is empty**, yet invoices could be raised. Fill it in (Settings → Company) before real invoices; consider blocking Raise until it is set.
3. **No company bank account** in Settings, so Bank transfer / UPI / Card / Cheque receipts cannot be saved; only Cash works. Owner to add bank accounts.
4. **Advance % is 0** (Settings → Workflow), so production can start with no advance. Set it if Mostrar takes advances.
5. Quotation from a design prices only the **props**, not the showcases/niches/islands (cabinets). Confirm this is intended.
6. Cancelled order still shows "Balance on order ₹19,291"; and there is no step to record the refund actually paid (receipt stays "To be refunded"). Collections on the dashboard include that ₹15,000.
7. Dashboard "Sales this month" does not take off the credit note (₹2,810).
8. Job card does not pre-fill components from the order lines.
9. "Assigned to" on leads lists Arun (Accounts) as a possible salesperson.
10. "Convert to order" on a lead's quotation says "Turn the lead into a customer first" but offers no button to do it.
11. Fill-wall dialog ignores the unit type picked beside the wall (always starts at Wall showcase); Fill wall on the shop front made a corner clash (shown in red — good).
12. Data from my import: product categories are now doubled (old "Necklace bust", "Earring stand"… plus new "Necks and busts", "Earring stands", "Boxes", "Pads", "Hooks"). Move products to one set and switch the other off. Test prices on all products say "Test price, update before use".
13. SAC codes for charges were typed on each invoice (998391 design, 996511 transport, 998540 packing, 998739 installation) — accountant to confirm; consider saving them on the charge list.

## Decisions on the open items (owner, 2 Dec 2026)
| Item | Decision |
|---|---|
| 3 Bank account | Keep the rule (non-cash receipts need a bank account). The Owner adds Mostrar's real account(s) and UPI ID in Settings → Company once Mostrar gives them. No code. |
| 4 Advance % | Mostrar's business rule: ask them; the setting stays 0 until they answer, then the Owner sets it in Settings → Workflow. |
| 5 Cabinets in the quotation | Intended. Mostrar makes the props and the interior design, not the cabinets (docs/06 answer 5), so cabinets stay drawn and unpriced. Closed. |
| 12 Doubled categories | Done on the live site: the 8 older names (Necklace bust, Counter set part, Ring/bangle tray, Earring stand, Specialty stand, Box/packaging, Window display, Other; none used) switched off; the import's names stay (Necks and busts, Earring stands, Boxes, Pads, Hooks). |
| 13 SAC on charges | Build task 5.7: a quotation charge row carries the HSN/SAC from the Design library's charges list through to the order and invoice. The accountant confirms the 4 codes once in that list. |

## Live numbers used up
Invoices INV/0001–0003, credit note CN/0001, receipts RC/0001–0007, orders SO/0001–0004, quotations QT/0001–0004, challans DC/0001–0003, job cards JC/0001–0003. Before go-live, either reset the database (new setup) or cancel/keep these knowingly.
