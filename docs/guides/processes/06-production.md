# Process 6: Production (job cards and the production board)

**Who:** the **Owner** (or a workshop supervisor given the rights) makes job cards and moves them on the production board, often from a phone in the workshop. Salespeople can look at the board for their own orders.
**When:** once the order is Confirmed and the advance is in (Process 5).
**Done when:** every job card of the order is **Packed**, and the order turns **Ready** by itself.

```
Job card: Open ─► Start ─► Material issue ─► Cutting / CNC / laser ─► Assembly ─► Wrapping ─► Finishing
         ─► QC ─► (Pass) ─► Packing ─► Packed ─► (Dispatched) Done
                └► (Rework) back to an earlier stage
```

The stages and their standard days come from Settings → Workflow. The Owner can bring them down to three (Making, Finishing, QC): see chapter 3 of the User manual, *Workflow*. With three stages, a **Pass** at QC means packed.

---

## 1. Start making

Open the order and tap **Start making**. That one tap makes one job card with everything on the order and starts its first stage. The order turns **In production**.

![Start making](../images/orders-8-start.jpg)

- Wrong tap? **Undo** in the message. **Start making** then starts the same card again; there is never a second one.
- Advance not in yet? Nothing is made; the button is **Receive payment** (Process 5).

![Started, with Undo](../images/orders-9-started.jpg)

## 2. A big shop: make in parts

Use **Make in parts** when the shop is made in pieces that move on the board separately: for example "Counter sets" and "Busts, trays and stands" for the same order.

1. Open the order and click **Make in parts** (**Make job card** once the order has a card).
2. Type a **Title** the workshop understands.
3. The **Target date** starts at the promised date minus the last stage's days. Change it if needed.
4. **Components**: a new card already lists every product on the order (name, size, quantity, finish and colour; charges left out). Adjust them: name, size, quantity, material, finish, notes. **Copy order lines** adds them again if you deleted too many. **Add component** for parts not on the order (glass tops, plinths). **Keep the names as they were copied**: that is how the challan and the invoice know how many were sent.
5. Click **Make job card**. It gets a number (JC/0001…) and appears under **Not started** on the board.

![New job card](../images/proc06-1-new-job.jpg)

![A job card](../images/proc06-2-job.jpg)

**Print** gives the A4 workshop copy, marked "WORKSHOP COPY · NO PRICES": components with a small product photo and a Done box (a component typed by hand or renamed, or on a job card made before the update of December 2026, has no photo), the stages with empty columns to fill by hand, the QC checklist and the newest 3D snapshot of the design.

![The workshop copy](../images/proc06-10-jobcard-pdf.jpg)

## 3. Move jobs on the production board

You can also move a job from its own page: the line at the top always has the next move (**Start**, **Done →**, **QC check**). When the job is packed, the line says what the order needs next.

![Production board](../images/proc06-3-board.jpg)

Each column is a stage; each card is a job with its customer, order and target date. A late job is red and says why: **Target date passed**, **Stage over its days** or **Too few days left**. Tap **Late (n)** at the top to see only those; **All jobs** brings the others back.

![Only the late jobs](../images/production-7-late.jpg)

1. **Start** on a card in *Not started* begins production. It is refused when the order's advance is short (Process 5).
2. When a stage is finished, tap **Done → next stage** on the card. The job moves at once.
3. Tapped the wrong card? Tap **Undo** in the message (about 12 seconds, only the person who tapped).
4. **Move back** returns a job to the previous stage (Owner only, with a note), for a mistake seen later.

![Moving a job on](../images/proc06-5-move.jpg)

If the message says **has already moved**, someone else was first: look where the job is now. If it says **No answer**, tap **Try again**; the job never moves two steps.

On a phone the board shows one stage at a time with chips to switch stages, so it works in the workshop:

![The board on a phone](../images/proc06-4-board-phone.jpg)

## 4. Quality check

When a job reaches **QC**, the card shows **QC check**:
- **Pass**: the job moves to Packing.
- **Rework**: choose the stage to **send it back to**, describe **what must be reworked**, and add photos if you have them (they go to the job card's Attachments). The job shows **Rework** until it reaches QC again.

![QC check with rework](../images/proc06-8-qc.jpg)

## 5. Packed and ready

After **Packing → Done** the job is **Packed**. When every job card of the order is packed, the order becomes **Ready** by itself and can be dispatched (Process 8).

![Jobs packed](../images/proc06-9-packed.jpg)

The **Stages** tab on the job card shows when each stage started and finished, and the notes:

![Stages on the job card](../images/proc06-6-stages.jpg)

## 6. All job cards

![Job cards](../images/proc06-7-jobs.jpg)

**Job cards** lists every card with its order, status and target date. Filter by status, export to Excel. Which jobs are late, and why, is on the board.

---

## Rules to remember

- A job card can be changed or deleted only while it is **Open**. Once started, it is history.
- A job is **Cancelled** when the Owner closes its order with what was sent (Process 5). It no longer moves; bring unused material back with **Return** on its **Materials** tab.
- Nothing moves while the order is **On hold**.
- Material is issued to a job card from its **Materials** tab while the job is not packed (Process 7).

## Common mistakes

| Mistake | Do this instead |
|---|---|
| **Start making** for a big shop built in pieces | Use **Make in parts**: split by what the workshop builds separately (counters, busts, boxes) so progress is visible |
| Moving cards at the end of the day from memory | Tap Done when the stage really finishes; the board is the workshop's live picture |
| Fixing a QC problem without recording it | Use **Rework** with a reason; it shows in the job's history |

More detail: User manual, chapters 21 (Job cards) and 22 (Production board).
