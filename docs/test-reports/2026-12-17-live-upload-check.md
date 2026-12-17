# Live check after the 17 Dec 2026 upload

**Where:** the live site, mostrar.sabareeza.com, signed in as Nizam Nisamudeen. **When:** 17 Dec 2026, after the upload.

## The short answer

**Most of the upload works. One serious problem: no PDF can be made right now.** Quotations, invoices and job cards all show an error when you print them. Everything else that was uploaded works.

| What was uploaded | What it does | Result |
|---|---|---|
| E.4 Room templates | Draw a whole showroom in a few taps | **Works** |
| E.4 Quick fill buttons | Fill a wall with showcases, niches or corner towers in one tap | **Works** |
| Full screen fix | The Exit full screen button on the 3D view | **Works** |
| E.1 Job card | The column says "Size"; the last stage gets its tick | **Works** |
| E.3 Phone keypad | Enter on a phone keypad moves to the next box | **Works** |
| Swagger | A technical page listing the API, for developers | **Works** |
| E.2 Photo in the quotation PDF | Product photo beside each line in the PDF | **Cannot be checked:** no PDF opens (see the problem below) |
| All PDFs (quotation, invoice, job card) | Printing documents | **Broken since this upload** |

## The problem: PDFs give an error

**What you see:** you click Print or PDF on a quotation, invoice or job card and get an error page instead of the document.

**How big:** every quotation, invoice and job card PDF tried (17 documents) gives the same error. Excel downloads still work, and so does the rest of the app.

**Since when:** the PDFs worked earlier today (invoice INV/0004 was printed during task E.1), so the upload caused this.

**What is needed:** the server writes the real cause in its log file. Please send me that file (steps at the end) and I will fix it. Until then, avoid sending PDFs to customers.

![The error page shown instead of the quotation PDF](images/2026-12-17-live/10-pdf-error.jpg)

## E.4: drawing a showroom in a few taps (works)

On a new shop design for customer **Abc**, the salesperson clicks **Start from a template**, picks **Shop front** and the ready size **5,000 × 4,000 mm**, and clicks **Draw walls**.

![The template box: pick a shape and a size](images/2026-12-17-live/01-template-box.jpg)

The 4 walls appear at once with their names, the room closes, and the entrance (gold band) is in the middle of the front.

![The walls drawn from the template](images/2026-12-17-live/02-walls-drawn.jpg)

Then **Fill wall** on the back wall and one tap on **Showcases with corner towers**: a tower goes in each corner with 2 showcases between them, and 694 mm is left over.

![Fill wall with corner towers](images/2026-12-17-live/03-fill-corner-towers.jpg)

The front wall was filled with **Full showcase wall**: one showcase on each side of the entrance. The design was saved as **SD/0015**.

![The saved design SD/0015](images/2026-12-17-live/04-design-saved.jpg)

The 3D view on full screen. **Exit full screen** (top right) brings you back to the page.

![3D view on full screen](images/2026-12-17-live/05-3d-full-screen.jpg)

## E.1: job card (works)

Job card **JC/0004**: the column now says **Size** (with the real unit, here mm) and all 7 stages have their tick, the last one too.

![Job card: Size column](images/2026-12-17-live/06-job-card-size.jpg)

![Job card: every stage ticked](images/2026-12-17-live/07-job-card-stages.jpg)

## E.3: phone keypad (works)

On a phone (Add product, nothing saved): in **Sale price** the keypad's key says **Next**, and pressing it moves to **Cost price** (gold outline).

![Phone: Enter moves to the next box](images/2026-12-17-live/08-phone-keypad-next.jpg)

## Phone and dark mode (works)

The saved design on a phone in dark mode.

![Phone, dark mode](images/2026-12-17-live/09-phone-dark-design.jpg)

## Swagger (works)

The developers' API page at apimostrar.sabareeza.com/swagger opens. Using it still needs a sign-in.

![Swagger page](images/2026-12-17-live/11-swagger.jpg)

## Changed after this check: the template box now shows the room

Your feedback: in the box the salesperson picked a shape without seeing it, because the box covered the plan. Fixed on the developer PC (not on the live site yet; it goes with the next upload): the box now shows a **live picture of the room** you are picking (wall names, lengths and the entrance), beside the choices, and each shape button has a small picture of its shape.

![The new template box with the room picture](../guides/images/site-designs-47-room-template.jpg)

![U-shape: the picture follows the shape](../guides/images/site-designs-51-template-u-shape.jpg)

## Test data left on the live site

These are left for you to look at. Delete them before go-live.
- Shop design **SD/0015** "E4 live test - showroom" for customer **Abc** (CU/0006).
- From the E.1 test (already there): QT/0009, SO/0005, JC/0004, DC/0004, INV/0004.

## What I need from you

To fix the PDFs, please send me today's server log:
1. Plesk → **Files** → `apimostrar.sabareeza.com` → `logs`.
2. Download the newest file (its name ends in `20261217.log`).
3. Save it in `E:\ClaudeWorkspace\MostrarERP\` and tell me.
