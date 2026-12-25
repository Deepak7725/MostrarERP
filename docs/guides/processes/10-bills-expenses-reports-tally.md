# Process 10: Supplier bills, expenses, reports and Tally

**Who:** **Accounts** (the Owner too). Profit reports are for the **Owner**.
**When:** supplier bills when they arrive; expenses daily or weekly; reports and the Tally export at month end.
**Done when:** every supplier bill and expense is in, **Payables** matches what you owe, the month's reports are checked, and your accountant has imported the Tally file.

---

## 1. Supplier bill

Best made from the goods receipt, so quantities and rates match what was accepted:

1. Open the posted **goods receipt**; the line at the top offers **Make supplier bill**. Click it (or **Money out → Supplier bills → New** and pick the receipt).
2. Type the **Supplier's bill no.** and **Bill date**. The **Due date** comes from the supplier's payment terms.
3. Check each line (quantity, rate, GST) and type the **HSN** from the supplier's bill. The Save bar shows **About ₹…**, the total with GST, as you type.
4. Click **Save bill**. It is **Open**.

![Supplier bill from a goods receipt](../images/proc10-1-bill-form.jpg)

![A supplier bill](../images/proc10-2-bill.jpg)

One goods receipt can have one live bill. The same bill number from the same supplier is refused, so a bill cannot be entered twice.

## 2. Pay the supplier

1. On the bill (or the supplier) click **Pay supplier**.
2. Type the **Amount**, **Date**, **Paid by**, **Bank account** and **Reference**, and set it against the bill(s).
3. Click **Save payment**. More than is owed is refused ("Only ₹30,798.00 is owed.").
4. Internet dropped while saving? Press **Try again**: the payment is not recorded twice.

![Pay supplier](../images/proc10-3-pay-supplier.jpg)

**Payables** shows what you owe each supplier, by days past the due date:

![Payables](../images/proc10-4-payables.jpg)

## 3. Expenses

For day-to-day spending that is not a supplier bill (transport, electricity, tea, courier):

1. **Money out → Expenses → New expense**.
2. **Date**, **Head** (from Settings → Lists; ask the Owner to add one if it is missing), **Amount** (GST included), the **GST included** part if the bill shows it, **Paid by**, **Paid to** and a **Note**.
3. Click **Save expense**, then add a photo of the bill on the expense page. **Try again** after a lost connection never records it twice.

![New expense](../images/proc10-5-expense-form.jpg)

![Expenses](../images/proc10-6-expenses.jpg)

## 4. Reports

![Reports](../images/proc10-7-reports.jpg)

**Reports**: choose a report, pick the **Dates**, read it on screen, **Export** to Excel or **Print**. Accounts sees 21 reports; the Owner also sees the cost and profit reports.

| Area | Reports |
|---|---|
| Sales | Leads by source, Lead conversion, Lost reasons, Follow-up compliance, Salesperson performance, Quotation register |
| Orders and production | Order register, Pending orders, Delivery performance, Job cards by stage (Owner) |
| Stock and purchase | Stock summary, Stock ledger, Low stock, Purchase register, Supplier-wise purchases |
| Finance and GST | Sales register, GST summary: B2B and B2C, GST summary: HSN, Outstanding and ageing, Collections, Payables, Expenses |
| Profit (Owner) | Order profitability, Customer-wise sales and margin |

![GST summary by HSN](../images/proc10-8-gst-hsn.jpg)

![Sales register](../images/proc10-9-sales-register.jpg)

![Order profitability (Owner)](../images/proc10-11-profit.jpg)

## 5. Export for Tally

1. Open **Invoices** and click **Export for Tally**.
2. Choose **From** and **To** (one month is usual).
3. Check the six **ledger names**: they must match your Tally exactly (Sales, Output CGST, Output SGST, Output IGST, Round Off, Cash). Your accountant corrects them once; the screen remembers them on this computer.
4. Click **Download Tally file** and give the XML file to your accountant. It holds the period's invoices, receipts, credit notes, and the money paid back to customers (as **Payment** vouchers).
5. Tell your accountant about every invoice, receipt, credit note or pay-back entry **cancelled after an export**: the file does not carry that, so it is corrected in Tally by hand. For a refund, the accountant checks the bank: the file uses the bank of the receipt.
6. **Customers with the same name** get one ledger each: the oldest keeps the plain name, the others get their code, for example *ABC Jewellers (CU/0042)*. An invoice where everything is at ₹0 is left out.

![Export for Tally](../images/proc10-10-tally.jpg)

---

## Month-end checklist (Accounts)

1. Every delivered order invoiced (dashboard: **Not yet invoiced** = 0; tap it for the list).
2. Every bank and cash receipt recorded and set against invoices.
3. Every supplier bill and expense of the month entered.
4. **GST summary: HSN** and **Sales register** checked with your accountant.
5. **Export for Tally** for the month, imported by the accountant.

## Common mistakes

| Mistake | Do this instead |
|---|---|
| Typing a supplier bill from scratch | Make it from the goods receipt so the quantities match |
| Expense with no head | Ask the Owner to add the head in Settings → Lists |
| Ledger names that differ from Tally | Copy them exactly from Tally once |
| Cancelling after the export and saying nothing | Tell the accountant; Tally does not hear about it by itself |

More detail: User manual, chapters 29 (Supplier bills, payables, expenses), 31 (Export for Tally) and 33 (Reports).
