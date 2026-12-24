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

## 1. Make a job card

A job card is one piece of work for the workshop: for example "Counter sets" and "Busts, trays and stands" for the same order.

1. Open the order and click **Make job card** (or **Job cards → New** and pick the order).
2. Type a **Title** the workshop understands.
3. The **Target date** starts at the promised date minus the last stage's days. Change it if needed.
4. **Components**: a new card already lists every product on the order (name, size, quantity, finish and colour; charges left out). Adjust them: name, size, quantity, material, finish, notes. **Copy order lines** adds them again if you deleted too many. **Add component** for parts not on the order (glass tops, plinths).
5. Click **Make job card**. It gets a number (JC/0001…) and appears under **Not started** on the board.

![New job card](../images/proc06-1-new-job.jpg)

![A job card](../images/proc06-2-job.jpg)

**Print** gives the A4 workshop copy, marked "WORKSHOP COPY · NO PRICES": components with a Done box, the stages with empty columns to fill by hand, the QC checklist and the newest 3D snapshot of the design.

![The workshop copy](../images/proc06-10-jobcard-pdf.jpg)

## 2. Move jobs on the production board

![Production board](../images/proc06-3-board.jpg)

Each column is a stage; each card is a job with its customer, order and target date. Late jobs are marked.

1. **Start** on a card in *Not started* begins production. It is refused when the order's advance is short (Process 5).
2. When a stage is finished, tap **Done → next stage** on the card. The job moves at once.
3. Tapped the wrong card? Tap **Undo** in the message (about 12 seconds, only the person who tapped).
4. **Move back** returns a job to the previous stage (Owner only, with a note), for a mistake seen later.

![Moving a job on](../images/proc06-5-move.jpg)

If the message says **has already moved**, someone else was first: look where the job is now. If it says **No answer**, tap **Try again**; the job never moves two steps.

On a phone the board shows one stage at a time with chips to switch stages, so it works in the workshop:

![The board on a phone](../images/proc06-4-board-phone.jpg)

## 3. Quality check

When a job reaches **QC**, the card shows **QC check**:
- **Pass**: the job moves to Packing.
- **Rework**: choose the stage to **send it back to**, describe **what must be reworked**, and add photos if you have them (they go to the job card's Attachments). The job shows **Rework** until it reaches QC again.

![QC check with rework](../images/proc06-8-qc.jpg)

## 4. Packed and ready

After **Packing → Done** the job is **Packed**. When every job card of the order is packed, the order becomes **Ready** by itself and can be dispatched (Process 8).

![Jobs packed](../images/proc06-9-packed.jpg)

The **Stages** tab on the job card shows when each stage started and finished, and the notes:

![Stages on the job card](../images/proc06-6-stages.jpg)

## 5. All job cards

![Job cards](../images/proc06-7-jobs.jpg)

**Job cards** lists every card with its order, status, target date and whether it is late. Filter by status, export to Excel.

---

## Rules to remember

- A job card can be changed or deleted only while it is **Open**. Once started, it is history.
- Nothing moves while the order is **On hold**.
- Material is issued to a job card from its **Materials** tab while the job is not packed (Process 7).

## Common mistakes

| Mistake | Do this instead |
|---|---|
| One huge job card for a whole shop | Split by what the workshop builds separately (counters, busts, boxes) so progress is visible |
| Moving cards at the end of the day from memory | Tap Done when the stage really finishes; the board is the workshop's live picture |
| Fixing a QC problem without recording it | Use **Rework** with a reason; it shows in the job's history |

More detail: User manual, chapters 21 (Job cards) and 22 (Production board).
