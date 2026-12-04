# What Mostrar Pack expects, and what the app does today

| | |
|---|---|
| Date | 3 Dec 2026 |
| Type | Review only. No code was changed. |
| Checked against | The code in `backend/` and `frontend/`, the user manual, role handbooks and process guides in `docs/guides`, HANDOFF.md. Not clicked through in a browser for this review. |
| Marks | **Have** = built and in the user manual. **Partly** = built, but something a Mostrar person would expect is missing, or it has not been proven with real data. **Missing** = not in the app. |

**In one line:** the day-to-day flow from enquiry to payment is all there, and the Site designer goes beyond what was asked. The real risks before go-live are **GST compliance on the road (e-way bill, e-invoice)**, **opening balances and real data**, **backups that depend on someone remembering**, and **things Mostrar has still not sent us**.

---

## 1. The Owner

| What the Owner expects | Mark | Where it is, or what is missing |
|---|---|---|
| See the whole business on one screen: sales, orders, money owed, late jobs | Have | Dashboard (manual ch. 30), cards follow each person's rights |
| Know who owes money and how late | Have | Outstanding with ageing (ch. 28), Outstanding report |
| Know which orders are late without phoning anyone | Have | Production board Late badge, Delay report, Delivery-at-risk alert |
| Approve big discounts and big purchases | Have | Discount approval (ch. 16), PO approval above a limit (ch. 24) |
| Decide who sees what (salespeople don't see cost) | Have | Roles & permissions grid, See cost, data scope |
| Know if a job made money | Partly | Order profitability report counts **materials only**; labour, overheads and fitting costs are not included |
| See who changed what | Have | Settings → Audit log (task 5.8, 4 Dec 2026); before that only our Super Admin could open it |
| Data is safe and backed up every day | Partly | Plesk Backup Manager daily + weekly copy to USB, set by hand. Nothing in the app warns if a backup was missed. The live database already went down once (2–3 Dec) and needed Whois.com support. The App_Data keys must be backed up too or the saved connection cannot be read |
| Change prices, terms, messages, stages without a developer | Have | Settings (ch. 3), bulk price update |
| Two companies (Mostrar Pack and Regalo Pack) | Missing / unknown | One company per install today. Still an open question to Mostrar (brief §10.1) |
| Branches (Thrissur, Calicut) with their own stock | Partly | Branches and per-branch numbering exist; stock is **one store**, not per branch. Waiting on Mostrar's answer (brief §10.2) |
| Easy to learn for new staff | Have | User manual, 3 role handbooks, 10 process guides, all with screenshots and Word copies |
| Works on the Owner's phone | Have | Every page at 375 px; board and follow-ups built phone-first |

## 2. The Salesperson (visiting a jewellery shop)

| What the Salesperson expects | Mark | Where it is, or what is missing |
|---|---|---|
| Add an enquiry in seconds, warned about a duplicate mobile | Have | Leads short form (ch. 12) |
| Reminders of who to call today | Have | My follow-ups (ch. 13) + bell alert; Call and WhatsApp buttons |
| Website enquiries arrive as leads by themselves | Partly | The ERP side is built (Settings → Website). Not tested end to end from the live website form (role test, 30 Nov) |
| Measure the shop and show a 3D design on the spot | Have | Site designer (ch. 17–18): plan, 3D, Walk, elevations, many shapes |
| It keeps working in a shop with weak mobile signal | Missing | No offline mode (left out of v1, brief §5.2). Weak 4G in a shop means no saving |
| 3D runs smoothly on a tablet | Partly | Not proven on an iPad. A big design (SD/0006, ~2,400 props) ran at 12–15 fps on the PC |
| A professional quotation PDF with logo, GST, terms, signature | Have | Quotation PDF (ch. 16), signature at the end (task 5.6). **Still not matched to Mostrar's own quotation layout**: they never sent a sample |
| Send the quotation on WhatsApp | Have | `wa.me` link with message and PDF link. The salesperson still taps Send in WhatsApp (no WhatsApp Business API) |
| Send by email | Partly | Opens the salesperson's own mail app. The app sends no email itself (no mail server) |
| Customer can approve the quote from the link | Missing | The link is view-only. The salesperson records "Customer approved" by hand |
| Revise a quote and keep the history | Have | Versions v1, v2…; design revisions Rev A, B… |
| Undo a mistake cleanly | Have | Deleting the only quotation of a design revision puts the design back to Draft (commit c937f5e, 3 Dec 2026; live after the D.14–D.19 upload) |
| See only my own customers | Have | Data scope Own |
| Forgot my password | Partly | "Ask your Owner"; no reset by email or OTP |

## 3. Accounts

| What Accounts expects | Mark | Where it is, or what is missing |
|---|---|---|
| Correct GST invoice: CGST+SGST in Tamil Nadu, IGST outside, HSN summary, amount in words | Have | One GST calculator for quotes, orders, invoices (ch. 27); tested |
| UPI QR and bank details on the invoice | Have | Invoice PDF shows the UPI QR and printed bank account. **Mostrar's real bank account and UPI ID are not entered yet** |
| Original / Duplicate / Triplicate copies | Have | Invoice print |
| **E-way bill number** on the invoice/challan for goods over ₹50,000 | Missing | No e-way bill field or JSON. Mostrar ships high-value displays to Kerala and elsewhere, so this is almost certainly needed |
| **E-invoice (IRN + QR)** if turnover is above ₹5 crore | Missing | Not built; brief §7.5 says "only if their turnover requires it", still **[Confirm]** |
| Advances, part payments, credit notes, refunds | Have | Receipts, allocation, customer credit, credit notes, Mark refunded (ch. 20, 28) |
| Payment reminders | Have | WhatsApp reminder per customer, Payment overdue alert |
| A customer statement (ledger) to send to a shop | Missing | Outstanding shows open invoices, but there is no statement-of-account PDF for a date range |
| Credit limit per customer, warn before a new order | Missing | Left out on purpose (task 1.4); only payment terms (30 days) |
| GSTR-1 figures | Have | Sales register, B2B/B2C and HSN summaries (ch. 33) |
| Purchase GST (input credit) for GSTR-3B | Partly | Supplier bills are stored, but there is no purchase-GST report; the purchase register is built from POs, not bills |
| Purchase returns / debit notes | Missing | Rejected goods are noted on the GRN only |
| TDS on supplier payments | Missing | Not in the app or the Tally file |
| Tally: sales, receipts and credit notes go across | Partly | Tally XML export built (ch. 31). **Never tried in Mostrar's Tally.** Supplier bills, payments and expenses are not included. The same period exported twice doubles the vouchers |
| Old dues and open orders brought in at go-live | Missing | Data import covers customers, products, materials and opening stock only; open orders and opening outstanding are "ask us" |
| Bank reconciliation | Missing | Not in scope (Tally does this) |

## 4. Workshop / production staff

| What the workshop expects | Mark | Where it is, or what is missing |
|---|---|---|
| A clear job card with sizes and quantities, no prices | Have | A4 "Workshop copy · no prices" with the 3D snapshot (ch. 21) |
| Know which job is next and what is late | Have | Production board with Late badges (ch. 22) |
| Update the stage from a phone on the floor | Partly | Board works on a phone, but **only for users with a login**. Workshop staff have no role of their own; the Owner moves jobs (decided: only the Owner handles production) |
| Name of who is working on a job | Partly | One "assigned to" user per job card; workers without a login cannot be named except in notes |
| Take material from stock against the job | Have | Issue / return on the job card (ch. 26) |
| Know when stock runs low | Have | Low stock alert and report |
| QC before packing | Have | QC stage pass/rework, fixed checklist on the print |
| Tamil on the job card | Missing | English only (brief §10.7 still open) |

## 5. The customers (jewellery shops)

| What the shop expects | Mark | Where it is, or what is missing |
|---|---|---|
| A quotation that looks like a serious company made it | Have | Branded PDF, logo, terms, signature (layout not yet checked against Mostrar's own) |
| See their shop in 3D before paying | Have | Shared 3D link, no login, no prices, expires (task D.9) |
| A design sheet they can print | Have | Customer design sheet PDF (no cost) |
| A correct GST invoice they can claim input credit on | Partly | Correct GST math; e-way bill / e-invoice gaps above can block their claim or stop the truck |
| Know when the order ships and who brings it | Have | Dispatch WhatsApp message with vehicle and LR number (ch. 32) |
| Installation done and signed off | Have | Installation visit with photos and sign-off |
| A statement of what they owe | Missing | See Accounts: no statement PDF |
| Pay by UPI from the invoice | Have | UPI QR on the invoice (once Mostrar's UPI ID is entered) |

## 6. Things everyone takes for granted

| Expectation | Mark | Note |
|---|---|---|
| The app is up when we need it | Partly | Shared Plesk hosting; one database outage already (2–3 Dec). No uptime check or alert |
| Sign-in is safe | Have | Lockout after 5 tries, HttpOnly cookies, rights checked on the server. No two-step sign-in |
| Numbers never repeat or skip by accident | Have | Numbering service, tested with 50 saves at once |
| Nothing is lost when deleted | Have | Soft delete and audit trail |
| Works on phone, tablet and laptop, light and dark | Have | Design quality bar on every screen |
| Real data in the app on day one | Missing | Waiting on Mostrar: customer list, price list, open orders, outstanding, prop list |
| WhatsApp everywhere | Partly | Click-to-send links on quotes, POs, dispatch, reminders. No automatic messages |

---

## 7. Top 10 gaps, ranked by harm to Mostrar

| # | Gap | Why it matters | Size | Need Mostrar first? |
|---|---|---|---|---|
| 1 | **Real data not loaded**: customers, price list, open orders, opening outstanding, Mostrar's own quotation/invoice layout, bank and UPI details | Without it the app cannot go live; Accounts would chase old dues from paper. Opening outstanding and open orders have no import yet | M (import of the two sheets) | **Yes**: the sheets and samples |
| 2 | **E-way bill** number (and ideally the JSON for the portal) on invoice and challan | Any consignment over ₹50,000 moving without one can be stopped and fined. Most Mostrar orders are over that | S (number field on challan/invoice) to M (JSON export) | Yes: do they make e-way bills today, and how |
| 3 | **Backups and uptime proven**, not just set | One outage already. If the Plesk backup or the App_Data keys copy is missed, all data can be lost. Do one real restore test on the live hosting; add a daily /health check | S | No (only that someone owns the USB copy) |
| 4 | **Tally import tried by their accountant** | If the file does not go in, Accounts types every invoice twice and stops trusting the app | S (fixes after the trial) | **Yes**: the accountant's time and Tally version |
| 5 | **E-invoice (IRN)** | Mandatory above ₹5 crore turnover; an invoice without IRN is not valid for the buyer's input credit | M–L | **Yes**: their turnover |
| 6 | *Not needed now (owner, 4 Dec 2026)* **Customer statement PDF** (ledger for a date range, opening + invoices + receipts + credit notes) | Jewellers ask for it before paying; Accounts would otherwise make it in Excel | S–M | No |
| 7 | **Purchase GST report** from supplier bills (+ purchase returns/debit notes later) | Accounts needs input credit for GSTR-3B; today it must come from Tally or paper | M | Yes: do they file from Tally anyway |
| 8 | **iPad speed and weak signal at the shop** | The Site designer is the selling point; a stuttering 3D or a lost save in front of a jeweller hurts the sale. Test on Mostrar's real tablet; at least warn and keep unsaved changes on the device | S (test) to L (offline) | Yes: which tablet they use |
| 9 | **One company or two** (Mostrar Pack and Regalo Pack) | If they have two GSTINs, invoices from the wrong company are wrong tax documents | S if one; L if two in one install | **Yes** (brief §10.1) |
| 10 | ~~**Owner can't see the audit log**~~ *Done: task 5.8, 4 Dec 2026* | Every "who changed this?" question becomes a call to us | S | No |

Next after these: credit limit warning, labour cost in profitability, Tamil prints, email sending, customer "approve" button on the link, workshop logins.

---

## 8. Doubts asked before this review (answers taken: all recommended)

| Doubt | Answer used |
|---|---|
| Scope | Whole app, including the website enquiry link |
| What "Have" means | Built **and** in the user manual |
| Live browser check | No, code and guides only (review, low token use) |
| How to rank gaps | By business harm to Mostrar (money, GST, lost sales, data loss) |
