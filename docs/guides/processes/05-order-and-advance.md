# Process 5: Order and advance

**Who:** the **Salesperson** makes the order from the quotation (Process 4); **Accounts** records the advance; the **Owner** keeps an eye on both.
**When:** as soon as the customer accepts the quotation and pays the advance.
**Done when:** the order is **Confirmed** with the promised date, and the advance received is at least the share set in Settings → Workflow (for example 25%), so production can start.

```
Customer said yes ─► Order: Confirmed ─► Advance received (≥ 25%) ─► Job cards can start
                         ├─► On hold (and back)
                         └─► In production ─► Ready ─► Dispatched ─► Installed ─► Closed   (moves by itself)
```

---

## 1. The order list

![Orders](../images/proc05-1-orders.jpg)

**Orders** lists every order with its customer, value, promised date, status and salesperson. Filter by status, search by customer or number, sort by any column. A Salesperson sees only their own orders.

## 2. The order page

![An order](../images/proc05-2-order.jpg)

- **The line under the order number says what happens next**: **Next:** with the dark button for you to press, **Waiting for** Accounts or the Owner when it is somebody else's turn, or **All done**.
- The progress bar shows where the order is. It moves **by itself**: In production when the first job starts, Ready when every job is packed, Dispatched with the challan, Installed when it is saved as **Fitted** (Process 8).
- **Advance**: how much is required (the % from Settings × the order value with GST) and how much has been received.
- Tabs: **Lines**, **Design** (the approved design revision), **Job cards**, **Receipts**, **Invoices**, **Dispatch**, **Activity**, **Attachments**.
- Buttons (depending on your rights): the dark one, on that line, is the next step. Lighter buttons at the top are other things you can do now. **More** holds **Edit** (promised date, installation, notes), **Hold** and **Cancel order**.

## 3. Record the advance (Accounts)

1. Open the order and click **Receive payment**.
2. Check the **Amount**: it starts with the advance still due (**Full balance** fills in all that is owed). Check the **Date** (today; it can be earlier, never later).
3. Check **Paid by**: Cash, UPI, Bank transfer, Cheque or Card (it starts with the one last used on this device). For anything except cash, choose the **Bank account** it went into (the only one is chosen for you).
4. Type the **Reference** (UTR, cheque number) for anything except cash.
5. Click **Save receipt**. It gets a number (RC/0001…). If the internet drops, press **Try again**: the money is not recorded twice.

![Receive payment on an order](../images/proc05-3-receive.jpg)

The receipt shows on the order's **Receipts** tab and in **Receipts**. **Print** gives an A5 receipt for the customer:

![The receipt](../images/proc05-6-receipt-pdf.jpg)

![Receipts](../images/proc05-5-receipts.jpg)

## 4. Why production may not start yet

Until the advance is in, the order's button is **Receive payment**; once it is in, it is **Start making** (Process 6). If the advance received is less than required, **Start** on a job card is refused with the exact amounts, for example: *"Production cannot start: the advance received is ₹0.00 of the ₹41,164.25 required. Receive the payment on order SO/0001 first."* Nobody can override this, not even the Owner. Record the receipt, then start.

## 5. Hold, change or cancel

All three are under **More** at the top of the order.

- **Hold**: the customer asked to wait. Production cannot move while the order is on hold. **Resume** takes it back to where it was.
- **Edit**: change the promised date, installation or notes (lines and prices come from the quotation; revise the quotation before the order if they change). After production started you can still change the **promised date** and **Installation required**, until the order is closed.
- **Cancel order**: only while nothing is dispatched or invoiced. Once production has started, only the **Owner** can do it: the job cards stop, and unused material goes back with **Return** on each job card's **Materials** tab. Cancelling keeps the order in the list as Cancelled and asks whether the money received is refunded or kept as customer credit.
- **Mark refunded**: when you have paid a "To be refunded" receipt back, click **Mark refunded** on it (Receipts tab) and enter the date, how it was paid back and the UTR/cheque number. It then shows **Refunded** and no longer counts in Collections. Tell your accountant: a refund does not reach Tally by itself.

---

## Rules to remember

- An order is always made from a quotation (**Customer said yes**), never typed from scratch.
- The advance rule is the same for everyone and fixed on the day the order is made.
- **Advance received** counts all money received for the order, also a payment on its invoice. So it can be more than the order's Receipts tab adds up to.
- A credit note is not money received. If an invoice was credited and its order still needs the advance to start, receive the payment first.
- Receipts are not edited. A wrong receipt is **cancelled by the Owner** (with a reason) and recorded again.

## Common mistakes

| Mistake | Do this instead |
|---|---|
| Recording the advance as a general payment on the customer | Record it on the **order** (Receive payment on the order page) so production can start |
| Worrying about money taken on the order after the invoice | It is fine: once the order's invoice is raised, **Receive payment** on the order sets the money against that invoice |
| UPI receipt without a reference | Type the UPI reference; it is needed to match the bank statement |
| Asking the Owner to "push" a job without the advance | Collect the advance; the rule cannot be bypassed |

More detail: User manual, chapters 19 (Orders) and 20 (Receipts).
