# Process 7: Purchase and stock

**Who:** the **Owner** buys, receives and issues material (or a store person given the rights). **Accounts** can look at materials, purchase orders and receipts, and enters the supplier's bill (Process 10).
**When:** when a material is low, or a big order needs material bought for it.
**Done when:** the material is in stock at the right average cost, issued to the job that uses it, and the stock figure matches the shelf.

```
Material low ─► Purchase order (Draft ─► Approved) ─► Goods receipt (received, accepted) ─► Posted to stock
             ─► Issue to a job card ─► Return what is left ─► Adjust after a physical count
```

---

## 1. Materials and stock on hand

![Materials](../images/proc07-1-materials.jpg)

**Materials** lists every material with its stock on hand, minimum and value. **Low** means stock is at or below the minimum; the dashboard counts them.

Open a material to see its **stock ledger**: every receipt, issue, return and adjustment with the running balance and rate.

![A material and its ledger](../images/proc07-2-material.jpg)

**Running low?** The line at the top of the material says **Next: stock is low**, with **Order this**. It opens a new purchase order with the material and its reorder quantity filled in. If more is already on order, the line names that purchase order instead.

![Low stock: Order this](../images/proc07-13-order-this.jpg)

**Add material**: code, name, category, unit, minimum stock, reorder quantity, GST; and the **opening stock** (quantity, rate, date) when you start using the app.

## 2. Purchase order

1. Open **Stock & buying → Purchase orders → New purchase order**.
2. Choose the **Supplier** and the **Expected by** date.
3. For each line choose the **Material**, type the **Quantity** and **Rate**, check the **GST**. **Add line** for more. The Save bar at the bottom shows the **Total** as you type.
4. Type the **Terms** if needed and click **Save purchase order**. It gets a number (PO/0001…) as a **Draft**.

![New purchase order](../images/proc07-4-new-po.jpg)

5. The line at the top now leads you through the order: **Approve**, **Send on WhatsApp**, then **Receive goods**. Click **Approve**. A purchase order above your approval limit waits for the Owner (the Owner has no limit).
6. Send it: **Send on WhatsApp**, **Email**, **PDF** or **Mark as sent**. The PDF shows a small photo of each material: add it once on the material's **Files** tab.

![An approved purchase order](../images/proc07-6-po-approved.jpg)

![The purchase order PDF](../images/proc07-12-po-pdf.jpg)

## 3. Goods receipt (GRN)

When the material arrives:

1. On the purchase order click **Receive goods** (or **Stock & buying → Goods receipts → New** and pick the PO).
2. Type the supplier's **invoice number** and date.
3. For each line type the quantity **Received** and the quantity **Accepted** (what passed your check). Write a **note** for anything rejected ("2 boards chipped, sent back").
4. Click **Save receipt** (Draft), check it, then **Post to stock**.

![Goods receipt](../images/proc07-7-grn-form.jpg)

Next, the same line offers **Make supplier bill** (Process 10), or says who makes it.

Posting adds the accepted quantity to stock and works out the new **average cost**. The purchase order becomes **Part received** or **Received**.

![Posted goods receipt](../images/proc07-8-grn-posted.jpg)

## 4. Issue material to a job

1. Open the job card and its **Materials** tab.
2. Click **Issue material**, choose the material and type the quantity. The box shows how much is in stock. Add a note (it shows in the ledger).
3. Click **Issue**. Stock goes down and the job's material cost goes up (quantity × average cost at that moment).

You cannot issue more than is in stock ("Only 23 in stock for MDF18…"), unless the Owner switched on **Allow negative stock**.

![Material issued to a job](../images/proc07-9-issued.jpg)

![Issue material](../images/proc07-5-issue.jpg)

## 5. Return what is left

Click **Return** on the same tab, choose the material and quantity. You cannot return more than is still on the job. It goes back to stock at the job's own rate.

![Return material](../images/proc07-10-return.jpg)

## 6. Adjust after a count

When the shelf does not match the screen, the Owner opens the material and clicks **Adjust stock**: the counted quantity and a reason. The difference is recorded in the ledger.

![The stock ledger after the moves](../images/proc07-11-ledger.jpg)

---

## Rules to remember

- Stock changes only through goods receipts, issues, returns and adjustments: each one is a line in the ledger.
- A goods receipt can be edited or deleted only before it is posted.
- Issues need a job card that is not yet packed.

## Common mistakes

| Mistake | Do this instead |
|---|---|
| Typing the ordered quantity as accepted when some was damaged | Type what really passed; note the rest |
| Using material without issuing it | Issue to the job, or the job's cost and the stock are both wrong |
| Correcting stock by a fake receipt | Use **Adjust stock** with a reason |

More detail: User manual, chapters 23 to 26 (Materials, Purchase orders, Goods receipts, Issue and adjust).
