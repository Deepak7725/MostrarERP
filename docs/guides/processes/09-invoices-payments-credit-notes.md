# Process 9: Invoices, payments and credit notes

**Who:** **Accounts** (the Owner can do every step too). Salespeople can see the invoices and outstanding of their own customers.
**When:** when goods are delivered (or a part of the order, if you bill in parts); payments as they come in; a credit note when goods come back or a price is corrected.
**Done when:** every delivered order is invoiced with the right GST, every payment is recorded against its invoice, and **Outstanding** matches what customers really owe.

```
Order ─► Make invoice (Draft) ─► check quantities and HSN ─► Raise (INV number, advance taken off)
      ─► Receive payment ─► Part paid ─► Paid
      ─► Credit note (goods back, price correction)      Part payment left unset ─► Customer credit ─► Use credit
```

---

## 1. Make the invoice

1. Open the order and click **Make invoice**. A **Draft** invoice opens with every line still to bill. If the order already has a draft, that draft opens.

![The order, with Make invoice](../images/proc09-1-make-invoice.jpg)

2. Check the **Invoice date** (today; it can be earlier, never later) and the **Place of supply** (from the order). Same state as yours gives **CGST + SGST**; another state gives **IGST**.
3. To bill only part of the order, lower the **quantity** on a line (0 leaves it off). The rest stays to bill on a later invoice.
4. Every line needs an **HSN/SAC** code. Type any missing one (charges such as Transport often need it: 996511). Base, tray and backdrop lines bring the code set on their type in **Design library**, so set it there once.
5. Click **Save draft**. A draft has no number yet and can be deleted.

![A draft invoice](../images/proc09-2-draft.jpg)

## 2. Raise it

The line at the top of the invoice always says the next step: **Raise invoice**, then **Receive payment**, then what the order still needs.

Click **Raise invoice** and confirm. The box shows the total and how much advance will be taken off.

![Raise the invoice](../images/proc09-4-raise.jpg)

If the company GSTIN is empty (Settings → Company), raising is refused: *"Add the company GSTIN in Settings → Company first."* The message links to that page (a new tab).

If a line has no HSN/SAC code, raising is refused: *"Every line needs an HSN/SAC code before the invoice is raised."* Close the box and type the code on the line; the message links to the list in **Settings → Tax**.

![HSN needed](../images/proc09-3-hsn-needed.jpg)

Raising gives the invoice its number (INV/0001…), takes the order's advance receipts off (oldest first) and sets the **Balance**. A raised invoice can never be edited. It also **keeps the names, addresses and GSTIN of that day**: a later change at the customer or in your company does not change it. So check them before you raise.

![A raised invoice](../images/proc09-5-raised.jpg)

## 3. Print

Click **PDF** and choose **Original** (for the customer), **Duplicate** (for the transporter) or **Triplicate** (for your file). Each downloads with its own name (INV-0001.pdf, INV-0001-Duplicate.pdf…).

![Choosing the copy](../images/proc09-6-pdf-copy.jpg)

![The tax invoice](../images/proc09-13-invoice-pdf.jpg)

The invoice shows the HSN summary, CGST/SGST or IGST, amount in words, the advance and balance due, your bank account and a UPI QR code for the balance.

## 4. Receive a payment

1. Open the **customer** (or the invoice) and click **Receive payment**.
2. Type the **Amount** (**Full balance** fills it in), **Date**, **Paid by**, **Bank account** and **Reference**.
3. Under **Set against invoices**, type how much goes to each open invoice (oldest first is usual).
4. Click **Save receipt**. An amount above what the customer owes on all their invoices is refused. Money below that which is not set against an invoice is kept as **customer credit** (the box says so before you save).

![Receive payment](../images/proc09-7-receive.jpg)

**The internet dropped while saving?** Press **Try again**. The same payment is never recorded twice. If you are not sure, look in **Receipts** first.

![No answer from the server](../images/collections-6-no-answer.jpg)

**Use credit**: on an invoice, use the customer's credit to pay it.

## 5. Outstanding

A salesperson sees only the customers and invoices that are theirs; Accounts and the Owner see all of them.

![Outstanding](../images/proc09-8-outstanding.jpg)

**Outstanding** shows what each customer owes, by days past the due date: not due, 1–30, 31–60, 61–90, over 90. The due date is the invoice date plus the customer's payment terms. Tick **Overdue only** for the call list; **Export** or **Print** it.

## 6. Credit note

When goods come back or a price was wrong:

1. On the raised invoice click **Make credit note**.
2. Type the **Reason** and, for each line, the quantity to **credit back** (never more than was billed and not yet credited).
3. Click **Make credit note**. It gets a number (CN/0001…), reverses the GST the same way as the invoice and lowers the invoice balance.

![Make credit note](../images/proc09-9-credit-note.jpg)

![A credit note](../images/proc09-10-credit-note-page.jpg)

![The credit note PDF](../images/proc09-14-credit-note-pdf.jpg)

## 7. Cancelling

- A **Draft** made by mistake: **Delete draft**.
- A **raised** invoice with no payment: **Cancel invoice** with a reason (the number stays used; the advance goes back to the order).
- A raised invoice with a payment or credit note: make a **credit note** instead.
- A wrong **receipt** or **credit note** is cancelled by the **Owner** only.
- Already exported to Tally? Tell your accountant: a later cancellation does not reach Tally by itself.

![Invoices](../images/proc09-11-invoices.jpg)

On a phone:

![An invoice on a phone](../images/proc09-12-invoice-phone.jpg)

---

## Common mistakes

| Mistake | Do this instead |
|---|---|
| Invoicing before checking the place of supply | Check it on the draft: it decides CGST + SGST or IGST |
| Recording a payment without setting it against the invoice | Type the amount under **Pay now**; otherwise it sits as credit |
| Cancelling an invoice that has a payment | Make a credit note |
| Typing a payment again on another phone after a lost connection | Press **Try again** on the first one, or look in **Receipts** first |

More detail: User manual, chapters 27 (Invoices) and 28 (Payments, credit notes and outstanding).
