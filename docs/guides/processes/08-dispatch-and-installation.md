# Process 8: Dispatch and installation

**Who:** the **Owner** (or a dispatch person given the rights) makes the delivery challan, dispatches and records delivery and installation. Salespeople and Accounts can look.
**When:** when the order is **Ready** (all job cards packed, Process 6).
**Done when:** the goods have gone with a challan and, for orders that need it, the installation is done and signed off. The order shows **Installed** (or **Dispatched** when there is no installation).

```
Order Ready ─► Delivery challan (Ready) ─► Dispatch ─► Delivered (received by, optional)
           ─► Fitted (photo, fitted by, signed by) ─► Order Installed
```

---

## 1. Make the delivery challan

1. Open the order (the dashboard names them under **Needs attention**; **Ready to send** lists them) and click **New challan**. If a challan is made but not sent yet, the button says **Open challan**.
2. Check the **Challan date** and choose **Deliver to** (the showroom, or the customer's own address).
3. Tick the **job cards** going in this delivery. Only **packed** jobs can be ticked. One order can go in several deliveries.
4. List the **boxes**: one line per box with what is in it ("Box 1: 2 counter sets, glass packed separately"). **Add box** for more.
5. Type the **Transporter**, **Vehicle no.**, **LR no.** and **Driver's phone**.
6. Click **Make challan**. It gets a number (DC/0001…) with status **Ready**.

![New challan](../images/proc08-1-challan-form.jpg)

![A challan](../images/proc08-2-challan.jpg)

The page lists under each job card **what is sent**: item, size, finish and quantity. **Count the goods against it before the vehicle leaves.**

**Print** gives the A4 challan with the customer, delivery address, the same list with quantities and a small photo of each item, boxes and transport, and lines for the receiver's signature:

![The delivery challan](../images/proc08-10-challan-pdf.jpg)

## 2. Dispatch

When the vehicle leaves, click **Dispatch** and confirm. The challan becomes **Dispatched**, its job cards become **Done** and the order becomes **Dispatched**.

![Dispatch](../images/proc08-3-dispatch.jpg)

**WhatsApp** sends the customer the dispatch message from Settings → Templates (vehicle, driver's phone).

## 3. Delivered (optional)

To keep a record of who took the goods, click **Mark delivered (optional)** when they arrive, check the date and type **Received by** (the person who signed the challan). You can skip this: the order can be fitted, invoiced and closed without it.

![Mark delivered](../images/proc08-4-deliver.jpg)

![A delivered challan](../images/proc08-5-delivered.jpg)

## 4. Installation

Only for orders with **Installation required**. If the tick was forgotten, set it now: **More → Edit** on the order.

When the work at the shop is finished, one box records it:

1. Open the order and click **Fitted**. If the order is not invoiced yet and you may make invoices, **Make invoice** is the dark button and **Fitted** is a lighter one at the top.
2. Under **Photos**, add at least one: the finished work or the signed sheet.
3. Check **Fitted on** (starts with today), type **Fitted by**, and check **Signed by** (starts with the contact person at the shop; change it if somebody else signed).
4. Click **Save as fitted**. This cannot be undone. The order becomes **Installed**.

![Fitted, in one box](../images/proc08-6-fitted.jpg)

![A finished installation](../images/proc08-8-install-done.jpg)

**Stopped half-way?** A photo is saved as soon as you add it. If you close the box after that, the order keeps a **planned** visit with your photo. Click **Fitted** again to finish it.

**Fitting on a later day? (optional)** Click **Plan installation** on the order and enter the **Planned date**, the **Fitter** if known, and notes. The visit then shows in **Production → Dispatch → Installations**, with the address and the person to meet. On the day, click **Fitted** on the order or on the visit: it continues the same visit.

![A planned visit](../images/proc08-7-installation.jpg)

![Dispatch list](../images/proc08-9-dispatch-list.jpg)

**Production → Dispatch** in the menu has two tabs of its own: **Challans** and **Installations**, each with status filters.

---

## Rules to remember

- Only packed job cards go on a challan, and each job goes on one challan.
- A challan can be edited until it is delivered, and deleted only before dispatch.
- An installation is saved as fitted only with a photo, who fitted it and who signed.

## Common mistakes

| Mistake | Do this instead |
|---|---|
| Sending goods without a challan | Always print the challan; the receiver signs it |
| Fitted at the shop but not in the app | Click **Fitted** the same day with a photo. The order cannot close without it |
| The customer does not want the rest, and the order stays open for ever | The Owner uses **Close with what was sent** on the order (Process 5) |
| Deleting a planned visit because the day changed | Open the visit and use **Change** for the new date |

More detail: User manual, chapter 32 (Dispatch and installation).
