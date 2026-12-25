# Process 4: Quotation and approval

**Who:** the **Salesperson** makes and sends the quotation; the **Owner** approves a discount above the salesperson's limit.
**When:** after the requirement is taken (Process 2), or from a shop design (Process 3).
**Done when:** the customer has the quotation PDF on WhatsApp or email, and an accepted quotation is turned into an order.

```
Draft ─► (discount above your limit?) ─► Pending approval ─► Owner approves ─► Draft
  └──────────────► Sent ─► Customer said yes ─► Order made
                      └─► Customer rejected / Revise (new version)
```

The line under the heading always says what is next, or who you are waiting for. **Stopped** means the customer said no: **Revise** offers a new price.

---

## 1. Start a quotation

![Quotations list](../images/proc04-1-list.jpg)

1. Open **Quotations** and click **New quotation**. (Or **New quotation** on a customer or lead page, or **Make quotation** on a shop design.)
2. Pick **Customer** or **Lead** and search by name, code or mobile. A lead can be quoted before it becomes a customer.

![Who is it for?](../images/proc04-2-pick.jpg)

3. Check the top of the form:
   - **Showroom**: where the goods go.
   - **Place of supply**: filled in from the showroom's state (else the customer's). Same state as yours gives **CGST + SGST**; another state gives **IGST**. Check it for every out-of-state customer.
   - **Valid till**: today + 15 days (Settings → Workflow). Move it if needed.
   - **Salesperson** (Owner only): starts as the customer's salesperson, so the quotation and its order show on their lists.

## 2. Add the lines

**A catalogue product:** click **Add product**, search or pick a category, click the product, choose the **Size**, type the **Quantity**, choose a **Finish** and **Colour** if the product has them, and click **Add line**. The rate comes from the price list.

![Adding a product](../images/proc04-3-editor.jpg)

**Something not in the catalogue** (a counter made to size, installation): click **Add typed line** and type the description, HSN/SAC code, quantity, unit, rate and GST. If the workshop needs it, also fill the **size** (L, W, H), **finish** and **colour** boxes under the description: they print on the quotation, order and invoice and reach the job card, so nobody has to read them out of the description.

![A typed line's size, finish and colour on a phone (dark theme)](../images/proc04-11-typed-size-phone.jpg)

**Discount:** type a % on any line. The highest discount on the quotation decides whether it needs approval (Salesperson limit 5%).

**Charges:** **Add charge** for transport or packing (name, amount, GST), or pick a usual one from **Add from list…** (from the Design library). Charges are never discounted.

**Terms and notes:** the terms start from Settings → Templates; change them for this customer if needed. Notes are for you, not printed.

Click **Save quotation**. It gets a number (QT/0001…) and stays a **Draft** until it is sent.

![A saved quotation](../images/proc04-4-editor-lines.jpg)

The totals show gross, discount, taxable value, CGST/SGST or IGST, round off and the **Total** in rupees and in words, exactly as they will print. The **Total** also shows in the Save bar at the bottom of the screen while you type the lines, so you never scroll down to check it.

## 3. Discount above your limit: ask the Owner

If any line has more discount than your role allows, the **Send** buttons are hidden and **Ask the Owner** shows instead.

![Waiting for approval](../images/proc04-6-pending.jpg)

1. Click **Ask the Owner**. The quotation becomes **Pending approval** and the Owner sees it on the dashboard ("Quotes waiting for approval").
2. Click **Tell the Owner on WhatsApp**: WhatsApp opens with the message and the link to the quotation ready. Choose the Owner and press send. The app itself does not alert the Owner, so do not skip this.
3. The **Owner** opens it and clicks **Approve discount** (or **Turn down** with a reason).

![The Owner approves](../images/proc04-7-owner-approve.jpg)

4. Approved: it goes back to **Draft** with the Send buttons. Turned down: change the discount and save again.

You may still change an approved quotation. The Owner is asked again only when you add or raise a discount above your limit, or give it on more pieces.

## 4. Send it to the customer

![Send on WhatsApp](../images/proc04-5-whatsapp.jpg)

- **PDF** downloads the quotation for printing or attaching. Each catalogue line shows the product's **main photo** left of its name (set it on the product page); typed lines and charges have no photo.
- **Send on WhatsApp** opens a box with the customer's mobile and the message from Settings → Templates, filled in with the name, number, amount, valid-till date and the **link to the PDF**. Change the words if you like, then **Open WhatsApp** and press send in WhatsApp.
- **Email** does the same with your own mail app.
- **Mark as sent** if you handed it over another way.

Sending marks the quotation **Sent**. The PDF link works for the customer only after it is sent, and until the valid-till date.

![The quotation PDF](../images/proc04-10-quote-pdf.jpg)

On a phone each line of the quotation is a block with its labels, and the buttons are the same:

![A quotation on a phone](../images/proc04-9-quote-phone.jpg)

## 5. The customer answers

- **Customer said yes**: one box makes the order (step 6). It also works on a **Draft**, when the customer says yes on the spot (it is then recorded as sent too), and on a sent quotation that has expired (the old price is kept). Its 3D design counts as approved too.
- **Customer rejected**: pick a reason; the quotation closes.
- **Revise**: the customer wants changes. A new version (QT/0001 v2) is made as a Draft; v1 is kept as **Revised** for the record.
- **An order was already made?** Cancel the order first; then **Revise** works again on the quotation.
- **The 3D design changed?** **Update quotation** counts it again and keeps the prices, discounts, HSN and GST you typed. Lines that changed in the design are named under **Check these lines**: check their price and discount.

![Check these lines](../images/quotations-17-check-lines.jpg)

## 6. Customer said yes: make the order

![Customer said yes](../images/proc04-8-convert.jpg)

1. Click **Customer said yes** and check the total. If the quotation is still on a lead, click **Add customer details**, save the customer, and you come straight back here.
2. Tap the **delivery date**: 15, 30, 45 or 60 days, or pick a day in the calendar.
3. Check **We fit it at the shop**. It is ticked by itself when the quotation has an installation or fitting charge.
4. **Give these free?** shows when an item has no price, with its name. Tick it only if the customer gets it for nothing; without the tick no order is made. To charge for it, click **Cancel** and add the price first.
5. Click **Make order**. The order (SO/0001…) is **Confirmed** with the same lines and prices. Continue with Process 5.

---

## Rules to remember

- Only a **Draft** can be edited. After sending, use **Revise**.
- The place of supply decides the GST type; the same rule is used on the order and the invoice.
- A Salesperson's discount limit is set by the Owner in Settings → Roles & permissions (Max discount %).
- A Salesperson sees only their own quotations; the Owner sees all.

## Common mistakes

| Mistake | Do this instead |
|---|---|
| Kerala customer quoted with CGST + SGST | Check **Place of supply** before saving |
| Editing a sent quotation by making a new one | Use **Revise**, so the versions stay linked |
| Sending the PDF before the Owner approved the discount | Not possible: wait for approval |
| Pressing **Mark as sent** first, for a customer who said yes at the shop | Not needed: **Customer said yes** records it |
| Forgetting the transport charge | Add it as a charge, with its GST |
| Save failed, so you start the quotation again from the beginning | Press **Save** again in the same page: it is never made twice |
| You closed the page without saving | Open the quotation again on the **same device** and click **Bring back** |

More detail: User manual, chapter 16 (Quotations).
