# Mostrar ERP: Go-live pack (sign-off, training, switch-over)

| | |
|---|---|
| Who this is for | Mostrar's Owner, and our team, for the move from the Excel sheets to the ERP |
| What is in it | 1. The sign-off checklist · 2. Training sheets for Owner, Salesperson and Accounts · 3. The switch-over plan · 4. The first month |
| Last updated | 25 Dec 2026 (tasks H.1 to H.10) |

The app is built and tested by our team with sample data. Before the old sheets are retired, Mostrar tries each check below **with its own real data** and signs it off. Our team sits with you for the checks and the training.

> **Still needed from Mostrar before go-live:** the server (hosting) choice, the real customer list and price list (for Data import), the open orders sheet, the prop list for the Site designer, the accountant's test import of the Tally file, and the accountant's answers to the questions below.

### Questions for the accountant

| Question | Our recommendation | Answer |
|---|---|---|
| **Old customer dues** (invoices made before the first day): where do they stay? | **In Tally until they are paid.** The app has no import for them. The app shows only what was billed in the app | |
| **An open order with an advance already in Tally**: how is that advance entered? | Recorded as a receipt in the app it also goes into the Tally file, so it must not be booked twice | |
| **A wrong invoice that is already paid**: is a credit note and then a new invoice right for GST? (*Bill these goods again*, manual ch. 28) | Do not use it for real before the answer | |
| **A credit note for the last part of an invoice** may differ by up to ₹1 because of rounding. Is that right? | Try one and show the PDF | |
| **Money paid back to customers** comes into Tally as **Payment** vouchers. Are the ledgers right? | Check with the test import | |
| **Two customers with the same name**: the second one's ledger is the name with its code, *ABC Jewellers (CU/0042)*. **Two accounts at the same bank** share one bank ledger. Are both right? | Check with the test import | |

---

## 1. Sign-off checklist

Tick each line when it works with your real data. Write any problem in *Notes*; our team fixes it and you try that line again.

### A. Setup (installation guide, Part A and Steps 0–6)

| Check | Who | Notes |
|---|---|---|
| ☐ The app opens at Mostrar's own address, on the office PC and on a phone | Our team + Owner | |
| ☐ Settings filled in: company, GSTIN, address, bank account, logo and signature (manual ch. 3) | Owner | |
| ☐ Every staff member has a login and the right role; each one signs in and sets their own password (ch. 1) | Owner | |
| ☐ Document numbers start where you want them (Settings → Numbering) | Owner | |
| ☐ GST rates, HSN codes and lists (units, lead sources, payment modes) are correct (Settings → Tax, Lists) | Owner + accountant | |
| ☐ Advance rule, production stages and days, message texts and alerts are set (Settings → Workflow, Templates, Notifications) | Owner | |

### B. Your data comes in (manual ch. 34)

| Check | Who | Notes |
|---|---|---|
| ☐ The real customer list imports with zero errors | Owner | |
| ☐ The real price list (products and prices) imports with zero errors | Owner | |
| ☐ Materials and opening stock import, and the stock matches a physical count | Owner | |

### C. Sales (Phase 1)

| Check | Who | Notes |
|---|---|---|
| ☐ A salesperson takes a real enquiry, **on their phone**: lead → follow-up → customer → quotation PDF sent on WhatsApp (ch. 12–16) | Salesperson | |
| ☐ An enquiry sent from the website's Enquiry form arrives as a lead (installation guide, *Connecting the website's Enquiry form*) | Owner | |
| ☐ A discount above the salesperson's limit asks for the Owner's approval | Salesperson + Owner | |

### D. Site designer (Phase 1D) — needs the prop list first

| Check | Who | Notes |
|---|---|---|
| ☐ A salesperson re-creates one real shop floor on the iPad, walks the customer through it, makes the quotation and shares it on WhatsApp, within one visit (ch. 17–18) | Salesperson | |

### E. Orders and production (Phase 2)

| Check | Who | Notes |
|---|---|---|
| ☐ A real order goes from an approved quotation to an order, with the advance received (ch. 19–20) | Salesperson + Accounts | |
| ☐ Its job cards move through the stages on the production board, from a phone in the workshop, and the order turns **Ready** by itself (ch. 21–22) | Owner | |

### F. Stock and purchase (Phase 3)

| Check | Who | Notes |
|---|---|---|
| ☐ Buy → receive → issue to a job: a purchase order, its goods receipt and a material issue (ch. 23–26) | Owner | |
| ☐ After a week of use, the stock figures match a physical count | Owner | |

### G. Billing and money (Phase 4)

| Check | Who | Notes |
|---|---|---|
| ☐ A real invoice prints correctly, with the right GST (CGST + SGST or IGST) (ch. 27) | Accounts | |
| ☐ A payment against it shows in outstanding, with the right ageing (ch. 28) | Accounts | |
| ☐ Supplier bills, supplier payments and expenses are recorded (ch. 29) | Accounts | |
| ☐ The dashboard figures match the lists they open (ch. 30) | Owner | |
| ☐ An order of a customer with free credit: **Use credit**, and production can start (ch. 20) | Accounts | |
| ☐ **Take credit off** makes that credit free again (ch. 20) | Accounts | |
| ☐ **Pay back credit** on a customer: the free credit goes down, *Collections* too (ch. 28) | Accounts | |
| ☐ A draft invoice says how many were **sent** (ch. 27) | Accounts | |
| ☐ A wrong, unpaid invoice is cancelled and billed again (ch. 27) | Accounts | |
| ☐ A wrong, **paid** invoice: credit note with **Bill these goods again**, new invoice, **Use credit**. *Only after the accountant said yes* (ch. 28) | Accounts + accountant | |
| ☐ Goods came back: credit note with the box left empty; the goods do **not** show as still to bill (ch. 28) | Accounts | |
| ☐ Orders → **Waiting for advance** and **Not yet invoiced** show the right orders (ch. 19) | Accounts | |
| ☐ The accountant imports the *Export for Tally* file into Tally without errors (ch. 31) | Accountant | |

### H. Dispatch, reports and safety (Phase 5)

| Check | Who | Notes |
|---|---|---|
| ☐ A delivery challan prints; the order moves Dispatched → Installed (**Fitted**, with a photo) → Closed (ch. 32) | Owner | |
| ☐ The challan lists every item with its quantity, and it matches the goods on the truck (ch. 32) | Owner | |
| ☐ **Close with what was sent** on a part-sent order: the total goes down, the rest is cancelled, the order closes once paid (ch. 19). *It cannot be undone: use an order made for the test* | Owner | |
| ☐ The customer's 3D link opens on a phone, and **Call us** and **WhatsApp** reach the right number (ch. 18) | Salesperson | |
| ☐ Three reports you check today match your own figures (ch. 33) | Owner | |
| ☐ A salesperson sees only their own leads, quotations and reports | Owner | |
| ☐ **System → Info** says **All files right** for the screens and the API, and shows no *Not the same release* | Our team | |
| ☐ No `.zip` lies in the website folders (`combined-before-split.zip` is downloaded and removed) | Our team | |
| ☐ Last night's backup exists, and our team has restored it once on the server (installation guide, *Backups*) | Our team | |

### Sign-off

All checks above are ticked (or written in *Notes* and agreed as "after go-live").

| | Name | Signature | Date |
|---|---|---|---|
| For Mostrar Pack (Owner) | | | |
| For our team | | | |

---

## 2. Training sheets

One session per role, on the person's own login, with their real data. Each sheet lists what they do every day and the manual chapters to keep at hand.

For each role there is also a full **role handbook** ([Owner](roles/owner.md), [Salesperson](roles/salesperson.md), [Accounts](roles/accounts.md)), and for each piece of work a step-by-step **process guide** with screenshots in `docs/guides/processes/` (1 Setup and settings, 2 Enquiry to customer, 3 Site design, 4 Quotation and approval, 5 Order and advance, 6 Production, 7 Purchase and stock, 8 Dispatch and installation, 9 Invoices, payments and credit notes, 10 Supplier bills, expenses, reports and Tally). Each is also a Word file.

### Owner

![The Owner's dashboard](images/dashboard-1-owner.jpg)

| Every day | Where (manual) |
|---|---|
| Work through **Needs attention** on the dashboard | ch. 30 |
| Move job cards on the production board (phone) | ch. 21–22 |
| Approve discounts and purchase orders above the limits | ch. 16, 24 |
| **Now and then** | |
| Add a user, reset a password, change a role's rights | ch. 3 |
| Receive goods, issue and adjust stock | ch. 25–26 |
| Dispatch, installation and sign-off | ch. 32 |
| A customer drops the rest of an order: **Close with what was sent** | ch. 19 |
| Reports, profitability | ch. 33 |

### Salesperson

| Every day | Where (manual) |
|---|---|
| Open **My follow-ups**: call or WhatsApp, then *Done* with the next date | ch. 13 |
| Add every new enquiry as a lead, with a next follow-up date | ch. 12 |
| Make a quotation and send the PDF on WhatsApp | ch. 16 |
| **Now and then** | |
| Measure and design a shop in the Site designer | ch. 17–18 |
| Turn an approved quotation into an order | ch. 19 |
| Look up a customer, their quotations and orders | ch. 14 |

Tip: the app works on the phone (ch. 6). Sign in once with **Keep me signed in** (ch. 1).

### Accounts

| Every day | Where (manual) |
|---|---|
| Record advances against orders | ch. 20 |
| Raise invoices for delivered orders | ch. 27 |
| Record payments; check outstanding and ageing | ch. 28 |
| **Now and then** | |
| Supplier bills, supplier payments, expenses | ch. 29 |
| Export for Tally (a date range) | ch. 31 |
| Use a customer's credit, or pay it back | ch. 20, 28 |
| Credit notes, and *Which one do I use?* | ch. 28 |
| GST registers and finance reports | ch. 33 |

---

## 3. Switch-over plan

Go live on the **1st of a month**, so the month's figures all come from one place. There is no parallel running: from day 1, new work goes only into the app.

| When | What | Who |
|---|---|---|
| **Before** | Server ready, setup done, Settings filled (checklist A) | Our team + Owner |
| | Customers, products, prices and materials imported (checklist B) | Owner + our team |
| | Training for each role (section 2); the sales team tries the app on real enquiries | Our team |
| **Last day of the old month** | Count the stock; import the opening stock | Owner |
| | Enter the open orders from the sheet (each from a quotation) | Owner + Accounts + our team |
| | **Old customer dues stay in Tally** until they are paid (recommended; the accountant confirms). Do not type them into the app | Accounts + accountant |
| | Note the last numbers used in the sheets; set the next numbers in Settings → Numbering | Owner |
| | Take a backup | Our team |
| **Day 1** | Everyone works only in the app | Everyone |
| | Make the old sheets **read-only** and move them to an "Old sheets" folder, for reference only | Owner |
| **First week** | Owner looks at the dashboard and the production board each day | Owner |
| | Our team checks the error page and last night's backup each day (installation guide, *Backups*) | Our team |
| | Questions are noted and answered together at the end of the week | Owner + our team |

---

## 4. After the first month

The app is working when (project brief §9):

| Check |
|---|
| ☐ Every new enquiry is in the app, with a next follow-up date |
| ☐ A quotation is made and sent in under 10 minutes |
| ☐ The Owner sees every open order's stage and the late jobs without calling anyone |
| ☐ Stock matches a physical count |
| ☐ Outstanding payments are visible per customer, with ageing (dues from before the first day are still in Tally) |

When all five are ticked, the old sheets are retired for good.
