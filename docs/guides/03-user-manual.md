# Mostrar ERP: User manual

| | |
|---|---|
| Who this is for | Mostrar's staff: Owner, Salesperson, Accounts |
| Version | Grows with every build task. Each finished task adds its screens here. |
| Last updated | 25 Dec 2026 (tasks H.1 to H.10) |

> **What works today:** every module in this manual, chapters 1 to 34. For the move from the Excel sheets (sign-off checklist, training sheets per role, switch-over day) see the [Go-live pack](04-go-live.md).

---

## 1. Signing in

Open the app's address in a browser (Chrome or Edge on a computer, Chrome or Safari on a phone). You see the sign-in page.

![Sign in](images/login-1-sign-in.jpg)

1. **Email or mobile number:** type either one. The mobile number can be typed any common way: `98470 12345`, `9847012345` or `+91 98470 12345`. Capital letters in the email don't matter.
2. **Password:** click the **eye** to see what you typed (handy on a phone); click again to hide it.
3. **Keep me signed in:** tick it on your own phone or laptop to stay signed in there for **30 days**. Leave it off on shared office computers: you are then signed out when you close the browser (and after 12 hours at most).
4. Click **Sign in** (or press **Enter**).

On a phone the same page fits the screen:

![Sign in on a phone](images/login-7-phone.jpg)

### If the password is wrong
The app says **"Email, mobile number or password is wrong."** It never says which one, so a stranger cannot find out whose accounts exist. The password box is cleared so you can type it again.

![Wrong password](images/login-2-wrong-password.jpg)

### After 5 wrong passwords: the account locks for 15 minutes
After 5 wrong passwords in a row, the account is **locked for 15 minutes**, even for the right password. Wait 15 minutes, then sign in again: you get 5 fresh tries. A correct sign-in also resets the count. The Owner can lift the lock sooner by resetting your password (see *Users* in chapter 3).

![Account locked](images/login-4-locked.jpg)

### Forgot your password?
Click **Forgot password?** The app explains what to do: **ask your Owner**. The Owner can set a new temporary password for you in *Settings → Users*, and you then choose your own at your next sign-in. If you are the Owner, contact the Mostrar ERP support team.

![Forgot password](images/login-3-forgot-password.jpg)

### The first time you sign in: choose your own password
New users (and the Owner after setup) were given a temporary password. The first time they sign in, the app asks them to choose their own **before anything else opens**:

![Choose your own password](images/login-5-change-password.jpg)

1. **Password you signed in with:** the temporary password.
2. **New password:** at least 8 characters, with a letter and a number. It must differ from the old one.
3. **New password again:** the same new password (the app checks that both match).
4. Click **Save new password**. The app opens.

Not ready? **Sign out** leaves without changing anything (you will be asked again next time).

### Your account menu, changing your password, signing out

Click the **round initials** at the top right. The menu shows your name, your role and your branch.

![Account menu](images/login-6-account-menu.jpg)

- **Change password:** choose a new password at any time (same page as above, with **Cancel** to go back).
- **Sign out:** ends your session on this device. Always sign out on a shared computer.

**Good to know**
- While you work, the app quietly renews your sign-in in the background, so you are not interrupted.
- **Changing your password signs you out on your other devices** (for example, your phone). The device you changed it on stays signed in.
- If your session ends while you have **unsaved changes** on a form, the app does not throw them away: a box asks for your password (**Sign in again to keep your work**), and then you carry on where you were. **Sign out** with unsaved changes asks first.
- If your session ends while the app is open and nothing is unsaved (you signed out on another device, changed your password, or 30 days passed), the app says **"Your session has ended"** and shows the sign-in page. After you sign in, it takes you back to the page you were on.
- **"This page could not be loaded"**: the app was updated while you had it open, or the internet dropped. Click **Reload**. Nothing you saved is lost.
- **"Something went wrong on this page"**: click **Reload**, or open another page from the menu. If it comes back, tell the support team what you were doing.
- If you open a page link (for example from a message) while signed out, the app asks you to sign in first and then opens that page.

---

## 2. What you can see: roles

Every person has one or more **roles**. The role decides which pages appear in your menu, what you can do on them, and whose records you see. The app starts with three roles:

| Role | Sees and does |
|---|---|
| **Owner** | Everything, including Settings. The Owner role always has full access and cannot be changed, so nobody can lock the business out by mistake. |
| **Salesperson** | Leads, follow-ups, customers, site designs, quotations (with up to **5% discount** without approval) and orders: can add and edit **their own** records. Can look at their own job cards, dispatches, invoices, receipts and reports, and at products **without cost prices**. No purchase, expenses, website or Settings. |
| **Accounts** | Invoices, receipts, outstanding, supplier bills and expenses in full. Can look at everything else in sales and purchase (all records, with cost prices). No production or Settings. |

**Your menu shows only your pages.** For example, a salesperson's menu:

![A salesperson's menu](images/perm-1-salesperson-menu.jpg)

**"Own" records** are the ones you created or that are assigned to you. A role can also see a **Branch** (your branch and any other branches you are allowed) or **All** records.

**Someone with two roles** gets everything either role allows: for example a person who is both Salesperson and Accounts can add leads *and* see all of them, with cost prices.

### If you open a page you are not allowed to see
For example, from a link a colleague sent you. The app says so and offers a way back:

![No access](images/perm-2-no-access.jpg)

Ask your Owner if you need that page. The Owner can change what each role can do in *Settings → Roles & permissions* (chapter 3); a change applies at your next click, with no need to sign in again.

### If a module is switched off
Our team can switch optional modules off for Mostrar (for example Inventory, until you start using it; chapter 11). A switched-off module disappears from everyone's menu, the Owner's too. If you open one of its pages from an old link, the app says so:

![A switched-off module](images/system-7-module-off.jpg)

Nothing is deleted: when our team switches it on again, it is back with everything in it. In *Settings → Roles & permissions* its rows show **Module off**.

### Our support team (Super Admin)
Our team's login sees only the **System** pages (and the component showcase), never Mostrar's business screens. Its audit log shows what changed and who changed it (chapter 11).

![Super Admin sees System only](images/perm-3-super-admin.jpg)

---

## 3. Settings: company, branches, users, roles, numbering, tax, lists, workflow, templates, notifications, website and audit log

Open **Settings** in the menu (Admin group). Settings has a list of sections on the left; on a phone the list becomes a row of buttons above the section. You see only the sections your role allows (by default only the Owner sees Settings).

### Company
Everything here is printed on quotations, invoices and job cards.

![Settings: company](images/settings-1-company.jpg)

1. Fill in or correct the boxes. Only **Company name** and **State** must be filled.
   - **State** decides whether invoices show CGST + SGST or IGST.
   - **GSTIN** is checked as you save: its first two digits must match the state, and its last character must be right.
   - **PAN** must match characters 3–12 of the GSTIN.
   - **PIN code** has 6 digits and does not start with 0.
2. Click **Save company**. The button only works once you have changed something. If a box is wrong, the message appears under that box.

If someone else saved the company while you were editing, your save is refused, so nobody's changes are lost. See *When a save is refused* in chapter 7.

### Logo, signature and bank accounts

![Logo and bank accounts](images/settings-2-logo-bank.jpg)

- **Logo** and **Signature for prints:** click **Upload** (or **Replace**) and choose a PNG or JPG picture of up to 1 MB. A PNG keeps a see-through background. **Remove** takes it away. A new logo shows on every PDF made from then on.
- **Bank accounts:** click **Add account** and enter the bank, branch, account number (9–18 digits), IFSC (like HDFC0001234) and, if you have one, the UPI ID.
  - You can add several accounts. The one marked **Printed on documents** appears on invoices and quotations; click **Print this one** on another account to switch.
  - The first account you add is the printed one. If you remove it, the next account takes over.

### Branches

![Branches](images/settings-4-branches.jpg)

- The list shows every branch with its code, city, state, GSTIN and status. Type in the search box to find a branch by name, code or city.
- **Add branch** opens a short form:

![Add a branch](images/settings-3-add-branch.jpg)

  - **Branch name** and **Code** must be filled. The code uses letters and numbers only (like HO or TCR) and cannot be used twice.
  - The address and phone are for your own use. Quotations, invoices and other documents print the **company's** address and phone.
  - Choose a **State** and enter a **GSTIN** only if the branch is in another state or registered separately; otherwise leave "Same as company".
- Click a branch name to edit it. Branches are **switched off, never deleted** (untick **Active**), so old records keep their branch. The last active branch cannot be switched off.

### Users
Everyone who signs in has a user here. By default only the Owner sees this section.

![Users](images/users-1-list.jpg)

- The list shows each person's name with email and mobile, role and branch, last sign-in and status. Search by name, email or mobile, or pick a **role** or **branch** to narrow the list. Switched-off users are hidden until you tick **Show switched-off users**.
- Click a column heading (Name, Last sign-in, Status) to sort; **Columns** hides columns you don't need; **Export** saves the list to Excel. See chapter 7, *Lists*.
- A yellow **Locked** badge means the person typed a wrong password 5 times. **Reset password** lifts the lock at once.
- Beside **Add user** you see how many users you have used, for example **4 of 5 users**. Only **active** users count; switched-off ones and our support team do not. When all are used, adding one more, or switching one on, is refused: *You have used all 5 users.* Switch off someone who has left, or contact the Mostrar ERP support team for more. If you have more active users than the limit, the message says how many to switch off before you can add one. Everyone you already have keeps working, and you can still edit them. No number shown means no limit.

**Add a user:** click **Add user**.

![Add a user](images/users-2-add.jpg)

1. Fill in **Full name**, **Mobile** and **Email**. The person can sign in with either the email or the mobile number, so neither can belong to another user.
2. Type a **temporary password** (at least 8 characters, with a letter and a number) and tell it to the person. At their first sign-in the app asks them to choose their own.
3. Tick one or more **Roles**. Someone with two roles gets the most generous of each right.
4. Choose the **Default branch**. If there are other branches, tick the ones the person **also works in**: "Branch" records then include those branches too.
5. Click **Save**.

**Edit a user:** click the name (or **…** at the end of the row, then **Edit**). Changes apply at the person's next click.

- **Switch someone off** (untick **Active**) when they leave. They are signed out on every device at once and cannot sign in again. Users are **never deleted**, so their history stays; tick **Active** again to bring them back.
- You cannot switch yourself off, and the **last active Owner** cannot be switched off or lose the Owner role. Make someone else an Owner first.

**Reset password:** click **…** at the end of the person's row, then **Reset password**, and type a new temporary password. The person is signed out everywhere, any lock is lifted, and they choose their own password at the next sign-in. You cannot reset your own password here; use **Change password** in your account menu.

**Rules that keep the business safe**
- Only an **Owner** can give or take away the Owner role, change an Owner's details or reset an Owner's password.
- If you let a non-Owner manage users, that person cannot change their own roles and cannot give anyone a role with rights they don't have themselves.
- That person also cannot change, switch off or reset the password of **someone who has more rights than they do**: with a new password they could sign in as that person. The box says so at once, names a right they lack, and stays grey. Ask your Owner, who can manage everyone.
- With **Branch** records, they can only give and manage the branches they work in themselves.

![Lakshmi has rights this person does not have, so only the Owner can reset her password](images/users-4-cannot-change.jpg)

### Roles & permissions
A role is a set of rights. Pick a role on the left (on a phone, from the **Role** list at the top); its rights show on the right.

![A role](images/roles-1-role.jpg)

- **Owner** always has full access and cannot be changed. **Salesperson** and **Accounts** keep their names, but you can change their rights. Roles you add can be renamed or deleted.
- **Max discount without approval** (%) and **PO approval limit** (₹): leave a box blank for "no limit". **See cost** shows cost prices, margins and supplier rates.

**The permission grid** has one row per screen, grouped by area, and one column per action: View, Create, Edit, Delete, Approve, Export, Print. A dot means the screen has no such action: only boxes that do something are shown.

![The permission grid](images/roles-2-grid.jpg)

- Ticking any action also ticks **View**. Unticking **View** clears the whole row: the screen disappears from that role's menu.
- **Records** chooses which records the role sees on that screen: **Own** (created by or assigned to the person), **Branch** (their branches) or **All**. **Dashboard** and **Reports** have no choice here and say *As each screen*: they count only the records the role sees on the screens behind them.
- Anyone who can view a quotation or a site design can also make its PDF, so those rows have no Print box.
- **Save permissions** works only once you have changed something. Changes apply at each person's next click, with no need to sign in again. **Discard changes** puts the saved rights back.

**Add a role:** click **New role**, give it a name, set the rights and click **Add role**. New roles start with no access, a 0% discount limit and a ₹0 PO limit.

**Copy a role:** open a role and click **Copy**. A new role opens with the same rights, named "… copy". Rename it, change what you need and click **Add role**. Nothing is saved until you do.

**Compare two roles:** click **Compare** and pick the two roles. Rows that differ are marked **Differs**; untick **Show only differences** to see every row.

![Compare roles](images/roles-3-compare.jpg)

**Delete a role:** open it and click **Delete**. A role can only be deleted when nobody has it; otherwise the app names the people who still do. The starting roles cannot be deleted.

If you let a non-Owner manage roles, they cannot change a role they have themselves, and cannot give a role rights they don't have.

### Numbering
Every document gets its number from here: leads, customers (the customer code), shop designs, quotations, sales orders, job cards, delivery challans, invoices, receipts, credit notes, purchase orders, goods receipts and supplier payments. The app gives each number out itself when the document is saved. Two people saving at the same moment never get the same number, and a save that fails does not leave a gap. By default only the Owner sees this section.

![Numbering](images/settings-5-numbering.jpg)

- The list shows each document's **Format** and the **Next number** the next document will get.
- Every document starts with a short prefix and 4 digits: LD, CU, SD, QT, SO, JC, DC, INV, RC, CN, PO, GRN and SP (QT/0001, INV/0001 …).
- Click a document name to change it:

![Change a document's numbering](images/settings-6-numbering-edit.jpg)

  - **Format**: type the prefix and add `{SEQ:4}` where the number goes. 4 means at least 4 digits (0001). After 9999 the number simply grows (QT/10000). `{BR}` adds the branch code (QT/HO/0001). Use only letters, digits and / - _ . in the format.
  - Two documents cannot have the same format.
  - **Next number**: where counting continues. Use it once when you start, to carry on from your old numbers (for example 88 if your last invoice was INV/0087). Only the **Owner** can change it, and never to a number already used. The line under the box shows the next number as it will look.
  - If you change the format after documents were numbered, they keep their old numbers. New documents use the new format.
  - **Invoice** and **credit note** numbers may be at most **16 characters**: that is the GST rule. A longer format is refused.
- **Separate number for each branch**: tick it when each branch should count on its own. The format must then contain `{BR}`. Each branch gets its own next number, and counting carries on after the highest number used so far, so no number repeats. Save first, then open the document again to set each branch's next number.

![Quotations numbered per branch](images/settings-7-numbering-branches.jpg)

On a phone, each document is a short row:

![Numbering on a phone](images/settings-8-numbering-phone.jpg)

### Tax
GST rates, HSN/SAC codes and the rounding rule. By default only the Owner sees this section.

![GST rates](images/tax-1-rates.jpg)

**GST rates**
- A new install has 0%, 5%, 18% and 40% switched on, and 12% and 28% switched off (kept for old documents).
- **Add rate** adds a rate, like 3 or 0.25 (at most two decimals).
- Click a rate to switch it on or off, or to change its %.
- The **Used** column says whether a rate is used: by an HSN code today, by quotations and invoices later. **A rate in use keeps its %**: to change a rate, add the new one and switch the old one off. Old documents keep the tax they had.
- The bin icon deletes a rate that is not used yet. A used rate has no bin: switch it off instead.

**Rounding**
- Choose **Nearest rupee** (the starting choice) or **No rounding**, then **Save rounding**.
- It applies to the grand total of quotations, orders and invoices. A "Round off" line shows the difference.
- A change applies to documents saved after it. Saved documents keep their totals.

**HSN / SAC codes**

![HSN and SAC codes](images/tax-2-hsn.jpg)

- The list starts empty: add the codes Mostrar uses (ask your accountant which codes and rates apply).
- **Add code**: the code (4, 6 or 8 digits, spaces are fine while typing), a short description, and the **usual GST rate** that new lines with this code start with. Codes starting with 99 are **SAC** codes (services, such as installation); the others are **HSN** codes (goods). The form tells you which one you typed.

![Add an HSN or SAC code](images/tax-3-hsn-dialog.jpg)

- Search by code or description. Tick **Show switched-off codes** to see codes that are switched off.
- A code can't be added twice. A code that is used can only be switched off, not deleted.

### Lists
The choices shown in drop-downs across the app: units, product categories, models, finishes, colours, lead sources, lost reasons, payment modes, expense heads, material categories and prop types. (The transporter has no list: type the name on the delivery challan.) By default only the Owner sees this section.

![The Finishes list](images/lists-1-finishes.jpg)

- Choose the list in the first box. The number in brackets is how many items are switched on.
- A new install starts with units (Nos, Set, Pcs, Sqft, Mtr, Kg), the 8 product categories (Necklace bust, Counter set part, Ring/bangle tray, Earring stand, Specialty stand, Box/packaging, Window display, Other), finishes (Velvet, Suede, Leatherette, Marble print), lead sources (Instagram, WhatsApp, Website, Exhibition, Referral, Walk-in, Other), payment modes (Cash, UPI, Bank transfer, Cheque, Card) and lost reasons (Price too high, Chose another supplier, Delivery time too long, No reply, Plan dropped). Models (for example *UVI Neck*, used on products, chapter 15) and the other lists start empty. **Prop types** (Necklace, Earring, Jumka, Kada, Bracelet, Bangle, Ring, Chain, Other) appear the first time the Design library is opened (chapter 17).
- **Add** (the button names the list, for example **Add finish**): a name and, if you like, a short code (saved in capitals). A name or code can't repeat within a list.
- Click a name to rename it, change its code, or switch it off. Switched-off items stay on old records but can't be chosen for new ones. Tick **Show switched-off items** to see them.
- **Order**: the up and down arrows move an item one place. Drop-downs show the items in this order. The arrows are hidden while you search.
- The bin icon deletes an item that is not used anywhere yet. Once leads, quotations and so on use an item, it has no bin: switch it off instead.

On a phone, each item is a short row with its arrows and bin:

![Lists on a phone](images/lists-2-phone.jpg)

### Workflow
How the work flows: a few rules, the production stages, and your own names for statuses. By default only the Owner sees this section.

![Workflow rules](images/workflow-1-rules.jpg)

**Rules** (one **Save settings** button, greyed out until you change something)
- **Quotation valid for (days)**: a new quotation's validity date is this many days after its date. Starts at 15.
- **Advance before production (%)**: the share of the order value that must be paid before a job card can start. Starts at **0 = no rule**. Once you set a %, nobody can start production below it, not even the Owner.
- **Allow negative stock**: off at the start, so stock can't go below zero.
- **Open leads need a next follow-up date**: on at the start, so an open lead can't be saved without one.
- **Largest attachment (MB)**: the biggest photo or PDF that can be attached to a record. Starts at 10 MB; you can set 1 to 50.

**Production stages**

![Production stages](images/workflow-2-stages.jpg)

- A new install starts with Material issue (½ day), Cutting / CNC / laser (2 days), Assembly (2), Wrapping (4), Finishing (2), QC (½) and Packing (1).
- **Add stage**: a name and the standard days, in half-day steps (0.5, 1, 1.5 …). New stages go to the end.
- The up and down arrows move a stage one place. Job cards follow this order.
- Click a stage name to rename it, change its days, tick **QC check**, or switch it off. Switched-off stages are skipped on new job cards. At least one stage must stay on.
- **QC check**: on the Production board a stage with this tick gets **Pass / Rework** instead of **Done**. A new install ticks the QC stage. Renaming the stage keeps the tick.
- These days also decide when a job is **late** (chapter 22, *Late jobs*).

![The QC check tick on a stage](images/production-6-qc-setting.jpg)
- The bin icon deletes a stage that no job card uses. Once job cards use a stage, switch it off instead.

**Fewer taps in the workshop: three stages instead of seven.** Same 12 days, set once by the Owner:

1. Click **Material issue**: change the name to **Making** and the days to **8.5**. **Save**.
2. Leave **Finishing** as it is (**2** days).
3. Click **QC**: change the days to **1.5** and check that **QC check** is ticked. **Save**.
4. Switch off **Cutting / CNC / laser**, **Assembly**, **Wrapping** and **Packing** one by one.

New job cards then go Making → Finishing → QC, and a **Pass** at QC means packed. Job cards already made keep their seven stages until they are finished.

**Status names**

![Status names](images/workflow-3-status-names.jpg)

- Choose a record (Lead, Quotation, Design, Sales order, Job card, Purchase order, Invoice, Shop design). Each status has a box with its standard name in grey.
- Type a new name (for example "Order received" instead of "Won"), then **Save status names**. Leave a box empty to keep the standard name.
- Only the name shown changes. The steps and their order stay the same. Two statuses of one record can't have the same name.

### Templates
What printed documents show, and ready-made texts for customer messages. By default only the Owner sees this section.

![Print layout](images/templates-1-print.jpg)

**Print layout**
- Choose the document: Quotation, Tax invoice, Delivery challan, Receipt, Credit note, Purchase order or Job card. Each one shows only the options it uses:

| Document | Logo position | Signature | Bank details | Terms | Footer |
|---|---|---|---|---|---|
| Quotation | Yes | Yes | Yes | Yes | Yes |
| Tax invoice | No | Yes | Yes | No | Yes |
| Delivery challan | No | Yes | No | Yes | Yes |
| Receipt | No | Yes | No | No | Yes |
| Credit note | No | Yes | No | No | Yes |
| Purchase order | Yes | Yes | No | Yes | Yes |
| Job card | No | No | No | No | Yes |

- **Logo position** (Left, Centre or Right), **Show signature** and **Show bank details** (the bank account marked for printing in Settings → Company).
- **Terms and conditions** (one per line) and a short **Footer**.
- A new install starts with the bank details on quotations and invoices, a signature on everything except the job card, and two quotation terms: colours may vary from screen renders, and validity until the date shown. Installs made before 31 Dec 2026 also start with a production time line and a packing and transport line: delete them here if you do not want them. Quotations already made keep their own terms.
- A change shows on the next PDF you make. Quotations and purchase orders already made keep the terms saved on them.

**Message texts**

![Message texts](images/templates-2-messages.jpg)

- Choose the message: **Quotation sent**, **Dispatch** or **Payment reminder**.
- Each has a short **WhatsApp text**. **Quotation sent** also has an **Email subject** and a longer **Email text**; the other two only open in WhatsApp.
- Words in curly brackets are **blanks**, filled in when the message is sent: `{CustomerName}`, `{DocNo}`, `{Amount}`, `{Link}`, `{CompanyName}`, plus `{ValidUntil}` (quotation) or `{DueDate}` (payment reminder).
- Click a blank under **Insert a blank** to put it where the cursor is.
- The previews on the right show the texts with example values.
- A misspelt blank (like `{Custmer}`) or one that belongs to another message is shown in red and can't be saved.
- The texts are used by the send buttons on the quotation, by **WhatsApp** on the delivery challan and by **WhatsApp** on Outstanding.

### Notifications
Who is told when something needs attention. By default only the Owner sees this section.

![Alerts](images/notifications-1-alerts.jpg)

- The list shows each alert, when it is sent, who gets it, and whether it is on. Alerts show under the bell and on the Dashboard, and are checked once an hour.
- A new install has every alert **on**, with these timings: quote expiring 2 days before the validity ends, design waiting after 3 days without an answer, delivery date at risk 3 days before the promised date, payment overdue 1 day after the due date.
- Click an alert's name to change it:

![Change an alert](images/notifications-2-edit.jpg)

- **On**: switched-off alerts are not sent to anyone.
- **Days before / Days after** (only for alerts that have a timing). 0 = on the day itself.
- **Goes to**: the **Person responsible** (the person the lead, quotation or order is assigned to; for *Payment overdue* the customer's salesperson), any roles, and any named people. An alert that is on needs at least one.
- The alerts for **follow-ups, expiring quotations and designs waiting** work now and appear in the **bell** (see "The bell" in chapter 4). Late jobs, delivery at risk, low stock and overdue payments work too.
- Alerts show in the app only; no email or WhatsApp copy is sent.

On a phone, each alert is a short row:

![Alerts on a phone](images/notifications-3-phone.jpg)

### Website
Website enquiries: who gets them, and the key the website needs. By default only the Owner sees this section (it uses the **Company and branches** right).

![Settings → Website](images/settings-9-website.jpg)

- **Website leads go to**: the person who gets every lead that comes from the website's Enquiry form. Leave it on **First active Owner** to give them to the Owner. If the person you pick is later switched off, the first active Owner gets the leads instead, so none is lost. Click **Save settings**.
- **Enquiry key**: click **Make key** once. The website sends this key with every enquiry, so only your website can add leads. **Copy key** copies it; give it to whoever updates the website (see the installation guide, *Connecting the website's Enquiry form*).
- **Make new key** asks first, then makes a new key. The old key stops working at once, so the website must be given the new one, or its enquiries are refused.
- **Website form sends to** shows the address the website posts to. It works only once the ERP is on a server the internet can reach.

### Audit log
Who changed what, and when. Every add, edit and delete in your company is kept here forever, with the old and new values. By default only the Owner sees this section; give it to another role in **Roles & permissions** (row **Audit log**) only if that person may see costs and prices, because it shows every old and new value.

![Settings → Audit log](images/settings-10-audit.jpg)

- **Filters:** search inside the old and new values, the person, the module, the kind of record, the action (Added, Edited, Deleted), a record number and the dates. **Clear filters** resets them.
- Click the **date** of a row to see each field's old and new value. **All changes to this record** shows that one record's history.
- **Export** gives an Excel file of all rows that match the filters (needs the Export tick on the Audit log row).
- **Support team** means a change made by our support team (for example switching a module on or off). **System** means a change made by setup.

### No financial years
The app has no financial years to set up. Document numbers simply keep counting (INV/0001, INV/0002 …), and reports use **from** and **to** dates that you choose.

---

## 4. The screen at a glance

![The app on a desktop: Money in, with its four tabs](images/menu-1-tabs.jpg)

| Part | What it does |
|---|---|
| **Menu** (dark left panel) | Everything you may open, in groups: Overview, Sales, Operations, Finance, Insights, Admin. Pages that belong together share one item and are **tabs** at the top (see *The menu and its tabs*). Where you are is marked in gold. |
| **Top bar** | Where you are (for example *Dashboard › Sales › Quotations*), search, your branch, notifications, connection status, theme and your account menu (your initials) |
| **Search** | Finds customers, leads, mobile numbers and document numbers. See below. |
| **Connection dot** | Green **Connected** = the server is reachable. Amber **Reconnecting** = check the internet or the server. |
| **Page** | The module you opened |

### The menu and its tabs
Some menu items hold a few pages that belong together. Click the item, then pick the page from the **tabs** above the title.

| Menu item | Tabs |
|---|---|
| **Catalogue** (Sales) | Products · Design library |
| **Production** (Operations) | Board · Job cards · Dispatch |
| **Stock & buying** (Operations) | Materials · Purchase orders · Goods receipts · Suppliers |
| **Money in** (Finance) | Outstanding · Invoices · Receipts · Credit notes |
| **Money out** (Finance) | Payables · Supplier bills · Supplier payments · Expenses |
| **Settings** (Admin) | Settings · Data import |

- You see only the tabs your role allows, and the item opens on the first of them. With only one page to see there is no tab row: for Accounts, **Production** opens Dispatch.
- The tabs are on the lists. Inside one invoice, job card or bill they are away; the links above its title take you back to the list.
- On a phone the tabs go to a second line when they do not fit, so you always see them all.
- Old links and bookmarks still open the same page.
- Many older pictures in this manual still show the long menu of before. The pages in them are the same.

| Tabs on a phone | Tabs in dark mode |
|---|---|
| ![Money out on a phone](images/menu-2-tabs-phone.jpg) | ![Production in dark mode](images/menu-3-tabs-dark.jpg) |

### Search
Click the search box in the top bar, or press **Ctrl+K** (or **/**) anywhere. Type at least 2 letters: a name, part of a mobile number, or a document number such as QT/0012.

![Search](images/app-search.jpg)

- Results appear as you type, grouped by kind (Customers, Leads, Quotations…), up to 5 of each.
- Click a result, or use the **arrow keys** and **Enter**. **Esc** closes the search.
- You only see records you are allowed to see.
- On a phone, tap the magnifying glass at the top.
- Today it finds **leads** (by showroom, contact, mobile number or lead number). Customers and each kind of document are added as they are built.

### The bell
The **bell** in the top bar shows what needs you. A red number is how many alerts you have not read yet.

![The bell](images/alerts-1-bell.jpg)

- Click the bell to see your alerts, newest first. Click one to open that lead or quotation; it is marked read.
- **Mark all read** clears the number.
- The app checks **once an hour** (and when the server starts), so a new alert can take up to an hour to appear.
- Alerts today: **Follow-up due** (on the date, then "2 days late", "3 days late"… in the same line, which turns unread again each day), **Quote expiring** (the number of days before the end that you set in Settings → Notifications) and **Design waiting for approval** (a design sent with no answer for the set number of days). Stock adds **Low stock** (an active material at or below its minimum stock; goes to the Owner and opens the material). Production adds two more: **Job late** (a job that shows **Late** on the production board; goes to the Owner) and **Delivery date at risk** (an order whose promised date is within the set number of days, or already passed, while a job card is not yet Packed; goes to the Owner and the order's salesperson; the line shows the days left and changes daily). Orders on hold or cancelled are not chased.
- An alert **goes away by itself** when the work is done: the follow-up is logged and moved on, the quotation is answered or expired, the design is approved or changes are asked, the job is back on time or packed, the material is above its minimum again.
- Who gets it follows **Settings → Notifications**: the person responsible, and any roles or named people ticked there. Switch an alert off there and it stops, and open ones go away.
- On a phone the bell opens a panel across the screen, the same way.

### Typing numbers on a tablet or phone
Every box for a size, quantity, price, amount or count opens the **number keypad**, not the full keyboard.

- The keypad's Enter key says **Next**: tap it to jump to the next box (on a computer, **Enter** does the same). Read-only boxes and tick boxes are skipped.
- On the last box it says **Done** (or Go): tapping it saves, the same as the Save button, as before.
- The box you are typing in stays visible: if the keypad or the Save bar would cover it, the page scrolls it up to the middle.
- Name and note boxes keep the normal keyboard, and Enter there works as before.

### Make the menu smaller or bigger
Click the **panel icon** at the top left of the top bar. The menu shrinks to icons only; point at an icon to see its name. Click again to show the names. On smaller laptops the menu starts as icons only.

![Menu as icons only](images/app-sidebar-rail.jpg)

---

## 5. Light and dark mode

Click the **monitor / sun / moon** button in the top bar:
- **Monitor**: follows your computer's setting (default)
- **Sun**: always light
- **Moon**: always dark

![Dark mode](images/app-dark-mode.jpg)

---

## 6. On a phone

The app works on a phone. Tap **☰** (top left) to open the menu, then tap a page.

| Menu on a phone | Page on a phone |
|---|---|
| ![Phone menu](images/app-phone-menu.jpg) | ![Phone page](images/app-phone-page.jpg) |

**Lists on a phone:** each record is a short row of two or three lines. Tap anywhere on the row to open it.

**Made for fingers:** on a phone or tablet the buttons and boxes are larger than on a computer with a mouse, and the page does not zoom in when you tap a box.

---

## 7. Lists, tables, record pages and forms

Every module works the same way.

### Lists

![A list with search, filters, export and paging](images/app-table.jpg)

- **Search box:** type part of a name; capital letters don't matter ("lakshmi" finds "Lakshmi Jewellers").
- **Filters** sit beside the search. On a phone they are folded away with **Columns** and **Export**: tap **Filters** to open them under the search. The number on the button says how many filters are on. **Clear filters** appears when something is filtered and resets the search and filters.
- **Dates:** tap the dates button and pick **This month**, **Last month**, **Last 3 months** or **All dates**. For other dates, fill in **From** and **To** in the same box.

![The dates button, open](images/app-dates-filter.jpg)

- **Column headers with arrows:** click to sort; click again to reverse. The whole list is sorted, not just the page you see.
- **Columns:** tick or untick the columns you want to see. The name column always stays.

![Choose columns](images/users-3-columns.jpg)

- **Export:** saves the list to an Excel file. The file holds **every row that matches your search and filters** (all pages), in the same order, with the **columns you see**. Up to 10,000 rows at once; narrow the list if there are more. The button shows only if your role has the **Export** right for that screen.
- **The list remembers you:** your last search, filters, sort, rows per page and columns stay set when you come back, **on that computer or phone**. Click **Clear filters** to start again.
- **Bottom bar:** how many rows there are, rows per page, and next and previous page.
- **Long lists stay easy to use:** as you scroll down, the **search and filters** and the **column headings** stay at the top under the menu bar, and the **bottom bar** stays at the bottom of the screen, so you never scroll back to search, sort or change page. (On a phone the search and filters stay above the list and the bottom bar sits after the last row.)

![Scrolling a long list: the search, the headings and the page bar stay in view](images/app-sticky-list.jpg)
- **Status badges:** grey = draft or new, navy = sent or in progress, amber = waiting or due soon, green = done or paid, red = late, overdue or cancelled, gold = featured.
- **On a phone** each record is a short row: the name, the amount and the status first. Tap anywhere on it. Sorting follows the last sort chosen on a bigger screen.

![A list on a phone: the filters are behind one button](images/app-list-phone-filters.jpg)

### Record pages (a lead, a quotation, an order…)

![A record page](images/app-detail-page.jpg)

- **At the top:** the path back (for example *Sales › Quotations › QT/0012*), then **who it is about, in large letters** (the customer, supplier, material or product). Under the name: the number, the status and up to three facts you ask for most, for example *Total*, *Balance* and *Promised* on an order.
- **A very long name** stops after two lines. **Full name** opens the rest, **Shorter name** closes it.
- **The browser tab** says the number too, so you find the right tab when several are open.
- **The name, number, status and facts stay at the top** while you scroll down. On a computer the buttons (**Edit**, **PDF**…) stay there too. On a phone the buttons are one row under the heading that scrolls away with the page; push the row sideways when there are many.
- **The page remembers your tab:** each kind of record (order, quotation, invoice…) opens on the tab you used last on that computer or phone. Job cards still open on *Components* while they are Open and on *Stages* after that.

![Scrolled down a customer: the name, number and facts stay at the top](images/app-sticky-detail.jpg)
- **Progress dots** show where the job is. On an order: Confirmed → In production → Ready → Dispatched → Installed → Closed. Done steps are gold. On a phone the row slides by itself so the current step is in view.
- **The line under the heading always says what happens next** (see *What next?* below), with the page's one dark button. Things you need rarely are under **More**.
- **Left:** tabs with the record's details, its **Activity** and its **Attachments**. **Right:** a summary card. On a tablet held upright and on a phone the tabs (or the drawing) come first and the summary is below them.
- **Activity:** choose **Note** or **Call**, type what happened and click **Add note** / **Add call**. Status changes and files added or removed appear by themselves. Newest is at the top; **Show more** loads older lines. A saved note **cannot be changed or deleted**: to correct one, add a new note.
- You can add notes and files only if you are allowed to edit the record; otherwise you can read them.

**What next? The line on every record page**

Under the heading of every record there is one line. You never have to remember the next step. It is one of four:

- **Next:** what you can do now, with the dark button for it.
- **Waiting for** somebody else, for example *Waiting for Accounts*. You have nothing to do here. The name is the role that may do it (Settings → Roles & permissions).
- **All done.** Nothing is left on this record. A button takes you on, for example to its order.
- **Stopped.** (grey, without a tick) This record goes no further: the order was cancelled, the lead was lost, the customer said no, or it was switched off. The words say which, and what you can still do.

![Next, on a customer whose payment is overdue](images/next-1-customer.jpg)

![Waiting for somebody else](images/next-2-waiting.jpg)

![All done here, and what the order needs](images/next-3-done.jpg)

![A cancelled order says Stopped](images/next-5-stopped.jpg)

| Page | What the line leads you through |
|---|---|
| **Lead** | New shop design → Open design or New quotation → Follow-up done. Won opens the customer |
| **Customer** | Money is overdue: use the free credit first, if there is any, then **Receive payment** (for people who may receive it). Else **New shop design** |
| **Shop design** | **Edit design** until something from us stands in it → **Make quotation** → then it follows the quotation |
| **Quotation** | Send → Customer said yes → Open the order (chapter 16) |
| **Order** | Every step from the advance to the last payment, with **Use credit** before **Receive payment** when the customer has free credit (chapter 19) |
| **Job card** | Start → each stage → QC check. Packed: what the order needs next |
| **Challan** | **Dispatch**, then what the order needs next |
| **Installation** | **Fitted**, then what the order needs next |
| **Invoice** | **Raise invoice** → **Use credit** if the customer has free credit → **Receive payment** → what the order needs next |
| **Credit note** | All done, with **Back to the invoice**. When the goods must be billed again: **Make invoice** |
| **Purchase order** | Approve (or Send for approval) → Send on WhatsApp → Receive goods |
| **Goods receipt** | **Post to stock** → **Make supplier bill** |
| **Supplier bill** | **Pay supplier** until it is paid |
| **Supplier payment, expense** | All done, with the way on |
| **Material** | **Order this** when stock is low. If it is on a purchase order already, the line names that order, so nobody orders it twice |

Products, suppliers, settings and reports have no such line: nothing is ever waiting there.

**The page did not open?** Two messages are possible:

- *The server did not answer as it should.* Check your internet, then tap **Try again**. Nothing is lost.
- *It may have been deleted, or you may not have access to it.* Go back to the list, or ask the Owner.

The dashboard and the lists have **Try again** as well.

![A page that could not be opened, with Try again](images/app-try-again.jpg)

**An empty list** tells you how its first record is made, with the button for it. If you may not make it, it says who does.

![An empty list](images/next-4-empty.jpg)

**Attachments**

![Attachments](images/app-attachments.jpg)

- Drop photos or PDFs on the box, or click **Choose files**. Only **JPG, PNG, WebP and PDF**, up to the size set in Settings → Workflow (10 MB at the start). Photos from your phone are made smaller before they are sent, so they go up quickly.
- Click a file name to open it in a new tab; the arrow button downloads it.
- The bin button removes a file. It shows for the person who added the file and for anyone who can edit the record. Removed files are hidden, never erased, and the audit log keeps a record.
- On the server each file is kept in a folder named after its record (for example the product code, the site design number and revision, or the order number), under the name it was uploaded with. Our support team can find it there by hand if ever needed.

**Messages in the corner**

Short messages such as "Company saved" show at the bottom right for **3 seconds**, at most three at a time (the oldest leaves first). Error messages stay for **8 seconds** (close them sooner with the ×), so they never follow you to the next page. A message with an **Undo** button (for example after removing a wall in a shop design) stays for **12 seconds**. On a page with a Save bar, messages show just above it, so they never cover **Save**.

**Add and Edit pages need the right**

An Add or Edit page opens only for people whose role may add or edit on that screen. Anyone else who opens its address (for example from a saved link) sees "You don't have access to this page".

**Printed documents (PDF)**

- On every printed document (quotation, purchase order, invoice, credit note, delivery challan, job card) the **signature lines sit at the bottom of the last page**, after the totals, the amount in words and the terms. When the lines fill the first page, the totals and signatures move to the next page together; the signature never starts a page on its own.
- Every printed document that lists items shows a **small photo beside each item** (chapter 16, *Item photos*). The rows are a little taller for it, so a long document may run to one more page.
- Each time a document's PDF is made (PDF, Print, or the customer opening the link), the app also **keeps a copy on the server** in a folder by document type and number, for example `documents/quotations/QT-0002/QT-0002-v2.pdf` or `documents/invoices/2026-27/INV-0001.pdf`. A new print replaces the earlier copy of the same document, so the latest print is always there. Each quotation version and each design revision has its own copy. Cancelled documents keep their copy; a draft invoice (no number yet) is not kept; Excel exports and reports are not kept. These copies are backed up every night with everything else.

### Long forms

![A long form with the Save bar](images/app-long-form.jpg)

- Big forms are split into cards. The **Save** and **Cancel** buttons stay at the bottom of the screen while you scroll. "Unsaved changes" shows once you change something.
- On the **quotation**, **purchase order** and **supplier bill** forms the Save bar also shows the **Total** as you type the lines, so you can see it without scrolling down to the totals.
- If you try to leave the page before saving, the app asks **Leave without saving?** Choose **Stay on this page** to go back and save.

### If the internet drops while you type

An open form stays as it is. When the internet comes back, or when someone else changes the same record, what you typed is still there. Only a page that has nothing to show yet loads again by itself.

### When a save is refused

- The reason is always shown at the top, and beside the box when that box is on the screen. In the payment boxes it stands beside the right invoice or bill.
- **This record was changed by someone else after you opened it**: your save would have written over theirs. Copy what you typed, press **Cancel** and open the record again. You then see their version, and can add yours.
- When something is missing in the Settings (the company's GSTIN, an HSN/SAC code, a bank account), the message has a link to the right page. It opens in a new tab, so your work stays open. If you may not change that page, the message says to ask your Owner.

![No bank account yet: the box links to Settings → Company](images/forms-1-no-bank.jpg)

## 8. Windows that pop up (dialogs)

![A dialog](images/app-dialog.jpg)

The first box is ready to type in. **Enter** in a box saves, the same as the window's main button (in a big text box Enter starts a new line instead). **Esc**, **Cancel** or **×** closes the window without saving. A click or tap beside the window does **not** close it, so a slip of the finger never loses what you typed. Buttons that can't be undone are red and say exactly what they do (for example "Cancel invoice").

## 9. Using the keyboard
- **Tab** moves to the next box or button; **Shift+Tab** goes back.
- The first **Tab** on any page shows **Skip to content**, which jumps past the menu.

![Skip to content](images/app-skip-link.jpg)

---

## 10. First-time setup (done once, by our team)

The very first time the app is opened, it shows the setup wizard instead. See the [installation guide](01-installation-guide.md).

---

## 11. System (our support team only)

Only our team's Super Admin login sees **System**; Mostrar's staff never do, the Owner included (the Owner has their own copy of the audit log in **Settings → Audit log**, chapter 3). It has five parts, in a side list like Settings (chips on a phone).

### Audit log
Every add, edit and delete, with who did it, when, and the old and new values. Kept forever.

![Audit log](images/system-1-audit.jpg)

- **Filters:** search inside the old and new values, the person, the module (Company & branches, Users & roles, Numbering, Tax & lists, Workflow & templates, Feature switches), the kind of record, the action (Added, Edited, Deleted), a record number, and the dates (India time). **Clear filters** resets them. A company picker appears only when there is more than one company.
- **Sort:** click the **When**, **Record** or **Action** heading (newest first at the start). 25 rows per page; the server does the paging.
- **Columns** and **Export** work as in every list: the Excel file holds all rows that match the filters.
- **Changed** lists the fields an edit touched. "System" means a change made by setup, before anyone signed in.
- Click the **date** of a row to see its values:

![One change: old and new values](images/system-2-audit-change.jpg)

Old values are struck through; "—" means empty. **All changes to this record** filters the list to that one record's history.

### Errors
Every unexpected server error, with the time, the person, the company, the request and the message. Staff only see "Something went wrong" and a **trace id**; search for that trace id here to find their error. Click the date for the technical details. Errors are kept **30 days**, like the server's log files.

![Errors](images/system-3-errors.jpg)

### Feature switches
Switch Mostrar's **optional** modules on or off: Site designer, Inventory & purchase, Supplier bills & expenses and Reports. Everything starts **on**. The main flow (leads, customers, quotations, orders, job cards, dispatch, invoices, receipts, products, dashboard, settings) is always on: without Dispatch no order could be sent and closed. Suppliers are added in Inventory & purchase, so switch it off together with Supplier bills & expenses, not alone. With Inventory & purchase off, low-stock alerts stop and leave the bell within an hour.

![Feature switches](images/system-4-switches.jpg)

**Switch on** works at once. **Switch off** asks first, because everyone at the company, the Owner too, loses the module from their menu at their next click:

![Switch off?](images/system-5-switch-off.jpg)

Nothing is deleted, and the change is written to the audit log (module *Feature switches*).

### User limit
The most users a company can have **active** at once: **5** from the start. Type a new number (1 to 1000), or leave the box empty for **no limit**, and click **Save**. It works from the next user added. Switched-off users and our own team do not count. A number below the users already active signs nobody out, but none can be added or switched on until enough are switched off. Only our team sees and changes the number; the Owner sees *4 of 5 users* in Settings → Users. The change is written to the audit log (*Company profile*).

![User limit](images/system-9-user-limit.jpg)

### Info
What is installed: the version of the screens and of the API, whether every uploaded file is right, environment, .NET runtime, operating system, database type, version and name, the last database update (and any not yet applied), server time in India time and UTC, how long the server has been running, and how many companies and active users there are. **Refresh** reads it again.

![System info](images/system-6-info.jpg)

**After every upload, look here first.** *Screens files* and *API files* compare each file on the server with the list that came with the release:
- **All files right** (green): the upload is complete.
- **A red box** names each file that is **missing** or **different** (an old copy, or damaged). Upload those files again, then click **Refresh**.
- **Not the same release as the API** (yellow): the screens and the API come from different versions. Press **Ctrl+F5** first; if it stays, one of the two was not uploaded.
- *No list of files with this version*: a test or development copy; nothing to compare.

![One screen file is missing and one is an old copy](images/system-8-wrong-files.jpg)

---

## 12. Leads

A **lead** is an enquiry: a showroom that has asked about Mostrar's displays, by Instagram, WhatsApp, the website, at an exhibition, through a referral or by walking in. The salesperson saves it as soon as it comes in, then follows it up: visit the shop, make the 3D design, send the quotation. Open **Leads** in the menu (Sales).

A **Salesperson** sees only their own leads. The **Owner** (and anyone whose role sees all leads, such as Accounts) sees everyone's. Accounts can look but not change.

### The leads list

![Leads](images/leads-1-list.jpg)

- At first the list shows the **open leads**: everything not yet Won or Lost, newest first. Use the **status** box to see one status (for example only *Quoted*), the Lost or Won leads, or **All leads**.
- Search by showroom, contact, mobile number or lead number. Pick a **source** to see, for example, only the Instagram enquiries. The Owner can also pick a **salesperson**.
- A **Next follow-up** date in red has passed: that lead is overdue for a call or visit.
- Sort, choose columns and export to Excel as in every list (chapter 7, *Lists*). Export is for the Owner by default.
- On a phone each lead is a short row:

![Leads on a phone](images/leads-6-phone.jpg)

### Leads from your website
When someone fills the **Enquiry** form on the website, a lead appears here by itself:

![A lead from the website](images/leads-7-website-lead.jpg)

- **Source** is *Website*, the status is *New* and the **next follow-up is today**, so it shows under *Today* in **My follow-ups** (chapter 13).
- It goes to the person chosen in **Settings → Website** (or the first active Owner).
- **Showroom** is the store name the visitor typed; if they left it blank, it is their own name, so correct it after the call. **State** is the company's state; **City** is empty (the website asks for "store name and city" in one box).
- **Notes** hold the project type, the items ticked under *Interested in* and the visitor's details. The **Activity** line *Website enquiry* is by *System*.
- If the mobile number already has an **open lead**, no second lead is made: the enquiry is added as a note in that lead's Activity, and its follow-up moves to today.
- If the mobile number belongs to a **customer**, a new lead is made and its notes start with *Existing customer CU/… – name*.

### Add a lead
Click **Add lead**.

![Add a lead](images/leads-2-add.jpg)

1. Type the **Showroom name** and pick the **Source** (where the enquiry came from; the list of sources is in Settings → Lists).
2. Type the **Contact name** and **Mobile**. **Email** and **City** are optional.
3. **State** starts as your branch's state; change it if the shop is elsewhere.
4. **Assigned to**: a Salesperson's leads are always their own. The Owner can give the lead to any salesperson. The list shows only people whose role can edit leads (Owner and Salesperson at the start, not Accounts); a customer's **Assigned to** uses the same list.
5. Pick the **Next follow-up** date: when you will call or visit next. **Tomorrow**, **3 days** and **1 week** under the box fill it with one tap. It is needed on every open lead (Settings → Workflow can switch this rule off), and it can't be in the past.
6. Add **Notes** if useful (what they asked for, the best time to call), then click **Add lead**. The lead gets its number (LD/0001, LD/0002…) and opens.

Sizes, counters and prices are **not** typed here: they come later from the shop design and the quotation.

**Same mobile number?** If the number is already on another lead, the app tells you before saving:

![Mobile number already on a lead](images/leads-3-duplicate.jpg)

Check it is not the same enquiry (click the name to open that lead, if it is yours). If it is a different shop, click **Save anyway**. (The same box also warns when the number belongs to a **customer's contact**; see chapter 14.)

### A lead's page

![A lead](images/leads-4-lead-page.jpg)

- At the top: the lead's name, with its number, **status**, **Contact**, **Follow-up** date (with *Overdue* when it has passed) and **Assigned to** under it. Below that, the steps **New → Contacted → Requirement taken → Quoted → Won**.
- **Summary** on the right: contact, mobile (tap it on a phone to call), email, place, source, who it is assigned to, the next follow-up and who added it. **Notes** sit below.
- **Activity**: log a **call**, **visit**, **WhatsApp** message or **note** after every conversation. Status changes are added here by themselves. Lines can't be changed once saved; add a new one to correct a mistake.
- **Attachments**: add photos of the shop or a PDF (chapter 7, *Record pages*).
- **The line under the heading says the next step** (chapter 7, *What next?*), with its dark button: **New shop design** on a new or contacted lead, **Open design** (or **New quotation** when there is no design) once the requirement is taken, and **Follow-up done** once it is quoted, while you wait for the answer. **Convert to customer** is under **More**. A lost lead says **Stopped**: use **Change status** if they ask again.
- **Follow-up done** (chapter 13) logs what happened and sets the next date in one step. **WhatsApp** opens a chat with the contact.
- **More** holds the rest: **Edit** changes the details and **Change status** changes the status by hand.
- **Convert to customer** (chapter 14) turns a lead that is going ahead into a customer, or links it to one you already have. The lead becomes **Won** and shows the customer's code and name in its Summary.

### Change the status
Click **More → Change status** and pick the new one.

![Lost needs a reason](images/leads-5-lost-reason.jpg)

- **Contacted**, **Requirement taken**, **Quoted** and **On hold** can be picked at any time, and a lead can go back to **New**.
- **Lost** asks **why** (the reasons are in Settings → Lists). The follow-up date is cleared.
- A Lost lead can be opened again; the app then asks for the next follow-up date.
- **Won** is not picked by hand: it is set when the lead is converted to a customer (the **Convert to customer** button, chapter 14). Saving the lead's first **shop design** (chapter 18) moves a New or Contacted lead to *Requirement taken*, and sending its first quotation moves it to *Quoted*, by themselves.
- Status names can be renamed in Settings → Workflow (for example "Requirement taken" → "Site visited").

### Delete a lead
Only a lead still at **New** can be deleted, and only by someone with the Delete right (the Owner by default). It is meant for a lead added by mistake: it disappears from the lists, and the audit log keeps it. Any other lead is marked **Lost** instead.

## 13. My follow-ups

Every open lead has a **next follow-up date**: the day you will call or visit next. **Follow-ups** (menu, Sales) shows the leads you have to follow up, so you can start each day there. It is made for the phone.

A **Salesperson** sees only their own. The **Owner** sees everyone's and can pick one **Person** at the top. Accounts can look but not mark anything done.

![My follow-ups](images/followups-1-page.jpg)

- **Overdue** (red): the date has passed. The card says how many days late.
- **Today**: due today.
- **Next 7 days**: coming up this week. Leads due later are not shown here; they are in the Leads list.
- Each card shows the showroom, lead number, contact, mobile, status, date and the **last thing logged** (for example *Call, 18-Nov-2026: asked for the catalogue*). Tap the showroom name to open the lead.
- **Call** opens the phone's dialler. **WhatsApp** opens a chat with that number. Neither saves anything by itself: tap **Done** afterwards.

### Mark a follow-up done
Tap **Done** on the card (or **Follow-up done** on the lead's page).

![Follow-up done](images/followups-2-done.jpg)

1. **How**: Call, Visit, WhatsApp or Note.
2. **What happened**: a short line, for example *Measured the shop, design on Monday*.
3. **Status**: leave it as it is, or pick a new one (for example *Requirement taken* after the site visit).
4. **Next follow-up**: the next date (today or later). **Tomorrow**, **3 days** and **1 week** fill it with one tap.
5. Click **Save**. The line goes into the lead's **Activity**, the status change too, and the card moves to its new date.

If the customer is not going ahead, pick **Lost** as the status: the app asks **why** instead of a date, and the lead leaves the list.

The same button is on the lead's page:

![Follow-up done on the lead page](images/followups-3-lead-page.jpg)

On a phone the cards fill the width:

![My follow-ups on a phone](images/followups-4-phone.jpg)

## 14. Customers

A **customer** is a jeweller or brand we sell to. Open **Customers** in the menu (Sales). A customer has its details, one or more **contacts** (the people we talk to) and **showrooms** (the shops where we deliver and install). Most customers start as a lead: when a lead is going ahead, you **convert** it.

A **Salesperson** sees only their own customers. The **Owner** (and anyone whose role sees all customers, such as Accounts) sees everyone's. Accounts can look but not change.

### The customers list

![Customers](images/customers-1-list.jpg)

- The list shows the **active** customers, by name. Tick **Show switched-off** to see the ones you no longer deal with.
- Search by name, customer code, GSTIN, city or the main contact's name or mobile number. The Owner can also pick a **salesperson**.
- Sort, choose columns and export to Excel as in every list (chapter 7, *Lists*). Export is for the Owner by default.
- On a phone each customer is a short row.

### Convert a lead to a customer
Open the lead and click **Convert to customer**.

![Convert a lead](images/customers-2-convert.jpg)

1. The form opens **filled in from the lead**: business name, city, state, the salesperson, the contact and mobile, and the notes. Check them.
2. Add what the lead did not have: the **billing address** (needed on invoices), the **GSTIN** (optional) and the **payment terms**.
   - When you type a valid **GSTIN**, the **state is read from it** and the PAN is filled from it too. A wrong GSTIN (a mistyped character) is refused.
   - **Payment terms** are the days after the invoice date that payment is due. A new customer starts at **30**; type **0** for payment on delivery.
3. The **first contact** is the person from the lead. The **first showroom** is ticked by default, with the lead's business name; leave its address blank to use the billing address, or type the shop's own.
4. Click **Convert to customer**. The customer gets a code (CU/0001, CU/0002…), the lead becomes **Won**, and the customer opens. The lead's **shop designs** and **quotations** now belong to the customer too (they still show the lead in their history), so an approved quotation can go straight to **Convert to order**. If you came here from a quotation's **Customer said yes**, you go straight back to it, with the order box open.

**Already a customer?** If the mobile number or the GSTIN belongs to a customer you already have, the app asks before saving:

![Customer already exists](images/customers-3-match.jpg)

- **Link lead to this customer**: no new customer is made. The lead becomes Won and shows under that customer. Use this when the same jeweller comes back with a new enquiry.
- **Create a new customer**: use it when it is really a different shop.
- **Go back**: close the box and fix the form.

If the matching customer belongs to another salesperson, you can see its name but not link to it; ask your Owner.

### Add a customer without a lead
Click **Add customer** on the list. It is the same form (business, billing address, first contact, first showroom). A mobile number or GSTIN that already belongs to a customer shows the same box, with **Save anyway**.

### A customer's page (Customer 360)

![A customer](images/customers-4-page.jpg)

- **The line under the heading says the next step** (chapter 7, *What next?*): when money is overdue, use the customer's free credit on the overdue invoice (**Open the invoice**) or **Receive payment**, if you may do that; else **New shop design**, or **New quotation** when you may not design.
- At the top: the customer's name, with the code, whether it is **Active**, what they **owe**, what is **Overdue** and the **Salesperson**. **Edit** changes the details. Untick **Active** in the form to switch a customer off; it is hidden from the lists, never deleted.
- **Summary** on the right: the main contact (tap the mobile to call), GSTIN, PAN, billing address, salesperson, payment terms and who added it. **Notes** sit below.
- **Contacts**, **Showrooms**, **Leads**, **Shop designs**, **Quotations**, **Orders**, **Invoices**, **Receipts**, **Activity** and **Attachments** are the tabs; push the row sideways to see the last ones. You get only the tabs of screens you may open.
- **Money** card: the customer's **Free credit**, the open invoices, and the credit you paid back. **Pay back credit** is there too (chapter 28).

**Contacts.** Click **Add contact** (name, role, mobile, email). One contact is the **Primary** one: quotations and messages go to it. To change it, edit the other contact and tick **Primary contact**. The speech-bubble beside a mobile number opens WhatsApp to that number. A customer always keeps at least one contact.

![Add a contact](images/customers-5-contact.jpg)

**Showrooms.** Click **Add showroom** for each shop where we deliver and install: name, address, city, PIN, state and the person to meet (name and mobile). Edit or remove one with the buttons on its row.

**Leads.** Every lead that was converted to, or linked to, this customer. Click a lead number to open it.

**Quotations.** The customer's quotations (also those made while it was still a lead), with **New quotation** (chapter 16).

**Orders.** Every order of this customer, newest first: number, status, total, date and promised date. **Late** shows when the promised date has passed.

![The orders of one customer](images/customers-9-orders.jpg)

**Invoices.** What this customer was billed, newest first, with the order of each invoice. You see only the invoices you may open.

These lists show the first 100. When there are more, the line below says so, for example *First 100 of 140 shown*, with **Open the full list**.

**Activity and Attachments** work as on a lead (chapter 7, *Record pages*): log a call, visit, WhatsApp message or note; add photos or a PDF. The conversion is written into Activity by itself.

![The Money card of a customer with free credit](images/customers-8-money-credit.jpg)

On a phone the page stacks and the contacts are short rows:

![A customer on a phone](images/customers-6-phone.jpg)

### Hand a customer to someone else

For example when a salesperson leaves. You need to see more than your own customers (the Owner does).

1. Open the customer and click **Edit**.
2. Choose the new person under **Salesperson**. The line below says what goes along.
3. Click **Save**.

![The new salesperson takes over the open work](images/customers-10-hand-over.jpg)

| Goes to the new person | Stays with the old person |
|---|---|
| Shop designs (the newest revision) | Older revisions of a design |
| Quotations that are still open, also expired ones | Quotations that became an order, were rejected or were revised |
| Orders that are not closed or cancelled, with their job cards, challans not delivered yet, planned visits and draft invoices | Closed and cancelled orders, finished job cards, delivered challans, visits that are done |
| | **Raised invoices, receipts and credit notes**: the old person's sales do not change |

- **Work you gave to another colleague stays with them**, with everything that belongs to that colleague's order. The work of somebody who is switched off goes to the new person too.
- **The money:** the new person sees what the customer owes, also on the old person's invoices, and can send the reminder (chapter 28). An invoice they may not open shows as a plain number.
- **The quotation of an order that was handed over** stays with the old person. The new person sees its number on the order as plain text.
- **The old person still sees what they made themselves** (the customer, quotations, orders), now with the new person's name on it. When they leave, untick **Active** on the person (Settings → Users).
- **Reports:** open quotations and orders now count for the new person in *Salesperson performance*, also for past months. Sales and money collected stay with the old one.
- The customer's **Activity** says who handed over to whom and how much moved, for example *Moved: 2 quotations, 1 order, 1 job card.*
- **Leads do not go along.** Hand over an open lead on its own page (**Edit** → **Assigned to**).

### On a lead: same mobile as a customer?
When you add a lead, the app now also checks the mobile number against the **customers' contacts**, not only against other leads:

![Mobile number already a customer](images/customers-7-lead-warning.jpg)

Click a name to open it (if it is yours). If it is a different shop, click **Save anyway**.

---

## 15. Products

The **Products** page (menu: Catalogue) is the list of everything we sell: necklace busts, counter set parts, ring and bangle trays, earring stands, boxes and so on. Quotations (chapter 16) pick their products and prices from here.

Everyone who may open Products can look. The **Owner** adds and changes products. **Cost price** is shown only to people whose role has **See cost** (the Owner and Accounts by default). A Salesperson never sees it, on screen or in an Excel file.

### The product list

![Products](images/products-1-list.jpg)

- Each product is a **card** with its main photo, name, code, model, price and category. A price range such as ₹900 – ₹1,200 means the product has several sizes.
- Search by name, code, category or model. Choose a **category** or **model** to narrow the list, and sort by name, code or newest. Tick **Show switched-off** to see products you no longer sell.
- **Export** gives an Excel file of what is on screen (no cost columns).
- On a phone the cards sit two to a row.

### Add or change a product
Click **Add product** (Owner). The form has three parts:

![The product form](images/products-3-form.jpg)

1. **Product**: code (short and unique, shown in capitals), name, category, model (optional), unit, **HSN code**, **GST rate** and a description that is printed on quotations. When you pick an HSN code that has a usual GST rate, the rate is filled in for you; you can change it. If the HSN list is empty, add codes first in **Settings → Tax**.
2. **Finishes and colours**: tick every finish and colour we offer for this product. The choices come from **Settings → Lists**.
3. **Sizes and prices**: every product has **at least one size**. A product with no sizes of its own keeps the one called **Standard**. Each size has a name (for example *H 30 cm*), a **sale price**, a **cost price** (only if you may see cost) and optional **length, width and height**, typed in the unit chosen in **Show sizes in** (mm, cm or inch; see chapter 18). A size is stored in whole mm whichever unit you use.

![Product sizes in inches](images/products-unit-inch.jpg)
 **Add a size** for more; **Remove** takes one away (not a size that is on a quotation: untick **On** instead). Untick **On** to stop offering a size on new quotations.

Click **Add product**. You land on the product page, where you can add photos. To switch a product off, open **Edit** and untick **Active**; it is hidden from the lists, never deleted.

### A product's page

![A product](images/products-2-page.jpg)

- The tabs are **Sizes**, **Photos** and **Activity**. The price and the category are under the name; **Summary** on the right shows the model, unit, HSN code, GST rate, finishes and colours.
- **Sizes** lists each size with its sale price (and cost price, if you may see it).
- **Activity** works as on a lead (chapter 7, *Record pages*): price updates are written there by themselves.

### Photos

![Photos](images/products-4-photos.jpg)

On the **Photos** tab, click **Choose photos** and pick JPG, PNG or WebP pictures. Big photos are made smaller for you before they are sent, so the list stays quick (a 21 MB PNG becomes about 100 KB). A see-through background becomes white. One photo is the **main photo**, the one on the card and at the top of the page: at first it is the first photo you added; click **Make main** under another to change it. **Remove** hides a photo (the audit log keeps a record).

### Update prices by a percentage

Click **Update prices** on the list (Owner).

![Update prices: the preview](images/products-5-price-preview.jpg)

1. Choose a **category** (or all categories) and type the change in **%**: `5` raises prices by 5%, `-10` lowers them by 10%.
2. Click **Preview**. Nothing is saved yet. The table shows every size with its price **now** and its **new** price. New prices are **rounded to the nearest rupee** (₹1,250 + 5% = ₹1,312.50 becomes ₹1,313).
3. Check the list, then click **Change … prices by …**. Each product's **Activity** records the change.

Only **sale prices** change; **cost prices are never touched**. Switched-off products and sizes are updated too, so their prices are right if you switch them on again. If the products changed while you were looking at the preview, the app asks you to preview again. A change that would make any price ₹0 is refused.

On a phone the list shows two products to a row and the product page stacks:

![The product list on a phone](images/products-6-phone.jpg)

## 16. Quotations

A **quotation** tells a lead or a customer what we will supply and at what price, with GST worked out. Open **Quotations** in the menu (Sales). A quotation can be made for a **lead** (before it becomes a customer) or for a **customer**. Its number is QT/0001, QT/0002…; when it is changed after sending, the new copy keeps the number and gets the next **version** (v2, v3…).

A **Salesperson** sees only their own quotations. The **Owner** sees everyone's and approves big discounts. Accounts can look but not change.

### The quotations list

![Quotations](images/quotations-1-list.jpg)

- The list shows the **current version** of each quotation, newest first: who it is for, its status, total, date, valid-till date and salesperson. Choose a status, or **All versions** to see the old ones too.
- People who approve discounts see a **Waiting for approval (n)** button at the top when quotations are waiting for them. Click it to see only those.
- Search by customer or lead name, or the quotation number. Sort, choose columns and export to Excel as in every list (chapter 7). Export is for the Owner by default.

### Make a quotation

Click **New quotation** on the list, or **New quotation** on the **Quotations** tab of a lead or a customer. For a shop designed in the app, use **Make quotation** on the shop design instead: it fills in the props and backdrops for you (see chapter 18, "Make quotation").

1. **Who is it for?** Choose **Customer** or **Lead**, search and click the name. (From a lead's or customer's page this step is skipped.) Only open leads can be quoted; once a lead is converted, quote the customer.
2. **Quote to**: for a customer, pick the **showroom** where the goods go. The **place of supply** is filled in from the showroom's state (else the customer's or lead's state); you can change it. Same state as ours = **CGST + SGST**; another state = **IGST**. **Valid till** starts at today + the days in Settings → Workflow (15); you can move it, but not before today. The **salesperson** starts as the customer’s (or lead’s) salesperson, so the quotation and its order show on their lists; the Owner can pick someone else.
3. **Lines**:
   - **Add product** opens the product photos. Search or pick a category, tap a product, then choose the **size**, **finish**, **colour** and **quantity**, and click **Add line**. The **rate** comes from the price list and cannot be typed; give a lower price with the **Disc %** box. **Change** on a line opens the same box again.
   - **Add typed line** is for a custom part: type the description, quantity, unit, rate, GST and (optionally) the HSN/SAC code. Under the description you can also give its **size** (L, W, H in your chosen unit: mm, cm or inch), **finish** and **colour** (from Settings → Finishes and Colours). All three are optional; when given, they print under the line on the quotation, order and invoice, and **Copy order lines** on the job card fills its Size and Finish boxes from them.
   - The trash button removes a line.
4. **Other charges**: **Add from list…** picks a charge kept in the Design library (Design charge, Transport, Installation, Packing, Site visit…) and fills its name, GST and amount; a charge set as a % (for example 2.5% of the items) is worked out from the items entered so far. **Add charge** types one by hand. Each charge row has an **HSN/SAC** box (optional): *Add from list…* fills it from the Design library, and the code goes on to the order, the invoice and the printed quotation. The amount can always be changed. Charges are never discounted.

   ![Add a charge from the list](images/quotations-13-charge-list.jpg)
5. The **totals** (gross, discount, taxable value, CGST + SGST or IGST, round off, total and the amount in words) update a moment after you stop typing.
6. **Terms** start from Settings → Templates and are printed; **Notes** are for your team only.
7. Click **Save quotation**. It is saved as a **Draft** and opens.

![The quotation editor](images/quotations-2-editor.jpg)

**Your work is not lost before you save**

- Every change is also kept on this device within a second. If the page closes (flat battery, a wrong tap, no internet), open the same quotation again on the **same device**; for a new one, start a quotation for the same customer or lead. **Unsaved changes found** shows when you made them: **Bring back** restores them, **Throw away** deletes them. Closing the box (**×**) keeps them for later.
- **No internet?** Save says *Not saved. Your changes are still here.* Save again when you are connected. A **new** quotation is never made twice, even if the connection dropped just as you saved.
- **Someone else saved the same quotation while you were working?** Save shows **This quotation was saved meanwhile**. **Save mine** replaces what was saved. **Use the newer one** opens theirs and throws your changes away.
- **The quotation was sent while you were working?** It is locked, but your changes are kept. Click **New version with my changes**, then **Bring back**. When there is a newer version already, the button is **Take my changes to v2**.

![Unsaved changes found](images/quotations-16-unsaved.jpg)

![A typed line with its size, finish and colour](images/quotations-15-typed-size.jpg)

![Adding a product](images/quotations-3-picker.jpg)

### A quotation's page

![A quotation](images/quotations-4-page.jpg)

- **The line under the heading always says what happens next**, as on an order (chapter 19): **Next:** what you can do now, with the dark button for it · **Waiting for** somebody else · **All done**, with a button to the order or the newer version · **Stopped** when the customer said no (use **Revise** to offer a new price).
- At the top: the customer's name, with the number and version, the status, **Total**, **Valid till** and **Salesperson**, and buttons for everything else you can do now. The lines and totals are shown as they will print. **Summary** on the right shows who it is for, the contact, showroom, place of supply, dates and salesperson. **Versions** lists the other versions; click one to open it.
- **Activity** records every step by itself (sent, approved, revised, expired…); **Attachments** keeps photos or PDFs.
- While it is a **Draft**: **Edit** changes it, **Delete** removes a Draft that was never sent (version 1 only; the number is not used again).

### Sending, discount approval and the customer's answer

- **Send on WhatsApp** or **Email** sends it (see **Sending to the customer** below) and marks it **Sent**. **Mark as sent** is for a quotation you handed over another way, for example printed. Either way, if it is for a lead, the lead moves to **Quoted**.
- **A discount above your limit** (Salesperson: 5%, set per role in Settings → Roles): the button is **Ask the Owner** instead, and the quotation becomes **Pending approval**. It is locked and cannot be sent. **Tell the Owner on WhatsApp** opens WhatsApp with the discount, the total and the link ready; choose the Owner and press send. The app itself sends the Owner no alert.
- **The Owner** opens it (from **Waiting for approval**) and clicks **Approve discount**, or **Turn down** with a short reason. Either way it goes back to **Draft**: after approval the salesperson sends it; after a turn-down the reason shows at the top, the salesperson changes the discount and asks again. A discount the Owner approved stays approved on that quotation (and its next versions). It is asked again only when a discount above your limit is added or raised, or covers more pieces.

![Waiting for approval](images/quotations-5-approval.jpg)

- **Customer said yes** closes the sale in one box: check the total, tap the delivery date, check **We fit it at the shop**, and **Make order** (chapter 19, *Make an order from a quotation*). It is there on a **Sent** quotation, on one that was sent and has expired, and on a **Draft** within your discount limit, for a customer who says yes on the spot. A Draft is then also recorded as sent. When the quotation came from a shop design, that design revision counts as approved too and its Activity says so.
- **Customer rejected** records a no, with the reason.
- Someone who may change quotations but not make orders sees **Customer approved** instead. It asks **Did the customer approve?**, and the quotation waits as **Approved** until somebody who may makes the order with **Convert to order**.
- **A line without a price** (₹0.00) shows an amber note on the quotation, and again before you send it. You can still send it. When you make the order, the app asks **Give these free?** (chapter 19).

![Customer said yes](images/quotations-18-said-yes.jpg)

- **Revise** (on a Sent, Approved, Rejected or Expired quotation, and on a Converted one after its order is cancelled) makes the next version as a new **Draft**, dated today, with the same lines. The old version becomes **Revised** and can no longer change.
- **Expired**: a Draft, Pending approval or Sent quotation becomes Expired by itself after its **Valid till** date. If it was sent and the customer still says yes, **Customer said yes** keeps the old price: the box says that the quotation expired, and Activity records it. To quote a new price, use **Revise**.

On a phone each line is a block with its labels, and the page stacks:

![A quotation on a phone](images/quotations-6-phone.jpg)

### Sending to the customer: PDF, WhatsApp and email

- **PDF** downloads the quotation as a PDF, laid out like our printed quotation: logo and address, who it is for, the showroom, the lines, the totals with the amount in words, the terms, signature lines and the bank details. The signature lines always sit at the bottom of the last page, however many lines the quotation has. The logo position, signature, bank details, terms and footer come from **Settings → Templates**; the address, logo and bank account from **Settings → Company**. A **Draft** carries a light **DRAFT** mark across the page, so a copy for checking is never mistaken for the real one.
- **Item photos:** each catalogue line (including the lines counted from a shop design) prints a small photo of the product **left of the item name**: the product's main photo, set on the product page. Lines typed by hand, charges and products without a photo print with no photo and no empty space. To change the picture on the PDF, change the product's main photo.
  - **The same on every PDF that lists items:** quotation, job card, delivery challan, invoice, credit note and the props table of the shop **design sheet**. There is nothing to switch on.
  - A **purchase order** shows the photo of the **material**: the oldest picture in the material's **Files** tab.
  - A PDF always shows **today's photo**. Download an old invoice again after changing a product's photo, and it shows the new photo; the amounts and words stay as they were.
  - The **payment receipt** has no photos, because it lists no items. The **wall elevation** and **prop layout** sheets have none either.

![Item photos in the PDF](images/quotations-8b-pdf-photos.jpg)

- **Send on WhatsApp** opens a small box with the customer's mobile number (the main contact of a customer, the mobile of a lead) and the message from **Settings → Templates**, already filled in with the customer's name, the number, the amount, the valid-till date and the **link to the PDF**. Change the number or the words if needed, then click **Open WhatsApp**: WhatsApp opens (the app on a phone, WhatsApp Web on a computer) with the message ready; press send there. For a number outside India, type it with its country code.
- **Email** opens the same box with the email address, subject and message. **Open email** opens your own mail app (Outlook, Gmail…) with everything filled in; press send there. The address may be left blank and chosen in the mail app. The app cannot see whether you really pressed send, so the quotation is marked sent when you click **Open email**.
- Sending a **Draft** marks it **Sent**. If its discount needs the Owner's approval, the buttons are not shown; use **Ask the Owner** first. A Sent or Approved quotation can be sent again (for example to another contact); nothing changes.

![The Send box](images/quotations-7-send.jpg)

**The link to the PDF.** The customer taps the link and the PDF opens; no sign-in is needed. The link is a long random code, so it cannot be guessed. It works from the moment the quotation is sent **until the end of its Valid till day**. After that, or as soon as the quotation is **revised**, the link shows a short note instead (a revised quotation's note asks the customer for the latest one), so a customer never sees an old price. Each new version has its own link; send it again after revising.

**A quotation made from a shop design** also carries two more lines below the message, for WhatsApp and email alike: **Design sheet** (the customer's design sheet PDF) and **See your shop in 3D** (see *Sharing the design with the customer* in section 18). Both use the same key as the PDF link, so they open, expire and say "replaced" together with it.

![The PDF](images/quotations-8-pdf.jpg)

![What the customer sees on an old link](images/quotations-9-link-replaced.jpg)

### Design revisions

A quotation made from a **shop design** does not show this card (unless it was already used): the 3D design has its own revisions (chapter 18). The card is for quotations without one.

A customer rarely approves the first design. The **Design revisions** card on the quotation page keeps every try: **Rev A**, **Rev B**, **Rev C**… with the pictures, what the customer said and the final approval. The revisions belong to the quotation **number**, so v1, v2 and v3 of QT/0001 all show the same card (a new price does not start the design again).

![The Design revisions card](images/quotations-10-design-panel.jpg)

1. Click **Add revision**. The next letter is given by itself, with the status **In design**.
2. Click **Files** on the revision and add the renders (JPG, PNG or WebP) and PDFs. The first picture becomes the thumbnail.
3. When you show it to the customer, click **Sent for approval**. Today's date is kept as the sent date.
4. If the customer wants changes, click **Changes asked** and write what they said. Then add the next revision (Rev B) and repeat. Nothing changes by itself: adding Rev B does not close Rev A, so the history stays true.
5. When the customer says yes, click **Approved**, choose who approved (the customer's contacts are listed; **Someone else…** lets you type a name) and the date, then **Approve**.

![Approving a revision](images/quotations-11-approve-design.jpg)

- The approved revision has a green frame, and a green line at the top of the quotation says "Design Rev B is approved by … on …". The **PDF** prints it as a **Design** row (for example "Rev B · approved 25-Nov-2026").
- Only one revision is approved at a time. Approving Rev C sends an earlier approved Rev B back to **Sent for approval**. **Not approved after all** does the same by hand.
- **Edit** fixes the sent date and the customer's feedback at any time. A revision that was **never sent** can be deleted (the bin icon); its letter is not used again. A quotation with revisions cannot be deleted until they are.
- Every step is written in the quotation's **Activity** ("Design Rev B: Sent for approval → Approved (by …)").
- Who can do this: anyone who can edit quotations (Owner, Salesperson). Accounts can look but not change. The status names can be renamed in **Settings → Workflow → Status names → Design**.

![The PDF with the approved design](images/quotations-12-pdf-design.jpg)

## 17. Design library

The **Show sizes in** box at the top right (mm, cm or inch) changes every size here: the unit type list, its form (width, height, depth, base, glass, shelves), the backdrop repeat size, the walk-mode eye height and the prop sizes.

![Design library in inches](images/design-library-unit-inch.jpg)

Everything the 3D **Site designer** draws from, kept in one place: **Catalogue → Design library**. It has seven tabs. The Owner keeps it; salespeople can look at every tab and **add backdrops**; Accounts does not see it.

### Colours
The **colour and material palette**. Every surface in a shop design (props, backdrops, boards, cabinets, walls, floor, ceiling) is picked from these swatches, so every colour can actually be made in the workshop. A new install starts with 25 swatches drawn up by our team (velvets, suedes, leatherettes, metals, acrylics, glass, wood, paint, marble). **Mostrar should check them** and change or add their own.

![The palette](images/design-1-colours.jpg)

- **Add colour**: name, an optional code, the **material** (it sets how it looks in 3D: shine, roughness, see-through), the colour (pick it or type it, for example `#1F2A44`), the surfaces it may be used for, and optionally the catalogue **finish or colour** a quotation line should name for it.
- Click a name to change it or switch it off. A colour that a theme uses has no bin: switch it off instead.

### Themes
A **theme** is a named set of palette picks for a whole floor, for example "Navy, gold and walnut": prop body, prop metal, back panel, board, cabinet, shelf, pillar, glass tint, wall, floor, ceiling and a default backdrop. Each part only offers the colours allowed for it, and every part is optional.

![Making a theme](images/design-2-theme.jpg)

### Unit types
Wall showcase, Niche, Counter, Island, Tower and Other, each with the **starting sizes** a new unit gets in mm (width, height, depth, base height, glass height, shelf heights from the base) and its colour on the floor plan. The starting sizes are a first guess from the CMR sheets: **check and correct them**. Each unit in a design can still be changed.

**Glass in 3D** says where the glass goes in the 3D view: **Front** (wall showcases, niches), **Box on top** (counters, islands: front, sides, back and a glass lid), **All round** (towers) or **No glass**. Glass is drawn only where the glass height is above 0. Unit types made before this setting existed start as **Front**: set counters, islands and towers yourself.

**3D picture (live):** the Add/Edit unit type box shows the unit in 3D beside the fields (above them on a phone). It redraws as you type the sizes, glass, shelves, shape or From floor. Drag to turn it, pinch or scroll to zoom. It uses plain neutral colours, because a unit type has no theme. In the list, the **eye** button (**View**) opens the same picture without opening the box.

![Live 3D picture in the unit type box](images/design-library-unit-preview.jpg)

**A wider range of unit types (task D.13).** Besides the six starting types, the library can hold many more, named in plain showroom words so a salesperson knows at once what they are. There are 30 ready-made ones in four groups:

- **Hung on the wall:** Temple arch niche, Heritage niche (shallow arch), Necklace niche (pill), Ring porthole niche (circle), Diamond window niche, Honeycomb box (hexagon), Floating shelf box, Door-top niche, Window-top niche, Row of boxes above counter, High signage box. They start with **On the wall** and a **From floor** height.
- **Floor, against a wall:** Bridal wall showcase (tall), Gold chain showcase (low and wide), Slim corner showcase, Full-height window display, Arch-top bridal showcase.
- **Floor, free-standing:** Sales counter (long, glass box), Bridal sit-down counter (low), Wide island (glass both sides), Round-look display, Hexagon display, Hero tower, Arch-top hero tower, Bust pedestal, Pearl and diamond slim counter, Kids and silver corner counter.
- **Service furniture (no glass):** Cash and billing counter, Packing counter, Consultation table, Waiting plinth.

Press the **eye** button on any row to see it in 3D before you use it. Shapes (circle, pill, hexagon, rounded rectangle) show on the front of **wall** units. Counters (glass *Box on top* or *All round*) can instead be **Round**, **Oval** or **Hexagon** seen from above when they stand free (see chapter 18, *Round, oval and hexagon counters*); *Round-look display* and *Hexagon display* are wall-type types, so they stay boxes when free-standing. The sample design **SD/0008 Concept floor D.13** uses all of them in one 10 m × 7 m shop: open it, then **3D** or **Walk**.

![Some of the new unit types](images/design-13-unit-types-list.jpg)

![Concept floor in 3D](images/design-13-concept-floor-3d.jpg)

**Dikko rails every** and **Openings across / down** (wall-type units, see chapter 18, *Dikko rails and niche openings*) give the rails and niche openings new units start with. **Drawers, Lit shelves, Mirror back and Top spotlight** at the bottom of the unit type box give the starting values for new units of that type (see chapter 18, *Mirror back, lit shelves, top spotlight and drawers*). Mirror back and Top spotlight show only for wall-type units (glass Front or No glass). Changing them later does not change units already in designs.

**Fill empty levels with** (task F.19): the kind of prop (**Necklace**, **Earring**, **Ring**…) that **Fill empty levels** on the Props tab puts on units of this type. **Automatic** (the default) chooses by height: necks on levels 25 cm high or more, earring or ring stands on lower ones.

![Drawers, Lit shelves and Mirror back in the unit type box (phone)](images/design-14-unit-type-phone.jpg)

**Deck** (Flat, Tilted or Stepped, with Steps and *Back raised by*) gives the starting deck for new units of that type (see chapter 18, *Sloped and stepped displays*). A hexagon type has no Deck box: its deck is always flat.

For a **counter** type (glass *Box on top* or *All round*) the **Shape** box offers **Rectangle**, **Round**, **Oval**, **Hexagon** and **L-shape**: the outline seen from above that new free-standing units of that type start with (a counter placed against a wall stays a rectangle). For **Round** the Width box becomes **Diameter** and the depth follows it. Round, oval and hexagon types have no Drawers or Deck box. **L-shape** (task D.17) adds **Corner on**, **Arm 1 depth** and **Arm 2 depth**, the starting arms of new L counters (see chapter 18, *L-shaped and corner counters*).

![View a unit type from the list](images/design-library-unit-view.jpg)

![The unit type box on a phone, dark mode: picture on top](images/design-library-unit-preview-phone.jpg)

### Backdrops
Pictures for the back of a unit. **Add backdrop**, choose the picture from your phone or computer, give it a name and say how it sits on the unit and how it is priced.

![Adding a backdrop](images/design-3-backdrop.jpg)

- **On the unit**: stretch the picture to the unit, or repeat it every W × H mm.
- **Priced**: per piece, per sq ft or lump sum, with a default rate (0 = price it on the quotation).
- **HSN/SAC** (optional): the code its quotation line brings, so the invoice needs none typed.
- Large pictures are made smaller (2048 px) before they are uploaded.
- Salespeople can add backdrops; only the Owner can change or delete them. A backdrop that a theme uses can only be switched off.

### Props
A **prop** is a product size from **Products** that the designer places in units. It is drawn at its real size, so the size must have its **height, length and depth** filled in Products (a size without them is refused).

![The props (sample photos)](images/design-4-props.jpg)

1. **Add prop**: search the product, pick the size, the **prop type** (Necklace, Earring… from Settings → Lists → Prop types) and, if you like, how many usually go in one unit.
2. Until it has a 3D model the prop shows **Needs 3D model**, and shop designs show it as a **plain grey block** of its real size.
3. **Upload .glb** adds the 3D model: a glTF Binary file exported from Blender, **at most 1.5 MB and 20,000 triangles**. A bigger file is refused with the reason, for example "This model is 3.0 MB. The largest allowed is 1.5 MB: compress it (meshopt or Draco) or simplify it." The card then shows the file size and triangles. The × button removes the model (back to the grey block). A wrong tap? Tap **Undo** in the message (12 seconds) and the model is back.
4. **View 3D** shows the model beside the product photo. Drag to turn it; scroll or pinch to zoom. The floor squares are 1 cm, with a darker line every 10 cm, so you can see its real size. Under it, pick palette colours for the **Body** and **Metal** to see the prop in other finishes (this saves nothing; themes and designs pick the colours).
5. **Size check:** every model is scaled to the **height** in Products. If its length or depth is then more than 10% off the size in Products, the card shows **Size check** and View 3D says by how much, for example "at 300 mm high the model is 310 × 120 mm (L × D), but the size is 250 × 120 mm". Fix the size in Products or the model in Blender.
6. A product size that is a prop cannot be removed from the product; switch it off instead.

![View 3D: the model beside its photo, with body and metal colours](images/design-5-view-3d.jpg)

**Making a model for a new prop (for Mostrar's designer, in Blender):**
1. Model the prop at its real size (Blender works in metres), standing on the floor, one size per file.
2. Name the coloured parts' materials **body** (velvet, suede…) and **metal** (gold or silver parts). Only those two change colour in designs; other parts keep their own colour.
3. **File → Export → glTF 2.0**, Format **glTF Binary (.glb)**, tick **Apply Modifiers**. If the file is over 1.5 MB, tick **Compression** (Draco) and export again.
4. Upload it on the prop's card and check it with **View 3D**.

### Extra charges
Design charge, Transport, Installation, Packing and Site visit start at ₹0 with GST 18%: set your usual amounts. A charge can be a fixed **amount** or a **% of the items**. They are offered by **Add from list…** in the quotation editor (chapter 16), where the amount can still be changed for each customer. Each charge also has an **HSN/SAC** code (the accountant confirms the codes once here: for example design 998391, transport 996511, packing 998540, installation 998739); the code is copied onto the quotation, order and invoice.

### Base types
The bases a salesperson adds in **one tap** on the Props tab (see *Bases and sub-bases* in chapter 18). It starts with the six usual bases (**Counter slab**, **3-tier round**, **Round riser**, **Oval riser**, **Hexagon riser**, **Small block**) and a **Sub-base block**. Each has a name, a kind (**Base**, or **Sub-base** when it is offered by *Add sub-base*), a shape, its usual size and tiers, and the **price of one**, and an optional **HSN/SAC** code. **All prices start at ₹0: type your selling prices once here.** Pick the HSN/SAC too: the quotation lines made from a design bring it, so the invoice can be raised without typing it on each base line. While you type, the box shows the base **in 3D** (drag to turn it), so you see the shape, tiers and step before you save. Add, change, switch off or delete them as for extra charges; bases already in a design keep the type's name even after it is deleted. Changing a type's size or price changes no design that already has it.

![Base types](images/design-e8b-base-types.jpg)

![Base types on a phone (dark mode)](images/design-e8b-base-types-phone-dark.jpg)

### Tray types
The trays a salesperson adds in **one tap** on the Props tab (see *Trays and pads* in chapter 18): ring boxes, earring trays and pendant trays. It starts with **Ring tray 4 × 5** (350 × 250 × 40 mm, fits four in a row on the usual 200 × 50 cm front counter), **Earring tray 4 × 3** and **Pendant tray 2 × 3**. Each has a name, the **pads** (ring slots, earring pads or pendant pads), **rows** (front to back) × **columns** (across), the outer **width**, **depth** and **height**, the **price of one tray, pads included**, and an optional **HSN/SAC** code (brought onto the quotation line, as for base types). **All prices start at ₹0, and the starting sizes are our guess: check them with the workshop and type your own once here.** Add, change, switch off or delete them as for base types. While you type, the box shows the tray **in 3D**: change the pads, rows, columns or size and the picture changes at once (drag to turn it), so you see what you are making before you save.

![Tray types](images/design-e9-tray-types.jpg)

![Editing a tray type: the 3D picture follows every change](images/design-e9-tray-type-preview.jpg)

### Walk mode
**Eye height** is how high the eyes are when someone walks through a shop design in 3D (see *Walking through the shop* in chapter 18). It starts at **1,600 mm**; type 1,000 to 2,000 and tap **Save**. It is one number for every design. Only the Owner (or anyone with the libraries' Edit right) can change it.

![Walk mode eye height](images/design-6-walk-mode.jpg)

## 18. Site designs: measuring the shop

The first steps of the Site designer: in the customer's shop, type each wall (in mm, cm or inches, as you like) and the app draws the **floor plan to scale** while you type; then fill the walls with **units** (showcases, niches), place the **counters**, pick the **look** and show the shop **in 3D**. Props and the quotation are added in the next tasks. **Sales → Site designs.** Salespeople see and change only their own designs, and the ready-made counters; the Owner sees everyone's.

![Site designs](images/site-designs-1-list.jpg)

**Only one counter, not a whole shop?** Tap **Design a counter**: pick a wall counter, front counter, niche counter, niche or Dikko board, set its size with sliders, and fill each shelf on its own, as on our website. Step by step: [Process 12: Design one counter](processes/12-design-one-counter.md). The filter on the list shows only counters or only shops.

- **Niche:** opens as an arch. **Shape and size** offers seven shapes and the **Height above the floor**.
- **Niche counter:** set the **Columns** and **Rows** (up to 6 each). Tap two or more boxes and **Merge these boxes** for one big box; **Split this box** makes it small again. In a shop the boxes of a filled one cannot be changed: change them in the counter itself, then put it in the shop again. Niches made before 31 Dec 2026 stay as they were.
- **Dikko board:** **Rows** for props that hang, and the **flat part** under them for props, bases and trays.
- **Colours of the whole counter:** **Cabinet colour** (or **Frame colour**), **Backdrop colour** (every shelf in one tap), **Gold lines and handles**, **Shelf colour**, **Glass colour** and, on a Dikko board, **Board colour**. The circle **Standard** is the cream, blue and gold it starts with. More colours are added in **Design library → Colours** (chapter 17).
- **Arrange by hand:** tap a prop, base or tray. **Turn** it, **Raise** it on a step, put it in the **Front**, **Middle** or **Back** row, choose what it **Stands on**, or **Put it in the middle**.
- **Keep it, to use again** keeps a shelf with its backdrop and colours; **Use one you kept** puts it on another shelf. It is kept on this device only, for you only. Saved counters and shops are on the server and open on any device.

![A niche counter with a merged box](images/counter-16-boxes.jpg)

![Turn, raise and row of a chosen prop](images/counter-19-by-hand.jpg)

**Ready-made counters (copy instead of starting again)**

- **Add one:** open a counter, tap **More**, then **Add to ready-made counters**. The list gets its own copy; the customer's counter stays as it is.
- **Use one:** on **Site designs** tap **Ready-made counters**, then **Copy** under its picture. The size stands under the name. Tap the customer or lead, then **Save for** (with their name). The copy opens for you to change. The ready-made one stays as it is.
- **Copy a customer's counter:** open it, tap **More**, then **Copy as new**. Choose the same customer **again** or **For another customer**. Its notes and files are not copied.
- **Change or remove one:** tap **Edit** under its picture, or **More**, then **Remove**. Copies made before stay as they are. Removing needs the Delete right on Site designs; at the start only the Owner has it.
- Everyone who can open Site designs sees all ready-made counters, also those made by a colleague. They are not in the Site designs list, and they have no quotation: copy one for a customer first.

![Ready-made counters](images/counter-8-ready.jpg)

**Change customer (a design saved for the wrong one)**

Open the counter or shop design, tap **More**, then **Change customer**. Tap the right customer or lead, then **Use** (with their name). This is possible only while the design is a **Draft**, has no quotation and has one revision. After that, make a new design for the other customer; a counter can be copied with **Copy as new**. **Notes and files move with it**, so the new customer's salesperson can read them. A showroom chosen before is cleared. The **Activity** tab says from whom to whom it was moved.

![Change customer](images/counter-10-customer.jpg)

**Put counters in a shop**

1. On **Site designs** tap **Put counters in a shop**. Choose **Customers’ counters** or **Ready-made counters**, and tap **Add** on each one you want. **+** gives more of the same: up to 50 of one counter and 100 in all at once.
2. Tap **Put them in one shop**. Then choose **New shop** (for this customer or someone else) or **A shop I started**. Only shops that are still a Draft can take more counters.
3. The shop opens with the counters in it. In the **3D** picture drag each one to its place, then tap **Save draft**. If nothing has to move, tap **The places are fine**.
4. On the shop's page tap **Make quotation**: all the counters are quoted together.

- **A new shop** gets a guessed room: about square, at least 4 × 4 m and 3 m high, with an entrance in the middle of the front and enough wall for everything that goes on a wall. Type the real sizes on **Walls & openings**. It keeps the cream, blue and gold of the counters where no colour was picked.
- **In a shop you started** the counters go to free places; what is there does not move. Parts without a picked colour take that shop's colours. When one does not fit, nothing is added and the message says which one: make the room bigger or take something out.
- **The shop gets copies.** Changing a counter later does not change the shop, so a quoted shop never changes by itself.
- **A counter made for another customer** gets the name of its unit type in the shop, for example *Wall showcase*, so nobody reads another customer's name on their 3D link.
- Also from: **Put in a shop** (More, on a counter or a ready-made one), **Add counters** (More, on a shop), **Use my counters** (in an empty shop), and the **Shop designs** tab of a customer or lead who has a counter.

![Choose the counters and how many](images/counter-11-join-pick.jpg)

![The counters in the shop](images/counter-13-join-room.jpg)

**Start a design**
1. Open the lead (or customer), go to the **Shop designs** tab and tap **New shop design**. Or use **New shop design** on the Site designs list and pick the customer or lead.
2. The **Floor** starts as *Ground floor*. Change it if it is another floor, for example *First floor*. For a customer you can pick the showroom.
3. Saving the first design of a lead moves it to **Requirement taken** (if it was New or Contacted).

**Pick the unit (mm, cm or inch)**

Under **Floor** (and on the design page) the box **Show sizes in** offers **mm**, **cm** and **inch**. Pick one and every size box in the Site designer, the plan, the elevation, the warnings and the design page use it: wall and opening sizes, units, shelf heights, free-standing positions. The box labels change too, for example **Length (cm)**.

- You can also type in it: with **cm** chosen, type `500` for a 5-metre wall; with **inch**, type `196.85`. Decimals are fine (cm to 0.1, inch to 0.01).
- Nothing changes in the saved design: the app keeps whole mm underneath and rounds what you type to the nearest mm. Switching the unit back and forth never changes a size.
- The choice is remembered in this browser, for all designs, and is **one choice for the whole app**: the same **Show sizes in** box is on the **Product** form and page and on the **Design library** (unit types, backdrop repeat size, eye height, props), and they all follow it.
- **Printed sheets (PDF)** from **Print** use the chosen unit too; the footer says "Sizes in inch.". The sheet the customer opens from their link always prints in mm. Data import files stay in cm.

![Walls typed in cm](images/site-designs-29-unit-cm.jpg)

![The design page with sizes in inches](images/site-designs-30-unit-inch.jpg)

**Make my shop (the easiest way: pictures only, nothing to type)**

1. Tap the big button **Make my shop** in the empty picture. A finished shop is there at once, in 3D.
2. Tap the pictures until it looks right: **Room** (the shape), **Size** (in your unit, with feet under it; **−** and **+** change it by half a metre), **Door**, **Along the walls** (the showcase), **Counters** (how many), **Props** (*Mixed*, *One kind* or *Empty*) and **Colours**. The 3D picture follows each tap.
3. Tap **Use this shop**. The furnished shop is in the design. Tap **Save shop design**.

![The big button on an empty design](images/design-f53-empty.jpg)

![Make my shop: tap the pictures, the 3D follows](images/design-f53-make-my-shop.jpg)

- **It never says no.** The units are made equal and fill each wall from corner to corner; they keep clear of the door and the corners. When a counter does not fit it is made shorter, and if there is still no room there are fewer counters. The line at the bottom says how many units and props there are. The wall with the entrance stays free.
- **Walls already drawn?** The same button is at the top of the **Units** tab. The first picture is then **My room**: your measured walls, doors and windows stay as they are and only get furnished. If the design has units, the box says how many it **replaces**; **Undo** brings them back.
- Everything can be changed after that, in the same ways as before.

![Make my shop on a phone, dark, on a design that has units](images/design-f53-phone-dark.jpg)

**Undo and Redo (always there)**

The two bent arrows above the picture take back the last change and bring it again, up to 30 steps, in every view and on every tab. A number or name you typed is one step. They also work after **Save** (save again to keep what you took back). They forget the steps when you leave the editor. The **Undo** in a message still works too.

**Start from a template (walls only)**
- Click **Start from a template** on the empty plan, or on **Walls & openings**. Pick the **Shape**: *Rectangle*, *Shop front* (a rectangle with an entrance), *Corridor* (long and narrow, entrance on the short front end), *L-shape* or *U-shape*.
- **The picture in the box shows the room you are about to draw in 3D**, with your shop's colours, and changes as you pick a shape or type a size. Turn it with a finger or the mouse; pinch or scroll to zoom. Tap **2D plan** above it for the flat plan with the wall names, their lengths and the entrance in gold. Each shape button has a small picture of its shape. On a phone the picture is at the top of the box. Nothing changes in the design until you click **Draw walls**.
- Tap a **ready size** (for example 5,000 × 4,000 mm) or type the **Width** and **Depth**, the **Wall height** (starts at 3,000 mm) and, for Shop front and Corridor, the **Entrance width** (starts at 1,200 mm, put in the middle of the front). Click **Draw walls**. A width or depth under **1,500 mm** is refused with a red message under the box, and **Draw walls** stays grey.

![A 300 mm room is refused](images/design-f8-template-too-small.jpg)

- The walls appear in order round the room with their names (*Back, Right, Front, Left*; A, B, C… for L and U) and the plan shows the room at once. L-shape: the back-right quarter is cut out (half the width × half the depth). U-shape: the middle third of the front goes in by half the depth. Change any wall after, like a typed one.
- After **Draw walls** the **Units** tab opens by itself with the room in **3D** beside it. A line at the top says the next step: tap **Fill wall** on a wall. When the units are there, it points to the **Props** tab and **Fill empty levels**.

![After Draw walls: the Units tab, the next step and the room in 3D](images/design-f40-next-step.jpg)

- If walls are already drawn, the box says it **replaces** them (with their units); the message after has **Undo**.
- Odd rooms are still typed wall by wall, below.

![Start from a template](images/site-designs-47-room-template.jpg)

![The walls drawn from the template](images/site-designs-48-template-walls.jpg)

![U-shape: the picture follows the shape](images/site-designs-51-template-u-shape.jpg)

![Start from a template on a phone, dark](images/site-designs-50-template-phone-dark.jpg)

![Start from a template: the room in 3D](images/design-f7-template-3d.jpg)

**Type the walls**
- **Add wall** for each wall, **in order around the room**, and include the **shop front** as a wall too. Walls are named A, B, C… to start with; change them to anything you like.
- For each wall: **Length** and **Height** (in the unit you chose, see below), and the **Corner** to the next wall: the angle inside the room. **90** is a normal corner (it starts at 90), **270** is a corner that sticks into the room, **135** a slanted one.
- The arrows move a wall up or down; the bin removes it at once, with its units. The message that follows has **Undo** for 12 seconds, which puts the wall and its units back. (Nothing is saved until you click **Save draft**, so **Cancel** also brings everything back.)
- **Add door, entrance, pillar…** under a wall adds an opening: Door, Entrance, Window, Pillar, Gap or Other, an optional name (*Waiting area*), mm **from the left end** of the wall (as you stand inside, facing it), the width, mm from the floor and the height (blank = full height). An opening must fit inside its wall and must not overlap another one on the same wall.

**The editor screen**
- The editor has four tabs: **Shop** (floor, showroom, salesperson, the size unit, notes, then the **Look** and **Floor pattern** sections), **Walls & openings**, **Units** and **Props**. A new design opens on *Shop*; after that the editor opens on the tab you used last.
- **On a computer or a tablet held sideways** the page itself does not scroll. The editor on the left scrolls inside its own card, with its tabs always at the top, and **each wall's name and buttons stay at the top of the card while you scroll through that wall's units**. The **2D plan / 3D / Walk / Elevation** card on the right stays where it is, at full height, so you see the shop change while you type. The title is one short line (number, revision and customer) and the Save bar is slim, so the two cards get as much height as the screen allows.
- **On a phone (or a tablet held upright)** there is one scroll for the whole page: the plan or 3D sits at the top of the screen (about 40% of it) and stays there, the tabs stay just under it, and the editor scrolls under them.

![Typing the walls, with the plan beside them](images/site-designs-2-editor.jpg)

![The editor on a phone, dark mode: the plan stays at the top, the tabs under it](images/site-designs-44-editor-phone.jpg)

![The editor in dark mode](images/site-designs-46-editor-dark.jpg)

![A wall removed, with Undo in the message](images/site-designs-45-undo.jpg)

**The plan**
- The first wall starts at the black dot and runs to the right; the room is drawn going round clockwise. Wall names are in gold, lengths in mm, openings as gold marks, with a scale bar.
- If the last wall does not end where the first one starts, the plan says **"The room does not close"** with the gap in mm and draws it as a red dashed line. Tape measurements are never exact, so a gap of up to **50 mm** still counts as closed. It is only a warning: you can save and fix it later.
- **Save draft** keeps everything and **leaves the editor open** on the same tab, with the 3D view where it was, so you can carry on. A new design moves to its own edit page after the first save. To see the design page, click **Cancel** (nothing is lost once saved). You can come back from the office and continue.
- **Your work is not lost before you save.** Every change is also kept on this device within a second. If the page closes (flat battery, a wrong tap, no internet), open the same design again on the **same device**: **Unsaved changes found** shows when you made them. **Bring back** restores them, **Throw away** deletes them and opens the saved design. Closing the box (**×**) opens the saved design and **keeps the copy for later**: the box comes again the next time you open the editor. If someone saved the design in between, the box warns you. If the design was locked in between, its page says **You have unsaved changes on this device**; tap **Show them**. The copy is yours alone.

![Unsaved changes found](images/site-designs-46-unsaved.jpg)

- **No internet?** Save says *Not saved. Your changes are still here*. Keep the page open and save again when you are connected. A **new** design is never made twice, even if the connection dropped just as you saved. A save that gets no answer stops by itself after a minute.
- **Someone else saved the same design while you were working?** Save shows **This design was saved meanwhile**. **Save mine** puts your version in place of theirs. **Use the newer one** opens theirs and throws your changes away. Close the box to keep working and decide later.
- **The design was shown to the customer or quoted while you were working?** It is locked, but your changes are kept on this device. Tap **New revision with my changes**, then **Bring back**. When there is a newer revision already, the button is **Take my changes to Rev B**.
- **Save says *Not saved* and names a unit or a wall** (for example *W2: The price can have at most two decimals*): the editor opens the right tab, the unit and the line for you. Correct the box and press Save again.
- The same design open in **two browser tabs**? Each tab keeps its own copy on the device; the newest is offered first. It is still easier to work in one.

![Not saved: the unit, the line and the box to correct are opened](images/design-not-saved-price.jpg)

![Unsaved changes found: Bring back or Throw away](images/design-unsaved-found.jpg)

![This design was saved meanwhile: Save mine or Use the newer one](images/design-saved-meanwhile.jpg)


![A shop design](images/site-designs-3-design-page.jpg)

**Units: showcases, niches and counters**

Open **Edit design** and the **Units** tab (beside *Walls & openings*). The plan stays beside it and draws every unit to scale in its unit type's colour, with its code.

![The Units tab](images/site-designs-4-units.jpg)

- **Fill wall** (one button per wall) splits the wall into equal units. Pick the **unit type** (it starts with the type you last added to that wall), a **name** (for example *Vessels*), the **unit width** and the **pillar** between units (starts at 42 mm). The box shows at once how many units fit and the mm **left over**, and a **3D picture of the shop with those units on the wall** changes as you type (on a phone it is at the top of the box). Nothing changes in the design until you click **Fill wall**. Each free stretch between openings (an entrance, a waiting area) is filled on its own. There is no pillar at the ends of a stretch.
- Example: wall A of 18,760 mm with 1,490 mm units and 42 mm pillars gives **12 units and 418 mm left over**.
- The left-over stays on screen under the wall. To use it up, open a unit and make it wider (for example the last one 1,908 mm). When you change a unit's width or pillar, the units after it in the same stretch and at the same height move along with it as soon as you leave the box. If the row then no longer fits the wall, nothing changes and a message says so. Moving a unit (changing its From left) moves only that unit.
- A unit narrower than **300 mm** is refused: the box says *A unit must be at least 300 mm wide* and **Fill wall** stays grey until you fix it.

![Fill wall refuses a 50 mm unit](images/design-f8-fill-too-narrow.jpg)

- Tapping **Fill wall** again on a wall that has units says in the box that it **replaces the 12 units now on the wall**. Click **Fill wall** (or press Enter) and the message that follows has **Undo**, which puts the old units back.
- **Corners** (any angle, also slanted walls): Fill wall stops short of a corner where its units would run into units already on the next wall, so the two walls never overlap there. The first wall you fill runs into the corner; the next one leaves the room it needs. That gap counts in the **left over**. Units already on a wall never move.
- **A counter close to the wall**: Fill wall leaves out only the units that would hit it and fills the rest of the wall. The free wall behind the counter counts in the **left over**. If nothing fits, the box says so: move the counter, or make the units narrower.

![Fill wall goes round a counter that stands close to the wall](images/design-f49-fill-counter.jpg)

![Fill wall](images/site-designs-5-fill-wall.jpg)

![Fill wall with the live 3D picture](images/design-f7-fill-3d.jpg)

![Fill wall on a phone, dark](images/design-f7-fill-phone-dark.jpg)

- **Quick fill** buttons at the top of the Fill wall box fill in the type and width for you: **Full showcase wall** (the *Wall showcase* type), **Niche run** (the *Niche* type) and **Showcases with corner towers** (showcases, plus a *High tower* in each corner with a pillar beside it). The buttons find the types by name; change the type, width or pillar after tapping if you like. A corner where a counter leaves no place for the tower gets showcases instead. A button is greyed out when no unit type of that name is switched on.
- **A tower in each corner** can also be ticked by hand, with the **Tower type** to use. A corner taken by an opening (for example the entrance) gets no tower. Widening a showcase later moves the units after it along, the corner tower too.

![Quick fill: showcases with corner towers](images/site-designs-49-fill-presets.jpg)

- **Add a unit with one tap.** Under each wall there is one button **with a picture** per wall type that is switched on: **Wall showcase**, **Dikko board**, **Niche** and **Niche case**. Tapping one adds that unit, with Mostrar's usual sizes, **beside the last unit on that wall**. If there is no room there, it goes to the **nearest free spot** on the wall: clear of doors, corners, units on the next wall and counters that stand close. If only a smaller gap is left, the unit is **made narrower to fit** and a message says so (*W4 made 500 mm wide, to fit*). A unit that does not fit at all has a **grey** picture; when nothing fits, the line *This wall is full.* shows.
- **Tap a bare wall in 3D** and the **Units** tab opens at that wall. If you were looking at its back, the picture **turns round** to its inside. It also turns when you add units to a wall you cannot see.

![A wall tapped in 3D: its pictures, and the view turned to its inside](images/design-f53-wall-tapped.jpg)

- Only unit types that are switched on show (see *Mostrar's main unit types* below).

![One-tap buttons under a wall](images/design-e6-buttons.jpg)

**Mostrar's main unit types** (owner's sketch, 17 Dec 2026; one of each, 18 Dec 2026). Five are switched on, already sized; the last two are there but switched off:

| Type | Usual size (W × H × D) | What it is |
|---|---|---|
| Wall showcase | 1490 × 2225 × 600 mm, 2 shelves | A wall showcase with a few shelves |
| Dikko board | 1490 × 2225 × 600 mm | The same box with thin rails across the back, 50 mm apart, for necks |
| Counter | 2000 × 1050 × 500 mm | A counter with a glass box on top |
| Niche | 600 × 600 × 450 mm, hung 900 mm from the floor | One opening in the wall, with its own glass |
| Niche case | 1200 × 1200 × 450 mm, hung 900 mm from the floor | One panel with 2 × 2 openings, each with its own glass |
| Drawer unit *(off)* | 1950 × 900 × 500 mm, 3 drawers | Three 650 mm drawers, made to stand behind the counter |
| High tower *(off)* | 600 × 2400 × 600 mm | Glass all round, on a wall or free-standing |

Every other type is **switched off**: it is hidden from the buttons and the unit box, but designs that already use it still open, draw and print. The Owner can switch any type on or off in **Design library → Unit types** (tick or clear **Active**). A company set up before 18 Dec 2026 gets this list once, the first time its Design library or a design is opened after the update: its old *Wall showcase*, *Counter* and *Niche* take the new sizes (no doubles), the others are switched off. After that, nothing is changed again.

**Faster unit editing**

- **Duplicate** (the double-square button between the pencil and the bin) copies a unit with everything on it: sizes, finishes, lights and props. The copy gets the next free code (W3 → W8) and goes **straight after the unit** if there is room there, otherwise into the **nearest free gap on that wall** that fits it (at its height, so a box hung above a door is fine), clear of corners and counters. No other unit moves. If nothing fits, a message says **"No room on A for a copy of W3"** and nothing is added. A free-standing counter's copy goes **right beside it, touching**: on its right if there is room, else its left, back or front. If no side has room, it goes to the **nearest free spot in the shop**. If the shop is full, a message says **"No room for a copy of C1"** and nothing is added. The message after a copy has **Undo**, which takes the copy away.
- **Copy units from** (beside **Fill wall**) copies all the units of another wall onto this one, for example the same showcases on two facing walls. Pick the wall; the box says how many units fit. Each unit keeps its **distance from the wall's left end**; units that would run past the end, cover an opening, run into a corner or hit a counter are left out and named in the box. The copies get new codes. If this wall already has units, the box says they will be replaced; the message after copying has **Undo**.
- **Tap a unit on the plan** (wall showcase, Dikko board, niche, counter): two buttons appear just above it, **Edit** and **Duplicate**. A unit moves when you drag it; a tap without moving shows the buttons. Tap an empty part of the plan to hide them.
  - **Edit** opens its unit box, from any tab: the editor switches to **Units** by itself.
  - **Duplicate** copies it in **one tap**, the same way as the Duplicate button in the list (above): same type, sizes, finishes, lights and props, placed next to it. The copy is then the tapped unit, so tap **Duplicate** again to make a row of them. **Undo** on the message takes each copy back.

![Tap a unit on the plan: Edit and Duplicate](images/site-designs-60-plan-duplicate.jpg)

**Moving units by dragging (tablet, phone or mouse)**

- **Drag a wall unit along its wall** on the 2D plan. It moves in 10 mm steps and is pulled into place when it comes close to the end of the wall, the edge of a door or window, or the next unit (it keeps the pillar between them).
- Units **cannot be pushed into each other** or over a door: the unit stops where it still fits. A box hung above a door can slide over it. A unit that already overlaps something can be dragged out.
- **Drag a counter** anywhere in the room; it stops against other units and the walls, however far your finger goes, and slides along them. To stand one outside the room, type its **X** and **Y**.
- **Turn a counter:** tap it, then drag the round **gold handle** beside it. It turns 15° at a time (type the **Angle** for any other angle).
- **Under the plan** you see the sizes while you drag: for a wall unit the distance from the left end of the wall and the free space on each side; for a counter X, Y, the angle and the gap to the nearest unit or wall (handy for walking space).
- **Undo:** each move or turn shows a message with **Undo**, which puts the unit back. The 3D view follows the move straight away. Nothing is saved until **Save draft**.
- **Tap a unit** on the plan for its buttons: **Edit**, **Duplicate** and the **bin** (Remove, with **Undo**). The same can be done in 3D: see *Moving, turning, copying and removing a unit in 3D*.
- **On a tablet or phone:** press **one finger** on the unit (or base, prop or gold handle) and drag. The page does not scroll while that finger moves. To scroll or zoom the page, start the finger on an empty part of the plan or outside it. Bases and props on the **Elevation** drag the same way.

![Dragging a wall unit: the sizes under the plan](images/site-designs-52-drag-wall-unit.jpg)

![Turning a counter with its handle on a phone, dark mode](images/site-designs-53-turn-handle-phone-dark.jpg)
- **The wall you are working on is highlighted** on the plan with a gold band and its name underlined: the wall whose units, Fill wall or Copy box you last touched, or whose row you are typing in on **Walls & openings**.

![Duplicate, Copy units from and the highlighted wall C](images/site-designs-41-duplicate-copy.jpg)

![Copy units from](images/site-designs-42-copy-units-from.jpg)

![The buttons on a phone, dark mode](images/site-designs-43-units-phone-dark.jpg)
- The **pencil** opens a unit. The box shows only **Name** and **Width** at the top: type those two and tap **Done**, and the unit is ready. Everything else is already filled from the unit type in the Design library and waits under **More options** (closed; tap it to open): code, type, height, depth, base height, glass height (0 = no glass), shelf heights (from the top of the base, for example *400, 800*), mm from the left end of the wall, pillar after it, **boards** (how many and their size, for example 2 boards of 572 × 559 mm) and the rest. A box you leave **empty** there takes the unit type's size when you tap **Done** (the 3D picture shows that size meanwhile). If a box under More options has a mistake, More options opens by itself so you can see it.

![The simple unit box: name and width, More options closed](images/site-designs-61-simple-unit-box.jpg)

![More options open, on a phone in dark mode](images/site-designs-62-more-options-phone-dark.jpg)
 The bin removes the unit (the message that follows has **Undo**, which puts it back in its place). Enter in the unit box is the same as **Done**.
- The unit box shows a **live 3D picture** of the unit beside the fields (above them on a phone). It changes as you type sizes, shelves or the shape, or pick colours and a backdrop, and uses the design's theme. Drag to turn it.

![Live 3D picture in the unit box](images/site-designs-35-unit-preview.jpg)

![The unit box in dark mode](images/site-designs-36-unit-preview-dark.jpg)
- **Codes** are suggested as you add units: the first letter of the unit type (W for Wall showcase, N for Niche, C for Counter…) and the next number. Change or clear them as you like.
- **Free-standing** units (counters, islands): tap **Counter** (or **Drawer unit** and **High tower** once switched on). A counter or tower starts at the free spot nearest the middle of the shop, always inside the walls and clear of other units. **Tap again** and the next one stands **beside the last one**, so a few taps make a row. If nothing more fits, a message says *No room for a new Counter* and nothing is added: move or remove a unit first. A **Drawer unit** goes straight **behind the last counter you added**, back to back, with its drawers facing the staff side: a front counter with its drawers takes two taps. (If the counter stands against a wall, the drawer unit goes to the nearest free spot instead.) **Drag it on the plan** (it moves in 10 mm steps and turns with its gold handle, see *Moving units by dragging* above), or type **X** and **Y** (mm from the start of the first wall: X along the first wall, Y into the room) and the **Angle**. The turn buttons turn it 15° at a time.
- A unit that overlaps another unit, covers an opening (at the same height: a unit hung above a door or window is fine) or runs past the end of its wall gets a **red outline** on the plan and a red line under it. It is only a warning: you can still save.
- Removing a wall that has units asks first, and removes its units too.
- **New revision** copies the units as well, with their backdrop and colours.

**Arched showcases.** A wall showcase can have an arched top. Open the unit with the pencil and pick a **Shape**:

- **Flat**: the normal straight top.
- **Round arch**: a half circle across the unit.
- **Shallow arch**: a gentle curve.

The space above the curve is filled in the cabinet colour, and the curve gets a thin trim in the **pillar colour**. Pick a gold pillar colour (or a gold theme) for a gold trim. Counters and islands always stay flat, so they don't show the Top shape box.

The arch always stays above the top shelf and the glass. On a tall unit with a high top shelf there isn't much room, so a Round arch comes out lower than a half circle. For a full half circle, lower or remove the top shelf. Arches don't change the price: cabinets are never on the quotation.

![Top shape in the unit box](images/site-designs-25-top-shape.jpg)

![Arched showcases in 3D, with a gold trim on W1](images/site-designs-26-arch-3d.jpg)

![Arched showcases on the Elevation view](images/site-designs-27-arch-elevation.jpg)

The printed **Wall elevation** draws the arches too:

![Arches on the printed wall elevation](images/site-designs-28-arch-pdf.jpg)

**More shapes and units hung on the wall.** The Shape box has four more choices for wall units:

- **Rounded rectangle**: a front panel with a rectangular opening whose corners are rounded.
- **Pill**: an opening with fully round ends.
- **Circle**: a round opening.
- **Hexagon**: a six-sided box, for a honeycomb wall.

The opening gets a thin trim in the **pillar colour**, the same as arches. Props stand on the levels inside the shape. In a hexagon each shelf is only as wide as the box at that height.

To hang a unit on the wall with nothing under it, tick **On the wall** in the unit box and type **From floor**: how high the bottom of the unit is above the floor. This lets you build rows of boxes one above the other, or niches above a counter. Two units on the same wall only show the "Overlaps another unit" warning when they also overlap in height. Counters and islands always stand on the floor.

In **Catalogue → Design library → Unit types**, a unit type can carry a starting **Shape** and **On the wall / From floor**, so new units of that type start that way. The **Hexagon box** type (500 × 430 × 300 mm, hung 1,500 mm up) is ready for honeycomb walls.

![Shape and On the wall in the unit box](images/site-designs-33-shape-on-wall.jpg)

![Rounded, circle and pill niches and a hexagon wall in 3D (SD/0007)](images/site-designs-31-shapes-3d.jpg)

![The same wall on the Elevation view](images/site-designs-32-shapes-elevation.jpg)

![The printed wall elevation](images/site-designs-34-shapes-pdf.jpg)

Good to know: props spread across the whole shelf, so in a circle the pieces at the ends can poke past the round edge (use fewer pieces). Boxes stacked in rows can have their labels and sizes overlap on the elevation.

The design page lists all units with their sizes, pillars and boards:

![Units on the design page](images/site-designs-6-units-list.jpg)

**Look: theme and colours**

The **Look** section (on the *Shop* tab when you edit a design) sets how the shop looks in 3D. Every colour comes from the palette in the Design library (chapter 17), so everything can be made in the workshop.

![The Look card](images/site-designs-9-look.jpg)

- **Theme**: one set of colours for the whole floor (for example *Gold, beige and acrylic*). Each theme is a small picture of a showcase in its colours: tap one, or **Plain colours**. A new design starts with the first theme.
- **Wall thickness**: one thickness for every wall, only for drawing (starts at 230 mm, a 9-inch brick wall).
- **Floor**, **Walls** and **Ceiling**: tap a swatch. The first, faded swatch means "use the theme", and its name shows underneath (*Theme: Italian white marble*). The ceiling shows in **Walk** and **Present**; the 3D view from above leaves it off so you can see in.
- **One wall in another colour** (a feature wall): under each wall on *Walls & openings*, the **Finish** swatches. The first swatch means "same as the shop walls".
- **One unit in other colours**: open the unit (pencil). Under **Backdrop and finishes** pick a **backdrop** picture for its back panel and swatches for the **cabinet**, **shelves**, **pillar**, **glass tint** and **boards**. Anything left on the first swatch follows the theme.

![Backdrop and finishes of one unit](images/site-designs-10-finishes.jpg)

**Mirror back, lit shelves, top spotlight and drawers.** Four more boxes in the unit box (pencil on a unit):

- **Drawers** (None to 6): drawer fronts with lines and handles on the unit's base. They need a base of 150 mm or more.
- **Lit shelves**: a thin warm glowing strip along the front of each shelf and under the top of the opening (under the lid on a counter). In 3D, Walk and the shared 3D link the unit also gives off a real warm light, so the props on its shelves light up. To keep the 3D quick on an iPad, only the first 16 lit units in a design give off light (wall units in wall order, then free-standing units); the rest still show their glowing strips. There are no shadows.

![Lit units lighting their props in 3D](images/design-20-3d.jpg)

![The same lit units in Walk](images/design-20-walk.jpg)

![Lit units in 3D on a phone, dark mode](images/design-20-3d-phone-dark.jpg)
- **Mirror back**: the back panel looks like a silver mirror instead of the backdrop (a shiny look, not a true reflection). Counters and towers have no back panel, so they do not show this box.
- **Top spotlight** (wall showcases, niches and boxes on the wall): one small round lamp in the middle of the top of the opening, shining down. In 3D, Walk and the shared 3D link you see the lamp, a bright pool of light on the back panel and a faint cone of light, and the lamp lights the props from above. On an arch, circle, pill or hexagon the lamp sits at the top of the shape. Each spotlight is one of the same **16 lights** as Lit shelves (a unit with both uses two); past 16 the lamp, pool and cone still show, but they light nothing. Counters and towers do not show this box. In the **Design library**, a unit type can start with it ticked (for example the Niche type).

![Top spotlight tick in the unit box (phone, dark mode)](images/design-21-spotlight-tick.jpg)

![Niches with top spotlights in Walk: lamp, pool on the back panel and the cone, on flat, circle, pill and hexagon niches](images/design-21-spotlights-walk.jpg)

**Dikko rails and niche openings** (wall units only; the unit box and the unit type box):

- **Dikko rails every** (mm; 0 = no rails, else 20 to 300; any other number shows the red message under the box at once, see the picture below): thin rails across the back panel from the deck up to the top of the glass, for neck displays. A new *Dikko board showcase* starts at 50 mm.

![A 10 mm rail gap is refused at once (phone, dark)](images/design-f8-rail-gap-phone-dark.jpg)

- **Rows** (Dikko boards only, in place of *Shelf heights*): the rows where neck stands hang on the rails. Pick how many **Rows** (up to 12), the **First row at** (height above the deck, starts at 150 mm) and the **Gap between rows** (starts at 350 mm); the rows move at once in 3D and the elevation. **Row heights** below shows the heights and can be typed one by one for uneven rows. A new *Dikko board showcase* starts with 3 rows (150, 500 and 850 mm); the Owner changes the starting rows in the Design library (the unit type's box says **Row heights** when it has rails). A Dikko board has no shelves: its rows are its levels on the Props tab (*Row 1*, *Row 2*…), and their props hang in one line against the back.
- **Openings across** and **Openings down** (1 to 6 each, flat front only): more than one opening turns the unit into a **niche panel**: a 60 mm frame in the cabinet colour runs round and between the openings, and each opening has its own glass and a small spotlight at its top. A new *Niches* unit starts at 2 × 2. A niche panel has no shelves or rails. Its rows are its levels for props: the bottom row is **Deck**, the next **Shelf 1**, and so on. Place as many props on a row as it has openings and each stands in the middle of an opening.

![Dikko rails every and Openings across / down in the unit box (phone, dark mode)](images/design-e6-unit-box-phone-dark.jpg)

![Rows on a Dikko board: 3 rows, first at 150 mm, 350 mm apart](images/design-e7-rows.jpg)

![A niche panel and a Dikko board in 3D](images/design-e6-3d.jpg)

![The same units in the wall front view](images/design-e6-elevation.jpg)

The unit type (Design library → Unit types) gives the starting values; each unit can change them. They show in 3D, Walk, Elevation, the live unit picture and the wall elevation PDF. The 2D plan and the quotation do not change.

![Drawers, Lit shelves and Mirror back in the unit box](images/design-14-unit-box.jpg)

![Mirror backs, lit shelves and drawers in 3D](images/design-14-3d.jpg)

![The same wall in Elevation: mirror backs grey with two glint marks, lit shelves as amber lines, drawers with handles on the base](images/design-14-elevation.jpg)

![The unit box on a phone, dark mode](images/design-14-unit-box-phone-dark.jpg)

![Starting Drawers, Lit shelves and Mirror back in the unit type box (Design library)](images/design-14-unit-type-phone.jpg)

**Sloped and stepped displays.** The **Deck** box in the unit box sets what the props stand on:

- **Flat** (the usual): one level surface.
- **Tilted**: the deck slopes up to the back, like a tray angled towards the customer. On a counter, its boards tilt with it.
- **Stepped**: 2, 3 or 4 steps rising to the back (pick **Steps**). Auto-fill puts one row of props on each step. A stepped deck has no room for boards: set Boards to 0 first.
- **Back raised by**: how much higher the back is than the front (20 to 600 mm; it starts at 60 mm). It must stay below the top of the unit. On a counter with low glass, keep it small so the props still fit; the free height shown for the deck is measured above the highest point.

Props stand upright on the slope or on their step. Tilted and stepped decks show in 3D, Walk, Elevation (as a gold band, or one band a step), the live unit picture and the wall elevation and prop layout PDFs. Prop counts and the quotation do not change. Hexagon units have no Deck box.

![Deck box in the unit box](images/design-15-unit-box.jpg)

![A stepped counter and a tilted counter in 3D](images/design-15-3d.jpg)

![The same units in Elevation](images/design-15-elevation.jpg)

**Round, oval and hexagon counters.** A free-standing counter or island (unit type with glass *Box on top* or *All round*) can have another outline seen from above. Open it (pencil) and pick a **Shape**:

- **Rectangle** (the usual).
- **Round**: the Width box becomes **Diameter**; the depth always equals it.
- **Oval**: fills the Width × Depth.
- **Hexagon**: points to the left and right, flat front and back, filling the Width × Depth.

The base, glass, lid and shelves follow the outline in 3D, Walk and the live unit picture; the 2D plan and the floor plan on the design sheet PDF draw the true outline. The overlap warning uses it too: two round counters 50 mm apart give no warning; pushed into each other they both turn red (just touching does not count, as for rectangles). Props stand in the largest rectangle inside the outline, so a round counter holds fewer pieces than a square one of the same size; the free room shown when you place props is measured the same way. These shapes have a flat deck and no drawers (the Deck and Drawers boxes disappear), and **Lit shelves** are not drawn on them. A counter against a wall stays a rectangle. From the front (prop layout PDF) a round counter is drawn as its width × height, like before.

![Oval counter in the unit box, with its live picture](images/design-16-unit-box.jpg)

![Round, oval and hexagon counters on the plan (C1 and C3 overlap, so both are red)](images/design-16-plan.jpg)

![The same counters in 3D](images/design-16-3d.jpg)

![The floor plan on the design sheet PDF](images/design-16-plan-pdf.jpg)

![A hexagon counter in the unit box on a phone, dark mode](images/design-16-unit-box-phone-dark.jpg)

**L-shaped and corner counters.** A free-standing counter or island can also be one **L-shape** unit with two arms. Pick **L-shape** in the **Shape** box; the boxes change:

- **Arm 1 length** (the Width): arm 1 runs the full length along the front.
- **Arm 2 length** (the Depth): arm 2 runs from the front to the back.
- **Corner on**: *Left* or *Right*, the side where arm 2 goes back. Turning the unit cannot mirror an L, so pick the side here.
- **Arm 1 depth** (front to back) and **Arm 2 depth** (side to side): each starts at 600 mm (150 mm to 10 m) and must be narrower than the other arm's length, or the box says *An arm must be narrower than the other arm's length*.

To fit a corner of the shop, move and turn it like any counter. The L shows as one unit in the 2D plan (the code sits in the corner square), 3D, Walk and the floor plan on the design sheet PDF. The overlap warning checks each arm, so a counter standing in the open corner of the L is fine; pushed into an arm, both turn red. **Fill** (Props tab) shares the props between the two arms by how many fit in each; props on arm 2 face its outer side, and the prop count includes all of them. Like round counters, an L has a flat deck, no drawers and no drawn lit shelves; boards lie across arm 1. From the front (prop layout PDF) only arm 1 and its props are drawn. One L counter is one unit on the quotation, as before.

![An L counter in the unit box: arm lengths, corner side and arm depths](images/design-17-unit-box.jpg)

![An L counter on the plan, with a small counter in its open corner (no warning)](images/design-17-plan.jpg)

![The same L in 3D: arm 1 along the front, arm 2 going back on the left](images/design-17-3d.jpg)

![The L on the design sheet PDF (corner on the right)](images/design-17-plan-pdf.jpg)

![An Island unit type set to L-shape on a phone, dark mode](images/design-17-unit-type-phone-dark.jpg)

**Panelled walls.** Each wall (Walls & openings tab) has **Fluted or panelled**: *Plain*, *Fluted* (upright half-round ribs) or *Panelled* (raised panels). Pick one and the stretch starts over the whole wall; change **From left** and **Width** for part of it, and **Flute width** (starts at 50 mm) or **Panel width** (starts at 600 mm). The finish runs from the floor to the top of the wall, in the wall's own finish colour. A stretch that runs past the end of the wall is refused beside its box. It shows in 3D, Walk, the shared 3D link and, as lines, on the **wall elevation PDF**. Nothing is added to the quotation, and a new revision copies it. (The false ceiling, cove light and pendant lights were taken out in December 2026: lights now go inside the units, see *Lit shelves* above.)

![A fluted stretch on a wall](images/design-18-wall-finish.jpg)

**Floor pattern.** The **Floor pattern** section (on the *Shop* tab, under *Look*) dresses the floor. Drawn only; nothing is added to the quotation.

- **Tile size**: checks in the floor colour (from *Look*) and the **Second floor colour**, each tile this size. **0** = a plain floor.
- **Border width**: a band this wide all along the walls, in the second colour. **0** = none.
- **Centre inlay**: a circle this wide in the middle of the room, in the second colour. **0** = none.
- **Second floor colour**: needed as soon as any of the three is set (*"Choose the second floor colour."*).

They show in 3D, Walk and the shared 3D link. The 2D plan and the design sheet's floor plan PDF show the border and the inlay (shaded on the PDF); the tile checks are left off the plans so they stay easy to read. The design page lists them under **Floor pattern**. A new revision copies them.

![The Floor pattern card](images/design-19-floor-card.jpg)

![A floor with checks, border and inlay in 3D](images/design-19-3d.jpg)

![The same floor in Walk](images/design-19-walk.jpg)

![The floor plan PDF with the border and inlay](images/design-19-plan-pdf.jpg)

![The Floor pattern card on a phone, dark mode](images/design-19-floor-phone-dark.jpg)

The 3D view changes as soon as you tap a swatch or type a size. **Save draft** keeps it.

**3D view and wall elevation**

Beside the editor, and on the design page, one card switches between **2D plan**, **3D**, **Walk** and **Elevation**. **Full screen** opens it over the whole page to show the customer; **Exit full screen** (or Esc) closes it.

![The shop in 3D](images/site-designs-7-3d.jpg)

- A design that already has units **opens on 3D**; an empty one opens on the 2D plan.
- Finishes look like the real material: **marble has veins, wood has grain, velvet, suede and fabric have a soft nap**. The colour is still the one in your palette. The pattern is drawn by the app and only shows what kind of material it is: it is not a photo of your exact stone or cloth, so show the real sample too.

**A bigger picture while you edit:** the picture and the boxes share the screen equally. Tap **Hide the boxes** (the button beside Full screen) to give the picture the whole width; **Show the boxes** brings them back. If something is wrong when you save, the boxes come back by themselves.

![The boxes hidden: the picture takes the whole width](images/design-3d-big-picture.jpg)

- The 3D shop is built from your numbers: floor, walls with the doors, entrance and windows cut out, pillars, every unit with its base, back panel and backdrop, shelves, glass, the pillars between units, and the boards. Change a unit's width and the 3D changes at once.
- The first view shows the **whole room**; the house button brings it back. Units and props throw **soft shadows**, in the editor, in Walk, on snapshots and on the customer's link.
- It is a **dollhouse view**: there is no ceiling, and the walls between you and the room are cut down low so you can see inside.
- **Turn**: drag with one finger (or the mouse). **Zoom**: pinch with two fingers, or the mouse wheel. **Move sideways**: drag with two fingers (or the right mouse button). The buttons in the corner do the same: turn left, turn right, zoom in, zoom out, and the house button goes back to the starting view.
- Glass follows the unit type (Design library → Unit types → **Glass in 3D**): wall showcases and niches have glass in front, counters and islands a glass box on top, towers glass all round. Glass is drawn only where the unit's glass height is above 0.
- Boards stand against the back of wall showcases and lie flat on top of counters.
- **Elevation** draws one wall flat from the front, to scale, like the AutoCAD wall sheet: pick the wall from the list. It shows the units with their code and name above, the base line, the glass part, shelves, arched tops with their trim, the pillars, openings dashed, each width in mm underneath, the wall's length and its height.

![Wall elevation](images/site-designs-8-elevation.jpg)

**Props: filling the units**

Open **Edit design** and the **Props** tab (beside *Units*). Props are what Mostrar sells, so their count is what the quotation is made from.

![The Props tab](images/site-designs-11-props.jpg)

- **Tap a unit in 3D** (the 3D view beside the editor): a quick tap on a showcase or counter opens the **Props** tab with that unit picked, and draws a **box** round it. Tap **Look at this unit** (the last button under the 3D view) to turn and zoom to it: a wall unit from its front, a counter from the side you are looking from. Dragging still turns the camera, and dragging a tray or prop still moves it; only a tap picks.

  ![A tap on W15 in 3D picks it on the Props tab, outlined in gold](images/props-tap-unit-3d.jpg)

  ![Look at this unit on a phone (dark): counter C5 framed](images/props-look-at-unit-phone.jpg)
- **One short line for each base, tray group and row of props.** Tap a line to open its boxes; tap it again (or another line) to close it. The **bin** is always at the end of the line. Tap a prop, tray or base in the **3D** view and its line opens by itself.

  ![The Props tab with short lines](images/props-short-lines.jpg)
- Pick the **Unit** at the top (or tap it in 3D, above). Its **levels** are listed from the bottom: the **Deck** (the top of the base), each **Shelf** and each **Board**, with the space each one has (width × depth and the height free above it).
- **Fill a level**: tap **Choose a prop…**, then tap a prop: it stands on the level at once, in a tidy row. The list window shows a small photo and the size of each prop. The props that **fit the level's height** come first, grouped by prop type (Necklace, Earring, Ring…); the ones **too tall** for the level come last, greyed, with their height (*401 mm high · room for 392 mm*), and cannot be picked.

  ![Choose a prop: props that fit the 392 mm deck grouped by type, Jumana Neck 40.1 cm and 48.1 cm greyed last](images/props-choose-prop.jpg)

  ![Choose a prop on a phone, dark theme](images/props-choose-prop-phone.jpg)

  **Many props in the library?** Type part of the name in the box at the top of the list; × shows them all again.

  ![Choose a prop: type part of the name](images/design-f41-prop-search.jpg)

  The count starts at the prop's *Default per unit* from the Design library; if that is blank, at **one neat row** across the level, half a piece apart (for example 6 neck busts on a 1.3 m shelf). For more or fewer, open the prop's line and change **Count**. The props are spread evenly, front row first. When the level already holds trays, bases or a board, the count only uses the **free gap beside them**. If there is no room at all, a message says so: move or remove a tray first, or pick a smaller prop.

  ![Props tab: a counter deck full of trays, Room for 0 beside what is here](images/props-room-for-beside.jpg)
- **Same props on…** (under the Unit box, once the unit has props): copy this unit's props to other units in one go. Tick the units, or tap **Every Gold showcase (20)** to tick every unit of the same type. Every level, count, colour and place is copied, and it **replaces** the props on the ticked units. The 3D picture shows the result before you copy, and the line under the list says where it fits (*Fits on 7 of 15 · no room on C1, C3…*). A unit with no room (for example trays already fill its deck) is named and left as it was. Trays and bases stay as they are; tick **Also copy trays and bases** to copy those too. Tap **Copy props**; the message after it has **Undo** for the whole copy.

  ![Same props on: every counter ticked, no room on the ones with trays](images/props-same-props-on.jpg)

  ![Same props on at phone width, dark](images/props-same-props-on-phone.jpg)
- **Fill empty levels…** (under the Unit box): put props on every **empty** level in one tap: decks, shelves, Dikko rows and base tops. Choose **Whole design** or **This wall**. Each empty level gets **one neat row** of one prop: neck busts on tall levels (25 cm or more, and Dikko rows), earring or ring stands on low ones such as a counter's deck under its glass. It uses the tallest prop of that kind that fits, and only the free gap beside trays and bases. Levels that already have props are not touched. The 3D picture shows the result first, and the line under it says how many levels get props and names any left empty (no prop fits, or it would stick out). Tap **Fill**; the message after it has **Undo**. Change any level afterwards as usual. To use another kind of prop for a unit type (for example rings on every counter), set **Fill empty levels with** in Design library → Unit types.

  ![Fill empty levels: the whole design gets props, with the 3D picture](images/props-fill-empty-levels.jpg)

  ![Fill empty levels at phone width, dark](images/props-fill-empty-levels-phone.jpg)
- **One prop per level.** For busts on one shelf and earring stands on the next, fill each shelf on its own.
- **Every empty row** (Dikko boards with two or more empty rows): choose the prop and how many **on each row**, tap **Fill**. For example a neck stand and 4 on a board with 3 rows places 12 necks, 4 evenly on each row.
- **All rows** (Dikko boards with two or more filled rows): **On each row**, **Left margin**, **Right margin** and **Between props**, then **Apply to all rows**: every row gets that count and spacing at once (for example 5 necks, 20 mm apart, on all 3 rows). Blank *On each row* keeps each row's count; blank spacing means even. Rows whose props were moved by hand are left as they are.

![All rows: 5 necks with a 20 mm gap on every row](images/design-e7-all-rows.jpg)

- **Spacing** (each filled level: deck, shelf, row or board; under **More options** on the row): **Left margin**, **Right margin** and **Between props**, in the length unit you chose. Blank means even, as before. With margins typed, the first and last prop sit at the margins and the rest spread evenly between them; with *Between props* typed, the props keep that gap and the group stays centred between the margins. The views move as you type, and *Room for* and the *Does not fit* warning count with the spacing. Spacing is not shown on an L counter, or once props were moved by hand (**Spread evenly** brings it back).

![Between props 20 mm on Row 1: its 4 necks close up in the middle; rows 2 and 3 stay even](images/design-e7-spacing.jpg)

![The same Dikko board in the wall front view](images/design-e7-elevation.jpg)

![Spacing boxes on a phone (dark mode)](images/design-e7-props-phone-dark.jpg)

**Bases and sub-bases (on the deck or a shelf)**

Bases are the velvet stands and risers that props stand on: a long slab on the counter, a round riser, a stepped round stand, small blocks. They sit on the **Props** tab, below the props, in the row **Bases and trays**. Tap the row to open it. When the unit already has some, the row is open and says how many, for example *Bases and trays · 2 bases, 6 trays*. A tap on a base or tray in **3D** opens it too.

![Bases on a front counter: a 3-tier round stand with two sub-bases and a printed top](images/design-e8a-bases.jpg)

- **Add a base** with one tap: one button per base type in **Design library → Base types** (at first **Counter slab**, **3-tier round**, **Round riser**, **Oval riser**, **Hexagon riser** and **Small block**). Each starts at its usual size (shown on the button) and its **price**, and you can change both afterwards.
- For each base you can set:
  - **On**: where it stands: the **Deck**, **Shelf 1**, **Shelf 2**… (see *A base on a shelf* below). A sub-base goes where its base goes.
  - **Shape**: Rectangle, Rounded corners, Round, Oval or Hexagon.
  - **Width**, **Depth** and **Height** (a round base has one size, **Across**).
  - **Tiers**: 1 is a plain block. 2 to 5 makes a stepped stand, where each tier is smaller all round by **Step in** (it starts at 40 mm) and all the tiers share the height.
  - **Colour**: from the palette. A blank colour uses the theme's board colour.
  - **Printed design**: a picture from the backdrop library, printed **On the top**, **On the sides** or on the **Top and sides**.
  - **Price (₹)**: the price of one, for the quotation. It starts at the base type's price; change it here for this customer.
- **Add sub-base** (on a base) puts the **Sub-base block** type on top of that base (when there are several sub-base types, pick one from the list). You can then change it like any base. A sub-base stands only on a base, not on another sub-base. Removing a base removes its sub-bases too.
- Bases are spread evenly across the deck, or across their shelf, and centred front to back. Sub-bases are spread across the top of their base. The 3D view, the wall front view and the printed sheets (wall elevation and prop layout) show them at once.
- **Move a base by hand**: type its **From left** (mm from the left end of the deck; for a sub-base, from the left end of its base's top). The grey number in the empty box is where it stands now. Or open the **Elevation** view and **drag the base** left or right (10 mm steps), or drag it in the editor's **3D** view (see *Moving a base with everything on it* below). Its sub-bases and the props on it move with it. **Spread evenly** (beside the Bases heading) puts every base back to the even spread, level by level (a level where that would make things overlap stays as it is). To swap two bases, drag one past the other.
- **Props on a base**: at the top of the Props tab, above *Bases and trays*, you find the **top of every base and sub-base** as a level of its own (*Base 1*, *Sub-base 2*…), listed **first**, before the **Deck (beside the bases)** (which is the deck space left around the bases), with its size and the room above it (for example *290 × 290 mm · 58 mm high*). Fill it like a shelf: pick the prop, the count, **Fill**. The top must be at least as wide and deep as the prop: a neck bust (J1 23 cm is 156 × 124 mm) does not fit the ready 120 × 120 mm sub-base and is refused (*Not changed: it would stick out*), so make that sub-base bigger first (for example 200 × 160 mm). On the Elevation view you can also drag a prop onto a base: it lands on the base only when it is right above it. A prop too tall for the room left under the glass is refused (*Too tall for Base 1: 60 mm, room for 58 mm*). On Mostrar's usual front counter (150 mm glass) a 3-tier round base leaves 58 mm, and a 50 mm sub-base on it leaves only 8 mm: use thin sub-bases (20 mm leaves 38 mm) or low props there.
- Removing a base here sends the props and trays on it down to the deck or shelf it stood on (from a sub-base: to the base under it). **What has no room there comes off**, and the message says how many. **Undo** puts everything back. The props on other bases stay where they are.

![Two sub-bases on a 3-tier round base, moved right of centre, with rings on each, on the printed prop layout](images/design-e8c-pdf-front.jpg)

![Spread evenly beside the Bases heading, on a phone (dark mode)](images/design-e8c-bases-phone.jpg)
- A base may not stick out: a change that makes the bases need more room than the deck has (for example *The bases need 1,300 mm across; the deck has 1,188 mm*), makes a base deeper than the deck, or makes a base with its sub-bases taller than the room under the glass (for example *Base 1 with its sub-bases is 200 mm tall; the deck has 148 mm free*) is refused (see *Nothing may stick out* below).
- A base on the deck needs a **flat deck** (not a stepped or tilted one). Shelves always work, but not the hanging rows of a Dikko board. Bases, trays, props and counter boards can **share one deck**, side by side, as long as nothing overlaps (see *Mixing bases, trays and props* below). A new base goes into the first free gap on the deck by itself, or on the first shelf with room when the deck is full.
- **When every level is full of props** (for example after *Fill empty levels*), a new base **makes its own room**: the props where it goes stand **on top of it**, and those that do not fit on it come off. The message says how many, for example *Base added. 6 props now stand on it, 2 came off.* **Undo** puts everything back. All other props stay where they are. A **sub-base** does the same with the props on its base.
- Bases and trays that are already there are never pushed away. When they leave no room, the message says *No room for this base* and nothing changes: move or remove one, or choose a smaller base.

![A base added to a full showcase: the props under it now stand on it](images/design-f41-base-makes-room.jpg)


**A base on a shelf**

1. Tap the base's line on the **Props** tab to open it.
2. In **On**, choose **Shelf 1**, **Shelf 2**… Everything on it goes along: sub-bases, props and trays.
3. Fill its top with props or trays as usual. The list names it *Base 1 (on shelf 1)*.

![Base 1 on Shelf 1 with its sub-base, props and a tray](images/design-f36-base-on-shelf.jpg)

- The line says where each base is (*Base 1 Shelf 1 · …*), and beside the heading you see how many are on the deck and on shelves.
- If the base, or what stands on it, is **too tall** for the gap to the next shelf, the change is refused and the message says why, for example *Base 1 is 450 mm tall; Shelf 1 has 383 mm free.*
- In **3D** a base on a shelf works like one on the deck: tap it, slide it along its shelf, remove it, **Undo**. On the **Elevation** you can drag it too.
- **If you take that shelf out later**, the base is kept. Its line says **Shelf 3 (gone)** and a message asks you to move it. Choose another level in **On**; **Save draft** waits until you do. Trays and props on a removed shelf wait in the same way.
- Shelves go by number, from the bottom. If you take out a **middle** shelf, what stood on the shelves above now follows the new numbers, so check them.
- The base count and the quotation are the same whichever level a base stands on.

![A base whose shelf was taken out (phone, dark mode)](images/design-f36-shelf-gone-phone.jpg)

- Bases are **counted and priced**: the Prop count card lists them, and **Make quotation** / **Update quotation** puts them on the quotation (see *Prop count* below).

![A base's price box](images/design-e8b-base-price.jpg)

![The Bases section on a phone (dark mode)](images/design-e8a-bases-phone-dark.jpg)

**Trays and pads (in a counter, on a showcase shelf or on a base)**

Trays are the ring boxes and earring or pendant trays with their rows of pads. They sit on the **Props** tab in the row **Bases and trays**, under **Trays**, for the unit you picked.

![Four ring trays inside a front counter and earring and pendant trays on the showcase shelves](images/design-e9-trays-3d.jpg)

- **Add trays** with one tap: one button per tray type in **Design library → Tray types**. The trays go on the first level with room (the deck, else a shelf), **as many as fit** (four ring trays in a row on the usual front counter).

![A deep counter: ring trays in front of the bases, pendant trays behind them](images/design-trays-front-back.jpg)

- For each group of trays you can set:
  - **On**: the deck, a shelf, or the top of a base or sub-base (**Base 1**, **Sub-base 2**, also a counter slab), like props. Trays on a base lie flat and must fit on its top.
  - **Lies**: **Flat** (as usual) or **Standing (against the back)**: the trays stand on their front edge against the back panel, leaning back 15°, like the trays in a showcase. Standing is offered only in units with a back panel (showcases, wall units, niche rows), not on a counter and not on a base.
  - **From left**: mm from the left end of the level. Blank spreads the trays across the level; a number packs them side by side from there, so other trays, bases or props can use the rest.
  - **From front**: mm from the front edge of the level (or base top) to the front of the trays. Blank = in the middle, front to back. Not for standing trays (they stay against the back).
    - **A deep counter with bases:** bases always stand in the middle, front to back. New trays go in the **free row in front of them**, and when that is full, in the row **behind them**. The same happens when you change **On** to *Deck*, and **Fill** fills just that row.
  - **Place**: one tap puts the group **Left**, in the **Centre** (the middle of the level or base top, across and front to back), on the **Right**, or **Spread** across the level as before. It fills in From left and From front for you. When you have moved the group with the arrows, Place shows *Moved by hand*.
  - **Move** ◀ ▶ ▲ ▼: moves the group **10 mm** a tap; **hold** an arrow to keep moving (made for tablets). ▲ moves it towards the back, ▼ towards the front. Each step is checked like everything else: a step that would stick out of the level or base top, or land on another tray, base or prop, is refused with an alert and the moving stops. Standing trays have ◀ ▶ only.
  - **Trays**: how many. **Fill** types the most that fit on that level.
  - **Price of one (₹)**: starts at the tray type's price, pads included.
  - **Pads** (ring slots, earring pads, pendant pads), **Rows** and **Columns**.
  - **Width**, **Depth** and **Height** of one tray.
  - **Tray colour** (blank = the theme's board colour) and **Pad colour** (blank = the theme's prop body colour).
- Trays are laid out evenly in rows, front row first, like props. The 3D view, Walk, the wall front view and the printed sheets show them.
- **No room?** Trays push nothing away. The message says *No room for these trays* and nothing changes: move or remove props, a base or trays, or choose a smaller tray.
- **Colours:** new bases, trays and pads start in a colour you can see against what is behind them. What is already in a design keeps its colour.
- New trays go into the **first free gap** by themselves: on an empty level they pack from the left, so the next tray type goes on their right (four ring trays, then an earring tray beside them).
- Trays have **no lid** (since 21 Dec 2026; trays that had one were changed to lid-free).
- Trays need a **flat deck**, a shelf or a base top. A Dikko board's rows take props only (its deck takes all three).
- A standing tray is drawn standing in the 3D view, Walk, the wall front view and the printed sheets; it takes less depth but more height (a 350 × 250 × 40 mm tray stands about 255 mm tall). The 2D plan shows units only, as before. The quotation counts standing and flat trays the same.

**Arranging a row of props in a pattern (Arrange)**

Puts a whole row in a curve, a V, a zig-zag and more, without moving props one by one:

![Tap a prop in 3D, then Arrange row](images/arrange-button.jpg)

1. In the **3D** view, tap a prop, then **Arrange row** above the picture. Or open the row on the **Props** tab and tap **Arrange…**.
2. Tap a picture button: **Rows**, **Centre piece**, **Staggered**, **Zig-zag**, **Curve**, **V**, **Pyramid**, **Groups**, **Diagonal** or **Circle**. Each small drawing shows your own props from above, with the front of the shelf at the bottom. The 3D picture shows the shelf (gold line) with the pattern. A grey button says why it cannot be used, for example *Needs 6 or more*.
3. If you like, change it with **Closer**, **Wider**, **Flatter**, **Deeper** and **Flip** (for Rows: **Fewer rows** and **More rows**).
4. Tap **Place**. Nothing changes in the design before that. **Undo** in the message puts everything back.

![The Arrange box: patterns on the left, the shelf in 3D on the right](images/arrange-box.jpg)

![The Arrange box on a phone (dark mode)](images/arrange-box-phone.jpg)

- **The count never goes down by itself.** When not all props fit, the button says it, for example **Place 55, remove 5**.
- **Which levels:** **This level**, **This unit** (all its filled levels) or **All 7 × Wall showcase** (every unit of that type with props). Only the pattern is copied: each level keeps its own props and count. The button says how many levels change; a level where the pattern does not fit stays as it is and is named.
- **As now** keeps the row as it stands and shows buttons to tidy it: **Left**, **Centre**, **Right**, **Front**, **Middle**, **Back** and **Equal gaps**.
- **With bases:** the top of a base is a level of its own, so its props get their own pattern. Props on the deck or shelf around a base keep clear of it and of trays. Arrange never moves a base or a tray.
- An arranged row stands where you put it. When you make the unit narrower or copy the props to a smaller unit, arrange it again.
- Props of the same size on one level (for example the same neck in two colours) are arranged together.
- On a Dikko board's rows and an L counter you can use the patterns, but not the tidy buttons under **As now**.

**Moving trays or a row of props by hand (Place and the arrows)**

Counters have no front view to drag in, so every tray group, and every row of props on a flat level (deck, shelf or base top), has **Move** on the Props tab. Tray groups also have **Place**; for props use **Arrange** (above):

- **Place**: **Left**, **Centre**, **Right** or **Spread**. *Centre* puts three ring trays in the middle of Base 1.
- **Move** ◀ ▶ ▲ ▼: 10 mm a tap; hold to keep moving. ▲ = towards the back, ▼ = towards the front.
- Props placed with Arrange or the arrows become *placed by hand* (their count is then fixed; **Spread evenly** spreads them out again and gives the count back).
- Every step is checked: *Not changed: it would stick out — C2: Sub-base 3 and the props on Base 2 overlap: move one* means that spot is taken (here a sub-base sits in the middle of Base 2, so the props cannot be centred there).
- Not on a Dikko board's rows or an L counter's two arms (those keep the even layout and the Elevation view).

![Place and Move on a tray group on Base 4 (desktop)](images/design-tray-place-desktop.jpg)

**See where it lands (dragging in 3D)**

Whatever you drag in the editor's 3D view (a prop, a row, trays, a base or a whole unit), the real one **stays where it is**, in a yellow outline. A **see-through copy** goes with your finger:

- **Green line and a tick:** it fits here. Let go and it lands here.
- **Red broken line and a cross:** it does not fit here. The words at the top say why, for example *Something is in the way*, *Off the edge* or *Goes through a wall*. A **green copy** waits at the last spot that fits: let go, and it lands **there**. It does not jump back to the start.
- The words at the top also say how far the next thing is, for example *40 mm to the next one* or *Touching the edge*, in the unit you chose (mm, cm or inch).
- **Green lines** show when it is **In line** with something else, or in the **Middle**. It is pulled there gently when you come close.
- Nothing changes in the design until you let go. One message, one **Undo**.

![A wall showcase held over the next one: the red copy with a cross and the reason, the green one where it will land](images/design-3d-land-red.jpg)

![A wall showcase that fits: green line, tick, and the distance at the top](images/design-3d-land-green.jpg)

**The round arrows**

Tap a prop, tray, base or unit: **round arrows** come just under it, or beside it when there is no room (on a phone: in the strip under the picture).

- **One tap** moves it 10 mm. **Hold** the arrow and it keeps moving; let go and it lands. Each tap or hold is one **Undo**. Only the last message shows; tap **Undo** and the one before comes back, so three taps can be undone one by one.
- Left is left and right is right **as you see it on the screen**. The up arrow moves it away from you, the down arrow towards you.
- Bases, standing trays and units on a wall have only left and right.
- What you drag stays chosen after you let go, so the arrows are there at once for the last few millimetres.
- The square **Up** and **Down** buttons are something else: they move it to the next shelf.
- Dikko rows and props on an L counter have no arrows, and do not drag.

![The round arrows beside a tapped prop](images/design-3d-arrows.jpg)

![The arrows on a phone, in the strip under the picture (dark mode)](images/design-3d-arrows-phone.jpg)

**Dragging trays, props and bases in the 3D view**

You can also move props, trays and bases straight in the editor's **3D** view (the hand pointer shows what can be dragged). First choose with the switch above the picture, **Move: One prop | Whole row**:

- **One prop** (how it starts): only the prop you press moves. You can slide it past a neighbour to a free spot behind it.
- **Whole row**: all the props placed together on that level move as one.
- **Trays** always move as a whole group, whichever is chosen.
- The **yellow outline** shows where it started: the one prop, or the row. The **green or red** one goes with your finger.

![One prop: the neck stays in its yellow outline, the green copy shows where it lands, in line with the others (tablet, full screen)](images/design-3d-move-one-prop.jpg)

![Whole row: all the necks of the shelf move together](images/design-3d-move-whole-row.jpg)

![One prop dragged on a phone (dark mode)](images/design-3d-move-one-prop-phone.jpg)

**Moving a base with everything on it**

- **Press on the base itself and slide left or right.** Its sub-bases, props and trays go with it. The *One prop / Whole row* switch makes no difference to bases.
- **Press on a sub-base** to move only that sub-base (and what is on it) along the top of its base.
- **Press on a prop or tray** standing on the base to move just that, as above. On a tablet or phone a prop or tray that touches your finger wins over the base under it, so press an empty part of the base, or zoom in with **+** first.
- A base stays in the middle from front to back. It cannot land on another base, a tray, a prop, or past the end of the deck.
- When you let go, the message says *Base 1 moved* (or *Sub-base 2 moved*). **Undo** puts back the base and everything on it.
- A short tap on a base only picks its unit; the base moves once you really slide.
- A base can go past another base when there is room for it on the other side.

![A base dragged with what stands on it: red where the next base is, green where it will land (tablet, full screen)](images/design-3d-move-base.jpg)

![Only the sub-base being dragged on its base: the other sub-base is in the way](images/design-3d-move-sub-base.jpg)

![A base dragged on a phone (dark mode)](images/design-3d-move-base-phone.jpg)

**Moving, turning, copying and removing a unit in 3D**

1. **Tap the unit** (a counter, showcase or niche; tap its cabinet, not a prop). A **yellow box** shows round it, with its name and buttons at the top left (on a phone: under the picture).
2. **Drag it.** A counter slides over the floor, a wall unit along its wall. It cannot land on another unit, a door or a wall, and is pulled gently to the wall's end, a door or the next unit when it comes close. Everything in the unit goes with it.
3. **Up** and **Down** (every unit on a wall): see below.
4. **Turn** (counters only): the two round arrows turn it 15° at a time. When there is no room, a message says so.
5. **Duplicate** puts a copy beside it, already chosen, so you can drag it to its place. **Remove** takes the unit away.

- Each move, turn, copy or removal shows a message with **Undo**.
- **Two fingers always zoom.** If you started to drag and put a second finger down, nothing moves.
- **You can also choose it in a list:** pick it under **Unit** on the Props tab, or tap its name on the **Units** tab. The buttons in 3D then act on that unit. To drag it, tap it in the picture first. A unit you just **added** is chosen by itself.
- Only the unit with the yellow box moves. Dragging anywhere else still turns the camera, so nothing moves by accident.
- To pick a prop, tray or base of that unit, just tap it. Tap the floor to let go of the unit.
- On a phone the buttons show only their pictures.

![A counter chosen in 3D, with its buttons](images/design-3d-unit-chosen.jpg)

![A wall unit on a phone: the buttons are under the picture, Up and Down on the left](images/design-3d-unit-chosen-phone.jpg)

![W3 picked in the Unit list: the 3D buttons act on it](images/design-f41-unit-from-list.jpg)

![A unit chosen by its name on the Units tab (phone, dark mode)](images/design-f41-unit-from-list-phone.jpg)

**Raising and lowering a unit on the wall**

1. Tap the unit's cabinet in the **3D** view.
2. Tap **Up** or **Down**: 10 mm a tap. **Hold** the button to keep moving; it goes faster after a moment. Then tap to set the exact height.
3. Read the height on the bar: *900 mm from floor* (in mm, cm or inch, as you chose).

- It works for every unit on a wall: showcase, Dikko board, niche case, hexagon and the others. Counters and islands stand on the floor, so they have no Up and Down.
- A unit that stands on the floor becomes **On the wall** when you raise it, and **From floor** is filled in for you. Go **Down** to 0 and it stands on the floor again.
- It stops at the floor, at the top of the wall, and right against another unit or an opening.
- Everything in the unit goes with it. A **pillar** beside it stays on the floor, in 3D, on the elevation and on the printed sheets.
- One long hold is **one Undo**.

![A Dikko board raised with Up; its height shows on the bar](images/design-3d-unit-up.jpg)

**Moving a base, trays or props to another shelf**

1. Tap the base, tray or prop in the **3D** view.
2. Tap **Up** or **Down**. It goes to the next deck or shelf where it fits. It stays chosen, so you can tap again.

- A **base** takes everything on it: sub-bases, props and trays. A sub-base has no Up and Down; tap the base under it.
- With **One prop** only the tapped prop goes. With **Whole row** the row goes.
- **Trays** go as a group.
- On a **Dikko board** props go from one hanging row to the next.
- Props already on that shelf stay. The moved ones take a free place beside them.
- A shelf that is too low or full is passed over, and the message says so: *It is too tall for Shelf 1.* or *Shelf 1 has no room.* When no shelf fits, nothing changes and the message says why.
- **Undo** in the message puts it back.
- Counts and prices never change.

![Base 1 moved from the deck to Shelf 1 with everything on it](images/design-3d-base-up.jpg)

![One prop of a Dikko row moved up to Row 2; the other two stay](images/design-3d-prop-up.jpg)

**Removing a prop, trays or a base in 3D**

- **Tap a prop** (tap, do not slide). It gets a yellow outline, and its name with a **Remove** button shows at the top left of the picture (on a phone: under it, as a bin). Its unit is chosen as well, as before.
- With **One prop**, Remove takes just that prop; the others stay where they stand. With **Whole row**, the button says *Remove row (3)* and takes the row.
- There is no "are you sure" question: the message says *… removed*, and **Undo** puts back just what was removed, even if you changed something else in between. The message stays about 12 seconds.
- On a tablet or phone a tap just beside a small prop chooses it too.
- Tap the floor or anything else to let go of the prop. Nothing is removed until you press Remove.
- Dikko props and props on an L counter do not drag in 3D, but they can be removed this way.
- **Trays:** tap any tray of a group. **Remove one** takes one tray away (the others are arranged again), **Remove all 6** takes the group.
- **A base or sub-base:** tap the base itself. With things on it the button says **Remove with all on it**: its sub-bases, props and trays go too. The other bases stay where they are. **Undo** brings everything back.
- To remove a base but **keep its props**, use the base's bin on the **Props** tab: it sends them to the deck, as many as fit; the message says how many came off, with **Undo**.

![A base tapped: yellow outline and Remove with all on it](images/design-3d-remove-base.jpg)

![A tray group tapped: Remove one or Remove all](images/design-3d-remove-trays.jpg)

![One bust tapped: yellow outline and the Remove button (desktop, full screen)](images/design-3d-remove-prop.jpg)

![Whole row: the button removes all three](images/design-3d-remove-row.jpg)

![Removing trays on a phone (dark mode)](images/design-3d-remove-prop-phone.jpg)

How dragging works:

- **Press on a tray or a prop and slide your finger** (or hold the mouse button and move). It stays on its own level (deck, shelf or base top). Sliding never takes it to another level or unit; use **Up** and **Down** for another shelf.
- **On a tablet or phone you need not hit it exactly:** a press just beside a small prop or tray (within about 5 mm of it on the glass) grabs it too. The nearest one wins. With a mouse, point right on it.
- Press **further away** to turn the camera as before.
- **Only what you can see is grabbed.** A press on a wall, shelf or cabinet turns the camera, even when a tray, prop or base stands behind it. Glass in front is fine.
- If you let go where it does not fit, it lands on the **last spot that fits**.
- When you let go, one message says *Trays 1 moved*, the prop's name and *moved* for one prop, or the prop's name and *row moved* for the row, with *Stopped at the last spot that fits* when it was blocked. **Undo** puts it back where it was.
- Props that already overlap can be pulled apart; they just cannot be pushed into something new.
- To put something on **another shelf**, tap it and use **Up** or **Down** (above), or drag a prop on the **Elevation** view (wall units). Dikko rows and an L counter's two arms do not drag in 3D.
- Standing trays slide left and right only (they stay against the back).
- Dragging works in the editor only: not in **Walk**, on the design page or on the customer's link. If two small props sit close together and the wrong one moves, tap **Undo** and press closer to the one you want, zoom in with **+**, or use the arrows on the Props tab.

![A tray group dragged on a counter in the 3D view (tablet, full screen)](images/design-3d-drag-desktop.jpg)

![A counter's trays dragged on a phone (dark mode)](images/design-3d-drag-phone.jpg)

![A press on the counter just below a tray still grabbed it: the tray moved and the camera stayed still](images/design-3d-near-grab.jpg)

**Mixing bases, trays and props**

Real counters mix them: a deck with ring trays on the left, a base with a bust in the middle and props on the right. Every unit (counters, showcases, niches, Dikko decks) can hold them together. The Props tab keeps them apart for you: Fill uses the widest free stretch on the level, a new base or tray takes the first free gap, and **From left**, **Place** and the **Move** arrows move one by hand. If two of them would sit on the same spot, the change is refused, for example *Base 1 and Trays 1 overlap: move one (From left, the margins or the elevation).* In a niche unit, a tray or base must fit inside one opening.

![Lies (Flat or Standing) and From left on a tray group, on a phone (dark mode)](images/design-mix-standing-phone.jpg)

![A pendant tray on Base 4 of a counter (On: Base 4), on a phone (dark mode)](images/design-tray-on-base-phone.jpg)

![Standing trays in a wall unit on the printed prop layout](images/design-mix-standing-pdf.jpg)
- Nothing may stick out: a change that puts more trays on a level than fit, or trays taller than the room, or more trays on a base than its top holds, is refused with an alert, for example *Trays 2: too tall for Deck: 200 mm, room for 148 mm* or *Trays 3: does not fit: 3 on Base 1, room for 2*. Trays on a base also may not overlap the props on that base. If you remove a base, its trays go back to the deck.

![The Trays section on a phone (dark mode)](images/design-e9-trays-phone.jpg)

![Necks hanging on the rails in 3D](images/design-e7-3d.jpg)

![The prop layout PDF draws the rows and spacing the same way](images/design-e7-pdf.jpg)
- On a filled level: change the **Count**, **Swap for** another prop (all of them on that level), the bin removes them all, and **Body** and **Metal** pick the props' colours (the first swatch = the theme's prop colours). Props in another colour are counted as a separate line.
- **Swap for** on the **Props** tab opens the same window with photos: tap the new prop. Props too tall for the level are grey. (On the **Elevation** it is still a list.)
- **Swap for a bigger prop:** when fewer of the new prop fit, the count goes down by itself and a message says so (*Only 10 fit: count lowered from 14*). **Undo** on the message puts the old prop and count back. The count never goes up by itself. Props you placed by hand stay where they are when the new ones fit there; else they are arranged evenly. A prop that does not fit at all (too tall) is refused, with the reason.

![Swap for a bigger prop lowers the count](images/design-f49-swap-count.jpg)
- **Props you can see:** when the theme's prop colour is too close to the back panel (navy on navy), **new** props start in the palette colour that stands out best, for example *Beige velvet*. You can change it under **Body**. Props already in the design never change colour by themselves, also when you pick another theme later: check their **Body** colour then. Behind a backdrop **picture** or a mirror the app cannot know the colour, so there the theme's colour is used.

![Props first, in a colour that shows](images/design-f40-props-first.jpg)

- **Warnings** (in red; you can still save): *Does not fit: 72 on Shelf 1, room for 28*, *Too tall for Shelf 1*, *Some props stand off the shelf*, or *Shelf 3 is not on this unit any more* after a shelf was taken away (move or remove those props).
- A prop without a 3D model shows *Needs 3D model* and is a grey block of its real size in 3D.

**Single props on the elevation**

On the **Elevation** view (beside the editor), each prop is drawn on its shelf.

![Moving, swapping or removing one prop](images/site-designs-12-elevation-props.jpg)

- **Tap a prop** to pick it (it turns gold). Underneath, **Swap this one for** changes just that piece to another prop, and **Remove this one** takes it away.
- **Drag a prop** left or right along its shelf, or up or down onto another shelf of the same unit. With a keyboard: pick it, then the arrow keys (left/right 10 mm, up/down a shelf).
- Once you move, swap or remove a single piece, that level shows *14 placed by hand*. **Spread evenly** on the Props tab spreads them out again.
- Counters and islands are not on a wall's elevation: change their props on the Props tab.

![Props in 3D](images/site-designs-13-3d-props.jpg)

**Prop count**

The **Prop count** card (at the bottom of the editor's **Props** tab, and on the design page) adds up every prop in the design, one line per prop and colours, for example *UVI neck bust · H 30 cm, Plain / Plain: 70*. It changes as you type; **Save draft** keeps it. A new revision copies the props too.

![The prop count](images/site-designs-14-prop-count.jpg)

Below it, the **Base count** lists the bases and sub-bases the same way the quotation counts them: the same base type, size, colour, printed design and price make one row, for example *3-tier round · Round 450 × 450 × 90 mm, 3 tiers · ₹750.00 · 1*. On the quotation each row becomes a line such as *Base: 3-tier round – Round 450 × 450 × 90 mm, 3 tiers, Bottle green velvet*, in Nos, at that price; the line can still be changed on the quotation, and goes on to the order and the job card like any line. Changing a base after quoting shows **Design changed** on the quotation. The design sheet PDF's table is called **Props and bases**.

Below the bases, the **Tray count** lists the trays the same way: the same tray type, size, pads, colours and price make one row, and its title gives the totals, for example *Tray count (12 trays, 152 pads)*. On the quotation each row is one line, for example *Tray: Ring tray 4 × 5 – 4 × 5 ring slots, 350 × 250 × 40 mm, Maroon velvet* × 4 at the tray price. The pads are part of the tray price. The order and the job card take the same lines from the quotation.

**Nothing may stick out**

The editor checks the whole design after each change: when you leave a box, let go of a drag or tap a button. A change that would make something stick out is **refused**: the old value comes back at once, and a red alert says what would have gone wrong, for example *Not changed: it would stick out. A · W1: Runs 500 mm past the end of the wall.* It refuses:
- a wall unit running past the end of its wall, covering a door or window, taller than the wall, or overlapping another unit;
- a counter going through a wall or into another unit (in 3D it lands on the last spot that fits; on the 2D plan it stops at the wall);
- more props than fit on a level, props too tall for it, or props standing off it;
- bases wider or deeper than the deck or shelf (or sub-bases wider than their base), or too tall for the room above.

One exception: when you take out a **shelf** that things stand on, they are kept and the message *Kept, but its shelf is gone* asks you to move them before you save.

Close the alert with its **×**. Change something else first (for example make the next unit narrower, then widen this one). A design saved before this check may already have something sticking out: it opens as usual and shows the problem in red, but **Save draft** refuses until it is fixed and lists what still sticks out.

![A change that would stick out is refused](images/design-e12-refused.jpg)

**Walking through the shop**

The **Walk** view (beside 2D plan and 3D) puts you inside the shop at eye height, with the ceiling on, so the customer can see their showroom as if standing in it. Tap **Full screen** first when showing the customer.

![Walking through the shop](images/site-designs-15-walk.jpg)

- You start **just inside the Entrance**, looking into the shop (in the middle of the room if the design has no Entrance).
- **On a tablet or phone**: push the round **stick** (bottom left) to walk forwards, backwards or sideways; drag anywhere else on the picture to look around.
- **On a laptop**: click the picture once, then **W A S D** or the **arrow keys** walk (left and right arrows turn); drag with the mouse to look around.
- The buttons bottom right turn left, turn right, and the house button goes **back to the start**.
- Walls stop you; counters and showcases do not (you can walk through them, so you never get stuck).
- The eye height comes from Design library → **Walk mode** (1,600 mm to start).

- The ceiling has round **lights**, soft light falls on the walls and a marble floor shines a little. **These lights are for the picture only:** they are not in the design, the quotation or the printed sheets. On a slow tablet the floor shine switches itself off so walking stays smooth.

**Present: let the shop show itself**

On the design page, tap **Present** (beside Full screen). The shop fills the whole screen and the camera goes round by itself: in at the entrance, then slowly along each wall that has units, and round again.

![Present: the tour of the shop](images/design-f39-present.jpg)

- **Touch the picture** (or press a walking key) and the tour stops where it is, so you or the customer can look round and walk. **Play tour** starts it again; **Pause** holds the picture.
- **✕** or Esc closes it.
- A shop with nothing on its walls gets a slow look round the room.
- If the tablet or computer is set to *reduce motion*, the tour waits until you tap **Play tour**.
- It shows the **saved** design, so save first. Present is not in the editor.

![Present on a phone, dark mode](images/design-f39-present-phone.jpg)

**Snapshots**

On the design page, **Take snapshot** (shown in the 3D and Walk views) saves a picture of exactly what is on screen to this revision's **Files** tab, named *Snapshot 1.png*, *Snapshot 2.png*… Turn or walk to the view you want, then tap it. The customer **Design sheet** (see Print below) uses these pictures. Snapshots are removed like any other file. Accounts can look and walk but cannot take snapshots. Snapshots are taken from the design page, not the editor, so they always show the saved design.

**Shown to customer**

When the customer has seen the design, tap **More**, then **Mark shown to customer** on the design page and confirm. The status becomes **Shown to customer** and the revision is **locked**: any change after this is made in a **New revision** (Rev B…), so there is always a record of what the customer saw. You can still walk through it and take snapshots.

![The design page on a phone: one main button and More](images/design-f40-phone-more.jpg)

![A revision shown to the customer](images/site-designs-16-shown.jpg)

**Make quotation**

When the props are placed, tap **Make quotation** on the design page. The app counts the design and opens a new **Draft quotation** in the quotation editor, for the design's lead or customer (a lead that has since become a customer is quoted as the customer):

- **Props:** one line per catalogue size and colours, for example *UVI neck bust, H 30 cm – body Beige velvet* with the count of every piece of that size and colour in the whole shop. The rate comes from the price list, as on any quotation. A colour left blank on the design is the theme's colour.
- **Backdrops:** one line per backdrop, priced the way the Design library says: **per piece** (one for each unit that uses it), **per sq ft** (width × height above the base of those units, added up) or **lump sum** (1). The rate comes from the library and GST starts at 18%; both can be changed on the line.
- Cabinets, glass and lighting are never priced.
- **Extra charges** are not added by themselves: add the ones you need with **Add from list…** in the editor and type the amount. Set any discount within your limit, then save and send as usual.

The quotation shows **Shop design SD/0001 · Rev A** in its summary, and the revision becomes **Quoted** and is **locked**. The design page then shows **Open quotation** instead of Make quotation; each design has one quotation (later revisions open the same one). Once the order made from it is cancelled, **Make quotation** makes its next version. If that quotation was made by mistake, delete it while it is still a Draft that was never sent: the revision goes back to **Draft**, so you can change it and tap Make quotation again.

![Make quotation on a shop design](images/site-designs-17-make-quotation.jpg)

**When the design changes after quoting**

Make a **New revision**, change it (for example W5 from 72 to 60 busts) and save. If the new revision counts other props or backdrops, the quotation shows **Design changed after this quotation** with an **Update quotation** button. Moving a unit or changing a wall colour does not show it; only a change in what is priced does.

**Update quotation** counts the design lines again from the newest revision. Your typed lines and charges stay. Each product keeps its discount %; bases, trays and backdrops also keep the price, HSN and GST you typed (a price you never changed follows the design). Lines that changed in the design, so that nothing could be kept, are named under **Check these lines** and in Activity, with what was typed before; so are backdrops whose price in the Design library is not the one on the line.

![Check these lines](images/quotations-17-check-lines.jpg)

 A **Draft** is updated as it is; a **Sent, Approved, Rejected or Expired** quotation becomes the **next version** (v2) with the new counts, just like Revise. The newest revision then becomes Quoted.

![The design changed after quoting](images/quotations-14-design-changed.jpg)

![A quoted revision](images/site-designs-18-quoted.jpg)

**Print**

On the design page tap **More**, then **Print**, and pick a sheet. It downloads as a PDF of this revision, drawn from the design as it is now. None of the sheets show a price.

- **Wall elevation** (A3 landscape): one strip per wall, every wall drawn to the same scale. It shows each unit with its base, glass and shelves. Each unit's code is at its top, its base and glass heights on the left and its full height on the right. The section names are above, with neighbouring units of the same name sharing one bracket (for example *VESSELS* over W1 and W2). Under the wall is the chain of widths: units, 42 mm pillars and gaps, adding up to the wall's length. Doors and windows are dashed boxes; the Entrance is marked in gold.
- **Prop layout** (A3 landscape): page 1 is the floor plan of the whole shop with the unit codes. Then comes one row per wall, and a row for the counters and islands. Each unit is drawn from the front, with its props as outlines at their real size, where the Props tab puts them. Under each unit is a label such as *Necklace bust x 18*. A unit whose props all stand on boards shows *NECKLACE · 2 boards x 4 props*. The **product key** at the end lists each prop type with its units, for example *Necklace C12–C14, W1–W5*.
- **Design sheet** (A4, for the customer): the shop name, floor, design number, revision, date, salesperson and theme. Then every **snapshot** of this revision (newest first), the floor plan, and the **props table** (each prop with its photo, its colours and how many, and the total; chapter 16, *Item photos*).

Anyone who can open the design can print it.

![The Print box](images/site-designs-19-print.jpg)

![The wall elevation sheet](images/site-designs-20-wall-elevation.jpg)

![The prop layout sheet](images/site-designs-21-prop-layout.jpg)

![The design sheet's props table](images/site-designs-22-design-sheet.jpg)

**Sharing the design with the customer**

Make the quotation from the design (**Make quotation**), then use the quotation's **Send on WhatsApp** or **Email**. Below the usual message the box adds two lines: the **design sheet** link and the **See your shop in 3D** link. Edit the message if you like and send it.

![The Send box with the design links](images/site-designs-24-share-box.jpg)

- The customer taps the 3D link and the shop opens on their phone, tablet or computer **without signing in**. At the top they see your logo and the name of their shop.
- They can turn the shop with a finger, tap **Walk** to walk through it (**3D view** goes back), and tap **Present** to watch the tour. They cannot change anything, and **no prices** and no document numbers are shown.
- **Call us** and **WhatsApp** reach you with one tap. They use the company phone in **Settings → Company**: keep it right. No phone there, no buttons. **WhatsApp** shows only for a mobile number.
- A line under the picture says how long the link works: until the quotation's **Valid till** day. After that, or once the quotation is **revised**, the page says **This link has closed** and asks the customer to contact you: send the new version's links.
- **Design sheet (PDF)** at the bottom opens the same A4 design sheet as **Print → Design sheet**.
- Snapshots on the design sheet are as they were taken.

![The 3D link on a phone](images/site-designs-23-shared-3d.jpg)

**Revisions**
- **New revision** (under **More** when it is not beside the main button) copies the walls and openings into the next letter (Rev B, Rev C…) under the same number (SD/0001). The older revision is marked **Superseded** and can no longer be changed; the **Revisions** card links to each one. A revision can be copied while it is a Draft, after it was shown to the customer, or after it was quoted. Opening the edit page of a locked revision says why it is locked: the customer has seen it, a quotation was made from it, or a newer revision exists.

![Why a revision is locked](images/design-f8-locked-reason.jpg)

- The Site designs list shows the latest revision of each design (**Latest only**); pick **All revisions** to see the older ones too.
- Only the Owner can **delete**, and only the newest revision. The one before it becomes the working revision again.
- **Site photos** of the shop go in the **Files** tab (photos or PDF, as on other pages), next to the snapshots.

## 19. Orders

An order is a confirmed sale. It is made from a quotation, so there is no "New order" button on the Orders screen.

### Make an order from a quotation

1. Open the quotation and choose **Customer said yes**.
2. Check the customer and the **total**.
3. **Promised delivery date**: tap **15**, **30**, **45** or **60 days**, or pick any day in the calendar. It starts at 30 days.
4. **We fit it at the shop (installation)** is ticked by itself when the quotation has an installation or fitting charge. Change it if that is wrong.
5. Add a note if you like, and choose **Make order**.

![Customer said yes](images/orders-2-convert.jpg)

**Give these free?** The box asks this when an item has no price (₹0), and names the items. Tick it only if the customer really gets them for nothing. Without the tick no order is made. To charge for them, click **Cancel** and add the price to the quotation first. You are not asked about a charge of ₹0, or an item with 100% discount.

![An item without a price: give it free?](images/orders-12-give-free.jpg)

One save records the quotation as sent and approved and makes the order. If something is wrong (the valid-till date has passed, the discount is above your limit), nothing is saved and the box says why. If a colleague made the order a moment before you, that order opens and a message says **was already made**: check its date and installation. There is never a second order. A quotation that is **Approved** already shows **Convert to order**, with the same box.

The lines and totals are copied from the quotation and do not change afterwards. The order gets the next number (SO/0001…), the quotation becomes **Converted**, and you land on the order's page. A quotation made for a lead can become an order only after the lead has been turned into a customer: on such a quotation the box says so and its button is **Add customer details**, which opens the lead's conversion page (chapter 14). Save it and you come **straight back to the quotation with the order box open**: choose the date and **Make order**.

### The orders list

- **Menu → Sales → Orders.** Each row shows the customer, the order and quotation numbers, the status, the total, the dates and the salesperson. A red **Late** mark shows when the promised date has passed and the goods have not gone out.
- Filter by **status**, **salesperson** (people who see everyone's orders), and **Due this week** or **Late**. Search by customer, order number or quotation number. Choose columns and **Export** as on the other lists.
- Two choices in the status box are questions, not statuses. **Waiting for advance**: confirmed orders whose advance is not fully in, so production cannot start. **Not yet invoiced**: orders that are ready or sent, also only a part of them, with something still to bill.
- A salesperson sees only their own orders.

![The orders list](images/orders-1-list.jpg)

### An order's page

![An order](images/orders-3-page.jpg)

- **At the top:** the customer's name, with the order number, the status, the **Total**, the **Balance** and the **Promised** date (marked **Late** when it has passed).
- **The line under it always says what happens next.** It is one of four:
  - **Next:** what you can do now, with the dark button for it: **Use credit** or **Receive payment** while the advance is due, **Start making** (chapter 21), **Open job** (or **Open the board** when several jobs are open), **New challan** or **Open challan**, **Make invoice**, **Fitted** (chapter 32), then **Receive payment** for the balance. **Resume** on an order that is on hold.
  - **Waiting for** somebody else, for example *Waiting for Accounts: receive the advance of ₹50,000.00*. You have nothing to do. The name is the role that may do it (Settings → Roles & permissions).
  - **All done.** The order is closed: sent, billed and paid. **Back to orders** takes you to the list.
  - **Stopped.** *This order was cancelled.* Nothing more is done on it.

![Waiting for somebody else](images/orders-6-waiting.jpg)

- Other things you can do now are the lighter buttons at the top. **Edit**, **Hold**, **Close with what was sent** (Owner) and **Cancel order** are under **More**. The progress bar shows Confirmed → In production → Ready → Dispatched → Installed → Closed. The later steps are set by themselves as job cards, dispatch and invoices are built.
- **Advance** (right) shows the **advance required** and the **advance received**. The required amount is the advance % in **Settings → Workflow** applied to the order total on the day the order was made (nothing is required when the % is 0). It cannot be changed on one order. The received amount is the total of the order's receipts and of the customer credit used on it (see chapter 20). **Balance**, at the top of the page beside the total and the promised date, is what the customer still owes: it also takes off what was paid or credited on the order's invoices.
- **Lines** tab: the items, charges and totals copied from the quotation. **Design** tab: the 3D design revision the customer approved with the quotation, with **Open 3D design** (or the approved design revision of an older quotation). A newer revision of the design does not change it (picture below). **Activity** records every step by itself; **Attachments** keeps photos or PDFs.
- **Edit** changes the promised delivery date, installation, notes and (for people who see everyone's orders) the salesperson. **Hold** pauses an order (Confirmed, In production or Ready); while it is on hold its jobs cannot move on the Production board. **Resume** puts it back in step with its jobs (all packed = **Ready**). Once production has started, only the **Owner** can cancel the order.
- **Forgot Installation required, or the date moved?** **More → Edit** lets you change the **promised delivery date** and **Installation required** until the order is Closed or Cancelled, also after production started. The notes and the salesperson are fixed once production starts. Once an installation is planned, the tick stays: delete the planned installation first if it is not needed.

![Edit after production started](images/orders-7-edit-started.jpg)

- The status follows the job cards by itself: the first job started makes the order **In production**; when every job card is **Packed** it becomes **Ready** (and back to In production if the Owner moves a job back). Deleting a job card counts too: if the ones left are all packed, the order is **Ready**.
- After that, dispatch, installation and money move it on: **Dispatched** when every job card has gone on a dispatched challan, **Installed** when it is saved as **Fitted**, and **Closed** when it is fully invoiced and paid. The **Dispatch** tab is described in chapter 32.
- **Cancel order** asks for a reason, which stays on the order. If money has been received on the order, it also asks what happens to it (see chapter 20). Customer credit that was used on the order simply becomes free credit again. A cancelled order cannot be changed.
- **Some goods were already sent?** Then the order cannot be cancelled. If the customer drops the rest, use *Close with what was sent*, just below.
- **The customer walks away after production started:** the **Owner** can cancel as long as nothing was dispatched and no invoice is raised. The job cards stop where they are and leave the production board; no more material can be issued to them. Bring unused material back with **Return** on each job card's **Materials** tab. To quote again, open the quotation and use **Revise**, or **Make quotation** on the shop design.
- **Receive payment** and the **Receipts** tab are described in chapter 20.
- **Make invoice** and the **Invoices** tab are described in chapter 27. An order with a raised invoice cannot be cancelled until its invoices are cancelled.

![The 3D design on an order](images/orders-5-design-tab.jpg)

![A cancelled order](images/orders-4-cancelled.jpg)

### Close with what was sent

**What it is for:** the customer took some of the goods and does not want the rest. The order shrinks to what was really sent, so it can be billed, paid and closed.

**Who:** only the **Owner**. **Where:** on the order, **More → Close with what was sent**. It shows once something of the order was dispatched. Make sure no challan is still waiting to go: dispatch it or delete it first.

1. The table shows each item with **Ordered**, **Billed** and **Sent**. Check **Keep on the order**: it starts with what was sent.
2. An **empty box** means the job cards do not say how many were sent. **Count them** and type the number.
3. Transport and installation charges stay in full. Type less if the customer does not pay all of it.
4. Read **What happens**, type **Why is the rest dropped?** and tap **Close with what was sent**. To stop, tap **Keep the order open**.

What happens then:

- The order keeps only these quantities and its total goes down.
- Job cards that were not sent are **Cancelled**. Bring their unused material back with **Return** on the job card's **Materials** tab.
- If the customer paid more than the new total, the extra becomes **customer credit**. Use it on another order, or pay it back (chapter 28).
- The order goes on as always: bill it, receive the balance, and it closes by itself.

> **This cannot be undone.** You cannot keep less than was already billed or sent. An order on hold must be resumed first.

![Close with what was sent](images/orders-11-close-short.jpg)

## 20. Receipts (advances)

A receipt records money received from a customer. This chapter covers the **advance** against an order. Payments against raised invoices, and paying credit back, are in chapter 28.

### Receive a payment

1. Open the order and choose **Receive payment**. (Only people with the Create right on **Receipts** see the button. By default that is the Owner and Accounts.)
2. Check the **amount**: it starts with the advance still due, or with the balance once the advance is in. Type another amount if the customer paid something else (**Full balance** fills in all that is still owed). Check the **date** (today or earlier) and **Paid by** (Cash, UPI, Bank transfer, Cheque or Card, from Settings → Lists; it starts with the one last used on this device), and type the **reference** (UTR or cheque number).
3. For every mode except Cash, choose the **bank account** the money went to. The bank accounts come from Settings → Company. If there is only one, it is already chosen.
4. Choose **Save receipt**. It gets the next number (RC/0001…). If the internet drops while you save, see *No answer from the server* in chapter 28.

![Receive payment](images/receipts-3-receive.jpg)

The total received on an order **cannot go above the order total**. Payments and credit notes on the order's invoices count too, so the same money is never asked for twice. The box tells you how much more can be received, and the order stops showing **Receive payment** once the order is fully paid, cancelled or closed.

### Use the customer's credit on an order

**When:** the customer has free credit, for example from an order they cancelled, and orders again. **Use the credit first, then receive the rest.**

1. On the order tap **Use credit**. The button shows by itself when there is free credit. (It needs the Create right on **Receipts**.)
2. The box fills in what the advance still needs, or the most that can be used if that is less. Change it if you like.
3. Tap **Use credit**.

The credit counts as advance, so production can start when it covers the advance. When the invoice is raised, the credit is taken off it by itself. If the invoice is raised already, the credit goes on the invoice at once.

![Use customer credit](images/orders-10-use-credit.jpg)

**Wrong order, or the customer changed their mind?** Tap **Take credit off** on the **Advance** card. The credit is free again. What an invoice already used stays on the invoice.

**After the invoice is raised**, money taken here goes against the order's open invoice straight away (the oldest first), so the invoice shows it as an advance taken off and **Outstanding** drops by the same amount. Anything left over waits as an advance for the order's next invoice.

### On the order

![The order's Receipts tab](images/receipts-2-order-tab.jpg)

- The **Receipts** tab lists the order's receipts with the amount, how it was paid, the reference and the bank account. **Print** opens the receipt as a PDF.
- **Advance received** (right) is all the money received for this order: its own receipts that are still valid, customer credit used on it, and payments set against its invoices. It can therefore be more than the **Receipts** tab adds up to. Credit notes are not money received, so they do not count. **Balance** (at the top of the page) is the order total less what has been received. A cancelled order shows neither **Still to receive** nor **Balance**.
- Every receipt also adds a line to the order's **Activity**.
- The customer's page has the same **Receipts** tab, listing all their receipts.

### A wrong receipt

A receipt is never edited. The **Owner** can **Cancel** it with a reason: it stays in the list, marked **Cancelled**, and no longer counts as received. To correct an amount, cancel the wrong receipt and save a new one. Accounts can record receipts but cannot cancel them (the Owner can change this in Settings → Roles & permissions, with the Delete right on Receipts). If its money was taken off an invoice, the invoice owes that money again (chapter 28). If its credit was used on another order, that order loses it too. A receipt of which a part was **paid back** to the customer cannot be cancelled: the Owner cancels the pay-back entry first (chapter 28).

### Cancelling an order that has receipts

**Cancel order** asks what happens to the money already received:

- **Refund to the customer**, or
- **Keep as customer credit**.

![Cancel an order that has receipts](images/receipts-5-cancel-order.jpg)

The choice is written on each receipt of that order (the Receipts tab shows "To be refunded" or "Kept as customer credit") and in the order's Activity. Customer credit can be used on the customer's other orders and invoices, or paid back later (chapter 28). The question is asked only when the order has receipts of its own. The receipts of a cancelled order can no longer be cancelled.

### Mark a refund as paid

When you have actually paid the money back, open the order's **Receipts** tab (or Money in → Receipts) and click **Mark refunded** on the receipt that says "To be refunded". Enter the **Refund date** (not before the receipt date, not in the future), **Paid back by** (Cash, Bank transfer, UPI…) and the **Reference** (UTR or cheque number), then **Mark refunded**. The receipt now shows **Refunded** with the date, mode and reference, the order's Activity gets a line, and the dashboard's **Collections this month** and the **Collections** and **Salesperson performance** reports leave that money out (also in the month it was received). The refund is in the Tally file as a **Payment** voucher on the day it was paid (chapter 31). The button is for people with the Create right on **Receipts** (Owner and Accounts at the start). It cannot be undone.

> **Mark refunded or Pay back credit?** The order was cancelled and you chose **Refund to the customer**: use **Mark refunded** on the receipt. The money is **free credit** of the customer: use **Pay back credit** on the customer's page (chapter 28). Never both for the same money.

### The Receipts list

**Menu → Money in → Receipts** lists every receipt, newest first, with the customer and the order number (a link to the order).

![The Receipts list](images/receipts-4-list.jpg)

- Search by receipt number, customer, order number or reference. Filter by **status**, **Paid by**, and the **dates**. Choose columns and **Export**, as on the other lists.
- A salesperson sees only receipts of their own orders (view only by default).
- There is no "New receipt" button here: receipts are always recorded from an order.

### The printed receipt

**Print** makes an **A5 landscape** PDF (half of an A4 sheet): your logo and address, the receipt number and date, who it was received from, the order, how it was paid, the amount in figures and in words, and a signature line (with your signature picture if Settings → Templates shows it). A cancelled receipt prints with a CANCELLED mark.

![The printed receipt](images/receipts-6-print.jpg)

## 21. Job cards

A job card is the workshop's copy of one piece of an order, for example "Counter 1, main showcase". It lists every part to make with its size, quantity, material and finish, and it prints on A4 **without prices**. One order can have several job cards (one per counter, for instance).

### Start making: one tap

When the advance is in, the order's main button is **Start making**. One tap makes **one job card for the whole order** and starts its first stage. You stay on the order, which turns **In production**; its main button is now **Open job**.

![Start making on a confirmed order](images/orders-8-start.jpg)

- The card is named after the customer and the order number, for example *Lotus Jewellers · SO/0007*, and lists every product on the order (charges such as transport are left out). Its target date is worked out as described below. A long description is split: its first line is the component's name, the rest goes into its note. What does not fit there ends in **…**; read it on the order.
- **Tapped by mistake?** Tap **Undo** in the message. The order is Confirmed again, and the job card stays, not started. Then you can change the card (**Open job** → **Edit**) or tap **Start making** again: the same card starts.
- **There is never a second card.** Tap again if the internet dropped: you get the card that was already made.
- **The advance is missing:** nothing is made. The line says to receive the advance, and the button is **Receive payment**.
- The button needs the Create right on **Job cards** and the Edit right on the **Production board**. An order with no products, or with more than 100, goes through the form below.

![After the tap, with Undo in the message](images/orders-9-started.jpg)

### Make in parts (a big shop)

Use this when a shop is made in pieces, one job card per counter for example, so each piece moves on the board by itself.

1. Open the **order** and choose **Make in parts** (**Make job card** once the order has a card). (The button shows for people with the Create right on **Job cards**, and only while the order is **Confirmed** or **In production**. An order that is on hold, cancelled or closed takes no new card.)
2. Type a **title**. The **target date** is filled in for you: the order's promised delivery date minus the days of the last production stage (packing). Change it if you like.
3. A new card starts with **one component for every product on the order** (charges such as transport are left out): name, size (from the product's size, in the unit chosen in **Show sizes in**), pieces, finish and colour, with the product's size name as the note. Change or delete rows, and add the parts. Each component has a name, **size** with its unit (typed the way the workshop writes it: `86.4 × 40.4 × 1 cm`, `24 cm high`, `13.4 × 6 × 4/2 cm`; sizes copied from the order already end in their unit, for example `45 × 45 × 15 mm`), **pieces**, **material** (`MDF 18 mm`) and **finish** with colour (`Navy velvet`). Each row can also have a short note.
4. **Copy order lines** adds the order's products again (useful after you deleted rows).
5. Choose **Make job card**. It gets the next number (JC/0001…) and copies the **production stages** from Settings → Workflow with their planned days. Later changes in Settings do not change cards already made.

![The job card form](images/job-cards-2-form.jpg)

On a phone every row is a block with its labels, as on the quotation editor.

**Keep the names as they were copied.** The challan, the invoice and *Close with what was sent* read from these rows how many pieces of each order item went out. If you type the items yourself, or change a name, the app no longer knows and says **Not known**: then you count.

### On the order

The order has a **Job cards** tab listing its cards, and each card also writes a line in the order's **Activity**.

![The order's Job cards tab](images/job-cards-1-order-tab.jpg)

### The job card page

![The job card page](images/job-cards-3-page.jpg)

- **The line at the top moves the job on**: **Start**, then **Done →** the next stage, then **QC check**, the same buttons as on the Production board (chapter 22). While the advance is still due or the order is on hold, it says that instead. A late job says **Late** and why beside its status (chapter 22, *Late jobs*). When the job is **Packed**, it says what the order needs next.
- **Components** and **Stages**, plus **Activity** and **Attachments** (reference pictures, drawings). The **Stages** tab shows each stage with its planned days, when it started and finished, and any QC or rework note; the Owner's **Move back** is there too. Every move writes a line in **Activity**.
- **Print** makes the A4 workshop copy. **Edit** and **Delete** show only while the card is **Open**; once production starts a card can no longer be changed. A deleted card disappears from the lists and its number is not used again.
- **Cancelled**: the customer did not take these goods (*Close with what was sent*, chapter 19). The line says **Stopped**. The job no longer moves. Unused material can still go back with **Return** on the **Materials** tab.
- Only people with the right on **Job cards** see these screens. A salesperson sees only the cards of their own orders (view only by default).

### The Job cards list

**Menu → Production → Job cards.** Search by title, job card number, order number or customer. Filter by **status**, choose columns and **Export**, as on the other lists. There is no "New" button: a card is always made from an order.

![The Job cards list](images/job-cards-4-list.jpg)

### The printed job card

**Print** makes an **A4** PDF headed **WORKSHOP COPY · NO PRICES**: your logo, the job card number and title, the target date, the customer and delivery site, the order, quotation and approved design revision, the newest 3D **snapshot** of the shop design (the box stays empty when the order has no design snapshot), the components table with a **Done** box on every row and a small product photo beside the name (chapter 16, *Item photos*; a component typed by hand or renamed has no photo), the production stages with empty Started / Done / By / Note columns to fill by hand, a fixed **QC checklist**, the notes, and three signature lines (QC passed by, Packed by, Owner approval). The footer shows when it was printed.

![The printed job card](images/job-cards-5-print.jpg)

## 22. Production board

**Menu → Production → Board.** Every job card from **Not started** to **Packed**, in one column per production stage (the stages from Settings → Workflow). Built for the Owner's phone on the workshop floor.

![The Production board](images/production-1-board.jpg)

- Each card shows the title, the job card number, the customer, the order and the target date. Tap the title to open the job card, or the order number to open the order.
- **On a phone** the stage names sit on top as chips with the number of jobs in each; tap one to see that stage. On a wide screen all columns sit side by side (scroll sideways for the later stages).
- **All jobs** and **Late (n)** at the top choose what you see; n is the number of late jobs (see *Late jobs* below).
- The board refreshes by itself every minute.

![The board on a phone](images/production-2-phone.jpg)

### Late jobs

Tap **Late (n)**, or *Late jobs* on the dashboard. The board then shows only the late jobs. **All jobs** brings the others back.

![Only the late jobs](images/production-7-late.jpg)

A late job says **Late:** and the reason. If more than one is true, you see the most serious, in this order:

| Late: | Means | What to do |
|---|---|---|
| **Target date passed** | The target date is over and the job is not packed | Finish it first, and tell the customer |
| **Stage over its days** | The stage in progress has taken longer than its planned days | Ask in the workshop what holds it up |
| **Too few days left** | The stages still to do need more days than there are until the end of the target date | Speed it up, or agree a new date |

Days are calendar days: Sundays and holidays count.

On a phone the late jobs of all stages are in one list, under their stage names:

![Late jobs on a phone](images/production-8-late-phone.jpg)

### Moving a job

Each card has one button for the next step. **Start** and **Done** work with one tap; a wrong tap is put right with **Undo**. **QC check** and **Move back** open a box first.

1. **Start** (Not started): the first stage starts now and the order turns **In production**.
2. **Done → next stage**: the stage is finished and the next one starts. After the last stage the job is **Packed** and waits for dispatch. When every job of the order is packed, the order turns **Ready**.
3. **QC check** (at the stage ticked *QC check* in Settings): choose **Pass** (with an optional note; the next stage starts) or **Rework**: pick the earlier stage it goes back to, say what must be reworked, and add photos if you like (they go to the job card's Attachments). The job shows a **Rework** badge until it reaches QC again.
4. **Move back** (Owner only): sends a started or packed job back to an earlier stage, with a note saying why.

Stages are always done in order; a job only goes back through Undo, QC rework or the Owner's Move back.

**Undo.** After **Start** or **Done** a message such as *JC/0001: Cutting done* shows for about 12 seconds with **Undo**, which puts the job back one step. Only the person who tapped can undo, and only straight away; after that the Owner uses **Move back**. If the message covers a button, close it with **×**.

![A stage done, with Undo in the message](images/proc06-5-move.jpg)

**If something else happened first:**

- *JC/0001 has already moved*: someone else moved the job, or changed the card, before your tap. Nothing was changed by you; the board shows where the job is now. A **QC check** box you already opened stays open with your note, so you can copy it.
- *No answer for JC/0001*: the internet dropped. Tap **Try again**. It repeats the same step only, so the job never moves two steps.

**The advance comes first.** When Settings → Workflow has an advance %, a job cannot start until the money received on the order reaches the advance required. **Start** then says how much is received and how much is needed. All money received for the order counts, also a payment on its invoice; a credit note does not. Receive the payment on the order (chapter 20) and start again. Nobody can skip this, not even the Owner.

![Start refused until the advance is received](images/production-3-advance.jpg)

![QC check with Rework](images/production-4-qc.jpg)

### Badges

- **Late** (red), with the reason: see *Late jobs* above.
- **Rework**: the job failed QC and is back in an earlier stage.
- **Order on hold**: the order is on hold. The job cannot move until the order is resumed.

### On the job card

The job card's **Stages** tab shows the same steps as a timeline: done stages in green with their start and finish times, the stage in progress, and the waiting ones, plus QC, rework and move-back notes.

![Stages on the job card](images/production-5-stages.jpg)

### Who can do what

- People with **Edit** on the **Production board** row (Settings → Roles & permissions) move jobs. At the start only the Owner has it; the Salesperson sees the jobs of their own orders, view only.
- **Move back** is for the Owner only.

## 23. Materials and stock

**Menu → Stock & buying → Materials.** The raw materials kept in the store (board, fabric, foam, foil, adhesive…) with how much is in stock. It is part of the optional **Inventory & purchase** module (chapter 11). The finished display items (busts, stands, trays) are made to order, so they are products (chapter 15), not materials.

![The Materials list](images/materials-1-list.jpg)

- Each row shows the material and its code, the category, **stock on hand** in its unit, the **minimum stock**, and for people who may see cost, the **average cost** and the **stock value** (stock × average cost).
- A **Low** badge shows when stock on hand is **at or below the minimum stock**. Tick **Low stock only** to see just those. A material with no minimum is never low.
- Search by name, code or category, filter by category, sort by name or stock, choose columns and **Export**, as on the other lists. Switched-off materials are hidden unless you tick **Show switched-off**.

### Add a material

1. Choose **Add material**.
2. Type a **code** (short and unique, like `MDF-18`; it is kept in capitals) and a **name**.
3. Choose the **category** and the **unit**. A material has **one unit**: it is bought, stocked and issued in it. The categories start as Board, Fabric, Foam, Metal, Foil, Adhesive, Hardware and Packing material; change them in **Settings → Lists → Material categories**.
4. **Minimum stock** (when it should show Low) and **Reorder qty** (how much to buy then) are optional, as are **HSN code** and **GST rate** (picking an HSN code fills its usual GST rate).
5. **Opening stock**: type the **quantity** in the store today, its **rate** (₹ per unit) and the **As on** date (today or earlier). Leave the quantity empty if there is none. The rate starts the material's average cost, so it is required with a quantity. Only people who may see cost see these boxes.
6. Choose **Add material**.

![Adding a material with its opening stock](images/materials-2-form.jpg)

### The material page

![A material with its stock ledger](images/materials-3-page.jpg)

- **The line at the top** says whether stock is enough. When it is low, **Order this** opens a new purchase order with this material and its reorder quantity filled in. If it is already on a purchase order, the line names that order and what it needs (finish, approve, send, or wait for the goods), so it is not ordered twice.
- **Stock ledger**: every stock movement, newest first: the date, the kind (Opening stock and Goods receipt now; issues to job cards, returns and adjustments as those screens arrive), the quantity **In** or **Out**, the **Balance** after the line and, with See cost, the **rate**. Stock on hand is always the sum of these lines.
- **Activity** and **Files**, as on other records. Add a **photo of the material** in **Files**: the oldest picture there prints on the purchase order.
- The **Summary** shows stock on hand, minimum and reorder quantity, and with See cost the average cost, stock value and last purchase rate.

### Changing a material

**Edit** changes everything except the history:

- The **opening stock** can be corrected while it is the **only line** in the ledger; stock and average cost follow it. Once other lines exist it is fixed; correct stock with an adjustment.
- The **unit** is fixed once any stock is recorded.
- Untick **Active** to switch off a material you no longer use. Materials are never deleted.

### Average cost

When stock comes in at a new rate, the average cost is worked out by quantity: 10 sheets at ₹100 plus 10 sheets at ₹120 gives an average of ₹110. Stock going out is valued at the average at that moment.

### On a phone

Each material is a short row with its stock and Low badge.

![Materials on a phone](images/materials-4-phone.jpg)

### Who can do what

At the start the **Owner** adds and edits materials; **Accounts** sees them, with costs; the **Salesperson** has no access. Change this in Settings → Roles & permissions (row **Materials**).

## 24. Suppliers and purchase orders

**Menu → Stock & buying → Suppliers** and **Purchase orders.** Who you buy from, and the orders you send them. Both are part of the optional **Inventory & purchase** module (chapter 11).

![The Purchase orders list](images/purchase-1-list.jpg)

### Suppliers

- **Add supplier**: the name and the **state** are required. The state decides the tax on an order: a supplier in your own state gives CGST + SGST, one in another state gives IGST. **GSTIN** is optional; if you type one, its first two digits must match the state. Also: contact person, mobile (used for Send on WhatsApp), email, address, **payment terms** (days) and **Materials supplied**, a plain note such as "MDF, plywood, laminates".
- Two suppliers cannot have the same name (capitals do not matter).
- Suppliers are **switched off**, never deleted: untick **Active** on the supplier. A switched-off supplier is hidden from new orders and from the list unless you tick **Show switched-off**.
- The **supplier page** shows the details and every purchase order made to that supplier.
- The list searches by name, contact, mobile or city, sorts, chooses columns and **Exports**, like the other lists.

### Making a purchase order

1. **Purchase orders → New purchase order.**
2. Choose the **supplier**, and an **Expected by** date if you want one.
3. Under **Lines**, choose the **material**, type the **quantity** and the **rate** (₹ per unit, before GST), and check the **GST rate**. Choosing a material fills its usual GST rate and, once goods have been bought, its last purchase rate. **Add line** for more.
4. The **totals** appear as you type (taxable value, CGST + SGST or IGST, round off, total and the amount in words).
5. **Terms** start from Settings → Templates (the Purchase order layout); change them for this order if needed. **Notes** are for your team and are not printed.
6. **Save purchase order.** The PO number (PO/0001…) is given when you save.

![Making a purchase order, with live totals](images/purchase-2-form.jpg)

Rates, amounts and totals are costs, so only people with **See cost** can make an order or see its amounts.

![A purchase order page](images/purchase-3-page.jpg)

### Approval

A **Draft** can be edited or deleted. When you are ready, choose the dark button on the line at the top:

- **Approve**, when the total is **within your PO approval limit** (the Owner has no limit; so does a role whose limit is left blank). The order becomes **Approved** at once.
- **Send for approval**, when the total is **above your limit**. The order becomes **Pending approval**. On the Purchase orders list, people who can approve see "N purchase orders wait for approval" with a **Show them** button.

Someone with the **Approve** right **and a limit that covers the total** (the Owner always does) opens the order and chooses **Approve**, or **Return** with a reason, which sends it back to Draft for the maker to change. The page shows who approved it and when.

The limit is set per role in **Settings → Roles & permissions** (**PO approval limit**). A new role starts with a limit of ₹0, so everything it makes waits for approval.

### Sending, the PDF and cancelling

- **PDF** downloads the order in the same look as the quotation (your letterhead, the supplier, the lines with HSN and GST, totals, terms). A Draft or Pending order carries a DRAFT mark.
- **Material photos on the PDF:** open the material, go to the **Files** tab and add a photo. It prints beside the material's name. With more than one picture, the oldest is used; a material without a picture prints without one.
- **Send on WhatsApp** and **Email** (on an Approved order) open a box with the supplier's mobile or email and a ready message. Check them, then WhatsApp or your own mail app opens. **WhatsApp cannot attach the PDF for you**: download the PDF first and attach it to the chat or the mail yourself. Sending marks the order **Sent**. **Mark as sent** does the same without opening anything (for an order sent in some other way).
- **Cancel order** (until goods are received) asks for a reason and moves the order to **Cancelled**. A cancelled order stays on the list.
![The Send on WhatsApp box](images/purchase-4-send.jpg)

- An **Approved** or later order cannot be edited. Cancel it and make a new one.
- Only a **Draft** can be deleted (a mistake). The audit log keeps it and its number is not used again.

- **Receive goods** (on an Approved, Sent or Part received order) opens a new goods receipt with the order's open lines (chapter 25). The order becomes **Part received**, then **Received**, by itself.
- **Close order** (people with the Approve right) ends a Part received or Received order, for example when the supplier will not send the rejected goods again. A Received order closes by hand too; it is not automatic.

### On a phone

Each order is a short row with its supplier, total and status. No page scrolls sideways.

![Purchase orders on a phone](images/purchase-5-phone.jpg)

### Who can do what

At the start the **Owner** does everything. **Accounts** can see suppliers, purchase orders and materials (with costs) but not change them. The **Salesperson** has no access. Change this in Settings → Roles & permissions (rows **Suppliers** and **Purchase orders**); the **Approve** column of Purchase orders decides who can approve or return an order.

## 25. Goods receipts

**Menu → Stock & buying → Goods receipts.** Record the material that arrives from a supplier. This is how stock goes up after the opening stock. Part of the optional **Inventory & purchase** module (chapter 11).

![The Goods receipts list](images/goodsreceipts-1-list.jpg)

### Make a receipt

1. Click **New goods receipt**, or click **Receive goods** on a purchase order (the receipt then starts with that order).
2. **Purchase order**: choose the order the delivery is against, or leave **No order (direct receipt)**. With an order, the supplier comes from it and the lines are the order's **open** quantities (ordered minus what earlier receipts accepted). Without an order, choose the supplier and add the materials yourself.
3. Fill **Received on** (not a future date) and, if you want, the supplier's **invoice number and date**.
4. For each line type the **Received** quantity and the **Accepted** quantity. The **Rejected** figure is received minus accepted. Accepted follows Received until you type your own accepted figure. A short note per line can say why goods were rejected.
5. The **Rate** starts from the order (or the material's last purchase rate). Change it if the supplier charged differently.
6. Click **Save receipt**. It is a **Draft**: nothing has reached stock.

![A new receipt made from a purchase order](images/goodsreceipts-2-form.jpg)

You need the **See cost** right to make a receipt, because it holds rates.

### Post to stock

Open the Draft, check it and click **Post to stock**. Then:

- stock goes up by the **accepted** quantity only; rejected goods never reach stock;
- each material's **last purchase rate** is set and its **average cost** is worked out again (old stock and new stock averaged);
- the purchase order becomes **Part received** while any line is still short, and **Received** when every line is fully accepted. The Activity tab of the order says which receipt did it.

A **posted receipt cannot be changed or deleted.** If a quantity was wrong, correct stock with a **stock adjustment** (chapter 26). Only a **Draft** can be edited or deleted; the audit log keeps a deleted one and its number is not used again.

![A posted goods receipt](images/goodsreceipts-3-page.jpg)

### Rules to know

- Against an order you cannot accept **more than is still open**. The screen tells you how much is left. Rejected goods stay open on the order; **Close order** ends it if the supplier will not replace them.
- A **direct receipt** (no order) is for goods bought without an order.
- Attach the supplier's invoice photo on the **Files** tab. A receipt prints no PDF yet.
- The list searches by GRN number, supplier or invoice number, filters by status and supplier, and **Export** gives an Excel file.

### Bill it

On a **posted** receipt, **Make supplier bill** is the next step: it starts the supplier's bill from what was accepted (chapter 29). Once the bill is made, the line says **All done** and opens the bill.

### On a phone

Each line is a block with Received, Accepted, Rejected and Rate. No page scrolls sideways.

![A receipt on a phone](images/goodsreceipts-4-phone.jpg)

### Who can do what

At the start the **Owner** does everything. **Accounts** can see goods receipts and materials but not make them. Change this in Settings → Roles & permissions (row **Goods receipts**).

## 26. Issue, return and adjust stock

Material leaves the store **for a job card** and comes back when some is left over. The Owner corrects a wrong stock figure with an **adjustment**. Every move goes straight into the material's **stock ledger** (chapter 23). Part of the optional **Inventory & purchase** module (chapter 11).

### Issue material to a job

1. Open the job card and click the **Materials** tab.
2. Click **Issue material**.
3. Choose the **material** and type the **quantity** in its unit. The box shows how much is in stock. **Add material** adds another line; each material once.
4. Add a **note** if you want (it shows in the stock ledger), then click **Issue**.

![The Materials tab of a job card](images/stockmoves-1-jobmaterials.jpg)

- Stock goes down at once. The cost of each line is the quantity × the material's **average cost at that moment**.
- You cannot issue **more than is in stock**: the box says how much there is. (Settings → Workflow → **Allow negative stock** lets stock go below zero, for when material is used before its receipt is posted.)
- Material can be issued while the job is not **Packed** or **Done**.

![Issuing more than the stock is refused](images/stockmoves-2-issue.jpg)

### Return left-over material

Click **Return** on the same tab, choose the material and the quantity. You cannot return more than is **still on the job** (issued minus returned). It goes back into stock at the **job's own rate**, so the job's cost drops by exactly what came back. Returns are allowed until the job is **Done** (also after packing).

### Material cost

- The Materials tab shows, for each material, **Issued**, **Returned**, **On the job** and its **Cost**, with the **Material cost** of the job below.
- The order page shows the **Material cost** of all its job cards in the Summary.
- Costs show only to people with the **See cost** right.
- A job card with material still on it cannot be deleted: return the material first.

### Adjust stock (Owner only)

When the store count does not match the screen (damage, a wrong receipt, a count):

1. Open the material and click **Adjust stock**.
2. Choose **Remove stock** or **Add stock** and type the quantity.
3. For added stock you may type a **rate**; leave it empty to use the average cost.
4. Type the **reason** (required) and click **Save adjustment**.

![Adjusting stock](images/stockmoves-3-adjust.jpg)

Removing more than is in stock is refused (unless negative stock is allowed). The adjustment and its reason show in the stock ledger.

![The stock ledger after an issue and two adjustments](images/stockmoves-4-ledger.jpg)

### Low stock alert

When a material falls **to or below its minimum stock**, the Owner gets a **Low stock** alert in the bell (chapter 4). Click it to open the material, then **Order this**. It goes away by itself once the stock is above the minimum again (after a goods receipt or a return).

### On a phone

The Materials tab shows each material as a short row; the boxes fit the screen.

![The Materials tab on a phone](images/stockmoves-5-phone.jpg)

### Who can do what

- **Issue and return** need the **Edit** right on the **Materials** row of Settings → Roles & permissions. At the start only the Owner has it.
- Anyone who can open the job card sees its Materials tab; costs only with See cost.
- **Adjust stock** is for the **Owner** only.

## 27. Invoices

**Menu → Money in → Invoices.** GST tax invoices. An invoice is always made **from an order**, so its lines, rates, discounts and GST rates are the order's. You can bill an order **in parts** (for example the busts now and the counter next week).

![The Invoices list](images/invoices-1-list.jpg)

### Make an invoice

1. Open the order and click **Make invoice**. The button shows only while something on the order is still left to bill, and not on a cancelled order or an order on hold. If the order already has a draft, the button opens that draft, so there is never a second one.

   ![Make invoice on the order](images/invoices-2-make.jpg)

2. A **Draft** opens with every line still left to bill, at the full quantity left. A Draft has **no number yet**.
3. Check the **Invoice date** (today; it can be earlier, never later) and the **Place of supply** (from the order). Same state as yours gives **CGST + SGST**; another state gives **IGST**.
4. Change a line's **Qty** to bill less now. **0** leaves the line for a later invoice. You cannot bill more than is left; the line says "2 of 4 left to bill".
   Beside it the line says how many were sent: **2 sent**, or **not sent yet**. If you type more than was sent, it says **More than was sent**. That is a hint, not a stop: you may bill before you send. When the job cards do not say, nothing is shown.
5. A line without an **HSN/SAC** code on the order shows a box marked **HSN/SAC needed**. Charges added from the Design library list already carry their code from the quotation, so nothing is needed; only a charge typed by hand without a code asks for it (for example 998739 for installation).
6. Click **Save draft**. Amounts and totals are worked out again when you save.

![A Draft invoice: the installation line needs its HSN/SAC code](images/invoices-3-draft.jpg)

The **due date** is the invoice date plus the customer's payment terms (Customers → Payment terms).

### Raise the invoice

Click **Raise invoice** and confirm. If a line is at ₹0, the box names the item: raise the invoice only if you really give it free. Then:

- it gets the **next invoice number** (INV/0001, INV/0002…). Deleted drafts never use a number, so the numbers have no gaps;
- **advance** received on the order (chapter 20) is taken off, oldest receipt first, up to the invoice total. One advance can be shared over several invoices;
- the status becomes **Raised**, or **Part paid** when the advance covers part of it, or **Paid** when the advance covers all of it. An invoice with a total of ₹0 is **Paid** at once: there is nothing to receive;
- a raised invoice **can no longer be changed**.

**The details of that day stay on the invoice.** From the moment you raise it, the invoice keeps your company's name, address and GSTIN and the customer's name, address, GSTIN and ship-to address as they were. If the customer moves or changes name later, the page, the PDF and the GST reports of this invoice do not change. A credit note keeps the customer's details of its invoice. Five things on a reprint are always today's: the logo, the signature, the bank account, the UPI QR code and the **item photos**. The **lists and the search** show the customer's name of today. Invoices raised before this update keep following today's details.

Raise is refused while **your company has no GSTIN** (message: *Add the company GSTIN in Settings → Company first*; a branch GSTIN also counts), while a line has no HSN/SAC code (type it on the line; the codes are in **Settings → Tax**), or when another invoice of the same order was raised meanwhile and the quantity is no longer left.

![A raised invoice with the advance taken off](images/invoices-4-raised.jpg)

### Print (PDF)

Click **PDF** and choose the copy: **Original** (for the customer), **Duplicate** (for the transporter) or **Triplicate** (for your file). The downloads are named INV-0001.pdf, INV-0001-Duplicate.pdf and INV-0001-Triplicate.pdf. The print follows our sample tax invoice: your logo, address, GSTIN and PAN; bill to and ship to; the items with a small photo (chapter 16, *Item photos*), HSN, discount and GST; amount in words; an **HSN summary**; the advance and the **balance due**; your printed bank account (Settings → Company) and, when that account has a **UPI ID**, a **QR code** the customer scans to pay the balance. A Draft prints with a DRAFT mark and a cancelled invoice with a CANCELLED mark.

![The printed tax invoice](images/invoices-5-print.jpg)

### Cancel or delete

- A **Draft** made by mistake: **Delete draft**. Nothing is lost; the order's lines are free to bill again.
- A **raised** invoice is never edited. To correct one that nobody has paid on, **Cancel invoice** with a reason (an advance alone is fine). The number stays used and the invoice stays in the list as **Cancelled**; the advance taken off goes back to the order, and its lines are free to bill again on a new invoice. An invoice with a **payment, used credit or a credit note** on it cannot be cancelled: make a **credit note** instead (chapter 28, *Which one do I use?*).
- While an invoice is raised, its order cannot be cancelled. A receipt used on it can be cancelled by the Owner (chapter 28): the invoice then owes that money again.

### Finding invoices

The list searches by invoice number, customer or order, filters by status and date, and **Export** gives an Excel file. The order's **Invoices** tab lists the invoices of that order. The top-bar search also finds invoices.

### On a phone

The details and totals stack under each other and each line is a block with its labels. No page scrolls sideways.

![An invoice on a phone](images/invoices-6-phone.jpg)

### Who can do what

At the start the **Owner** and **Accounts** make, raise, cancel and print invoices. A **Salesperson** sees only their own invoices. Change this in Settings → Roles & permissions (row **Invoices**: Create = Make invoice, Edit = change a Draft and Raise, Delete = delete a Draft or cancel an invoice, Print = PDF).

## 28. Payments, credit notes and outstanding

After an invoice is raised, this is where you record the customer's payments, correct an invoice with a credit note, and see who owes what.

### Which one do I use?

| What happened | Do this | Where | Who |
|---|---|---|---|
| The customer cancels the **whole order**, nothing was sent or billed | **Cancel order**, then **Refund to the customer** or **Keep as customer credit** | Order → **More** | Once production has started, only the **Owner** |
| Part was sent, the customer **drops the rest** | **Close with what was sent** | Order → **More** | Only the **Owner** |
| The invoice is **wrong and not paid** | **Cancel invoice**, then **Make invoice** again | Invoice, then its order | Owner, Accounts |
| The invoice is **wrong and already paid** (also part paid) | **Make credit note** for all of it, with **Bill these goods again** ticked → **Make invoice** → **Use credit**. **Ask the accountant before the first real use** | Invoice | Whoever may make credit notes |
| **Goods came back**, or the price was reduced | **Make credit note**, with **Bill these goods again** left empty | Invoice | Whoever may make credit notes |
| The customer **paid too much** | The app takes no more than what is owed. Record what is owed and give the extra back, or record it as the advance of their next order. If the money shows as **Free credit** already: **Use credit** on the next order or invoice, or **Pay back credit** | Customer page → **Money** | Owner, Accounts |

### Receive payment

Click **Receive payment** on the invoice, on the customer page (**Money** card), or on a row of **Outstanding**.

1. Type the **Amount** (**Full balance** fills in the invoice's balance, or all the customer owes), the **Date**, **Paid by** and (except for Cash) the **Bank account**; the only bank account is chosen for you. The **Reference** is the UTR or cheque number.
2. Below, the customer's **open invoices** are listed, oldest due first. The amount fills them **oldest first** (from the invoice page, that invoice first). Change any **Pay now** amount if the customer says which invoice they are paying.
3. An invoice never takes more than its balance. **You cannot receive more than the customer owes** on all their raised invoices: a larger amount is refused with "The customer owes ₹… on their invoices". (An advance before any invoice is taken with **Receive payment** on the order, chapter 20.) If the amount is less than what is owed, the part you do not set against an invoice stays unset and is kept as customer credit.
4. Click **Save receipt**. It gets the next receipt number (RC/…). Each invoice becomes **Part paid** or **Paid**.

![Receive payment: the amount fills the oldest invoice first](images/collections-2-receive.jpg)

### No answer from the server

If the internet drops while you save, the app cannot know whether the money was recorded. After 30 seconds at most this box opens:

![No answer from the server](images/collections-6-no-answer.jpg)

- **Try again** sends the same payment once more. If the first try was already saved, you get that same receipt: **it is never recorded twice**.
- **Change details** goes back to the form. If the first try was saved after all, the app does not record a second one: it tells you the number, for example *Already saved as receipt RC/0012*. Look at that receipt first. Save once more only if this really is another payment.
- You can close the box or the page. The payment is remembered on this device, and the box comes back when you open the same form again.

It works the same for **credit notes**, **supplier payments** and **new expenses**. Do not type the payment again on another device or from another page before you have looked in the list: the app cannot know that it is the same money.

The **Receipts** list (chapter 20) shows these payments too: instead of an order they show the invoices they paid, and how much **credit is left** on them.

### Customer credit

A customer has credit when:

- they paid part of a payment without setting it against an invoice (a payment can never go above what they owe),
- an order was cancelled and its advance was kept as **customer credit** (chapter 20), or
- a credit note was made on an invoice that was already paid (see below), or
- an order was closed with what was sent, and the customer had paid more than the new total (chapter 19).

The customer's page shows it on the **Money** card as **Free credit**. You decide where it goes; it is never used by itself:

- **On an order:** **Use credit** on the order's page. It counts as advance (chapter 20).
- **On an invoice:** its page says **Next: Use credit** while the customer owes on it. Type how much (up to the credit and the balance) and click **Use credit**. The oldest credit is used first.
- **Back to the customer:** **Pay back credit**, just below.

Use the credit **before** you receive new money. The Receive payment box reminds you when there is some.

### Pay back credit

**When:** the customer wants the money back and will not order again soon. First pay it (bank, UPI or cash), then record it here.

1. Open the **customer**. On the **Money** card click **Pay back credit**. (It needs the Create right on **Receipts**.)
2. Check the **Amount**, the **Date** and **Paid back by**. For everything except Cash choose **From bank account**. Type the **Reference** (UTR or cheque number).
3. Click **Save pay-back**. The free credit goes down, and the card lists it under *Credit paid back*.

If the customer still owes on an invoice, the box says so: using the credit there is usually better.

![Pay back credit](images/collections-7-pay-back.jpg)

- **Wrong entry?** The **Owner** clicks **Cancel entry** and types why. The money is free credit again.
- The **Collections** report and the dashboard take the money off on the day it was paid back. It is in the Tally file as a **Payment** voucher (chapter 31).
- Did you cancel an order and choose **Refund to the customer**? That money is not free credit. Use **Mark refunded** on its receipt (chapter 20).

### The invoice page

The line at the top says the next step: **Raise invoice** on a Draft (after typing any missing HSN/SAC code and saving), then **Use credit** when the customer has free credit, then **Receive payment** with the balance, or **Waiting for** the role that receives it. Once it is paid, it says what the order still needs and opens the order.

The **Totals** card lists everything taken off the invoice: the advance, each payment (**Paid RC/…**), credit used, and each **credit note**, then the **Balance due**. The printed invoice shows the same lines.

![An invoice with a payment, credit used and a credit note](images/collections-3-invoice.jpg)

### Credit notes

Use a credit note to take something off a raised invoice: goods returned, a rate reduced, a charge not used, or a wrong invoice that was already paid.

1. On the invoice, click **Make credit note**.
2. Check the **Date** and type the **Reason**.
3. On each line, type the **quantity to credit back** (for example 1 of 4 counter sets). The box shows how much of each line can still be credited.
4. **Bill these goods again**: leave it **empty** when goods came back or the price was reduced. Tick it only when the invoice was wrong and you will make a new one (see below).
5. Click **Make credit note**. It is issued at once with the next number (CN/…); there is no Draft.

GST is reversed **the same way as the invoice** (CGST + SGST, or IGST) at the line's rate. The credit note lowers the invoice's balance. If the invoice was already (nearly) paid, the part that does not fit becomes **customer credit**.

![A credit note](images/collections-4-creditnote.jpg)

**Menu → Money in → Credit notes** lists them (search, status and date filters, Export). Each credit note has a **PDF** laid out like the tax invoice, with the item photos and the HSN summary.

### A wrong invoice that is already paid

> **Ask the accountant before the first real use.** It makes a credit note and a second invoice for the same goods, and both go into the GST returns.

A paid invoice cannot be cancelled. This is the way to correct it:

1. On the wrong invoice click **Make credit note**. Type the full quantity on **every** line and the reason, and tick **Bill these goods again**.
2. The credit note's page says **Next: make the new invoice**. Click **Make invoice**. (An order that was Closed opens again by itself.)
3. Correct the draft, save it and **Raise invoice**.
4. Click **Use credit** on the new invoice. The money the customer paid goes from the old invoice to the new one.

![Bill these goods again, ticked](images/collections-8-bill-again.jpg)

### Cancel a receipt or a credit note

Only the **Owner** cancels, always with a reason; the number stays used.

- **Cancel a receipt** (Receipts list or tab): everything it paid on invoices, and any of its credit used on orders and invoices, is taken back. Those invoices go back to **Raised** or **Part paid**.
- **Cancel a credit note** (its page): the invoice owes that amount again, and any of its credit used elsewhere is taken back. It cannot be cancelled once its goods were billed again, its credit was paid back, or its order was closed with what was sent.

### Outstanding

**Menu → Money in → Outstanding.** One row per customer who owes money, with the amount in **age groups** counted from each invoice's **due date**:

| Group | Means |
|---|---|
| Not due | The due date has not passed |
| 1–30 days | 1 to 30 days past the due date |
| 31–60, 61–90 days | … |
| Over 90 | More than 90 days past the due date |

The four figures at the top add up **all** matching customers: total owed, overdue, over 60 days late, and customer credit. Search by customer, tick **Overdue only**, sort by any column, **Export** to Excel or **Print** the page. Click a customer to open their page, where the **Money** card lists their open invoices.

You see the money of **your own** customers only (or your branch's, or everyone's, as your role says), also what they still owe on an earlier salesperson's invoices. After you hand a customer over, you still see your own unpaid invoices, but not the new person's. On another customer's page the **Money** card says *Only the people responsible for this customer can see their money.*

![Outstanding by customer with age groups](images/collections-1-outstanding.jpg)

### Payment reminder on WhatsApp

On an Outstanding row, the **WhatsApp** button opens WhatsApp with the **Payment reminder** text from Settings → Templates, filled in with the customer's name, the **overdue** invoice numbers (all open ones when none is overdue yet), their total and the oldest due date. It is sent to the customer's primary contact. You press Send in WhatsApp yourself. The reminder is noted in the customer's **Activity**.

### Payment overdue alert

The bell shows **Payment overdue** for an invoice that still owes money a set number of days after its due date (1 day at the start). It goes to **Accounts** and the **customer's** salesperson, and clears once the invoice is paid. A click opens the invoice, or the customer's page when somebody else made the sale. Change the days and who gets it in Settings → Notifications.

### On a phone

The figures stack and each customer is a short row with the total owed. The Receive payment box lists the invoices one under the other. No page scrolls sideways.

![Outstanding on a phone, dark mode](images/collections-5-phone.jpg)

### Who can do what

At the start:

- **Owner**: everything, and the only one who cancels a receipt, a credit note or a pay-back entry.
- **Accounts**: receive payments, use credit, pay credit back, make and print credit notes, see Outstanding and send reminders.
- **Salesperson**: sees only their own credit notes, and what their own customers owe.

Receiving a payment, using credit and paying it back need **Create** on the **Receipts** row. Credit notes have their own row, **Credit notes** (an existing install gives it only to the Owner; tick it for Accounts in Settings → Roles & permissions). Outstanding uses the **Outstanding** row.

## 29. Supplier bills, payments, payables and expenses

This is the money going out: what Mostrar owes its suppliers, what has been paid, and the day-to-day expenses. It is the mirror of chapters 27 and 28. **Menu → Money out** has four tabs: **Payables**, **Supplier bills**, **Supplier payments** and **Expenses**. (The Super Admin can switch Money out off in System → Feature switches.)

### Enter a supplier bill

When a supplier's bill arrives, go to **Supplier bills → Add bill**.

1. Choose the **Supplier**, type the **Bill number** printed on their bill and its **Bill date**. The bill number must be new for that supplier (the same number twice is refused, so a bill is not entered twice).
2. The **Due date** is filled from the supplier's **payment terms** (bill date + days). Type a date to change it.
3. If the goods came on a **goods receipt**, choose it under **Goods receipt**. Only posted receipts of that supplier that have no bill yet are listed. One receipt has one live bill.
4. Add the **lines**: what was bought, HSN (optional), quantity, rate and the **GST %**. The box shows each line and the total; the system works out CGST + SGST or IGST from the supplier's state (the same way as a purchase order) and rounds the total to the rupee.
5. Click **Save**. There is no Draft and no number of our own: the supplier's bill number identifies it.

### Bill from a goods receipt

On a **posted goods receipt**, click **Make supplier bill**. The supplier, the bill number and date (when the receipt had them) and the lines are filled in from what was **accepted** (rejected goods are not billed), at the receipt's rates. The GST % comes from the material (type it if the material has none). Check the lines against the supplier's bill and save.

![A supplier bill made from a goods receipt](images/payables-1-bill.jpg)

A bill can be **edited** only while **nothing is paid** on it. A bill with no payment can be **cancelled** with a reason (the goods receipt can then be billed again). To change a bill that has a payment, cancel the payment first (below). Put a photo of the supplier's bill in the **Files** tab.

### Pay a supplier

Click **Pay supplier** on a bill, on a **Payables** row, or on the **Supplier payments** list.

1. Type the **Amount**, the **Date**, **Paid by** and, except for Cash, the **Bank account**. The **Reference** is the UTR or cheque number.
2. The supplier's **open bills** are listed, **oldest due first** (from a bill's page, that bill first). The amount fills them oldest first. Change any **Pay now** amount if you are paying a particular bill.
3. A bill never takes more than its balance, and the whole amount must be set against bills: the box shows **Left to set against bills** and **Save payment** refuses to save until it is 0 (the Amount box shows "Set the whole amount against bills"). (There is no supplier advance or credit in this version.)
4. Click **Save payment**. It gets the next number (SP/…). Each bill becomes **Part paid** or **Paid**. If the internet drops, press **Try again**: the payment is not recorded twice (chapter 28, *No answer from the server*).

![Pay supplier: the amount fills the oldest bill first](images/payables-2-pay.jpg)

**Supplier payments** lists every payment (search, status and date filters, Export). Only the **Owner** can **cancel** a wrong payment, with a reason; the number stays used, and the bills it paid go back to **Open** or **Part paid**.

### Payables

**Menu → Money out → Payables.** One row per supplier Mostrar owes, with the amount in **age groups** counted from each bill's **due date** (the same groups as Outstanding: Not due, 1–30, 31–60, 61–90, Over 90). The three cards at the top add up **all** matching suppliers: total owed, overdue, and over 60 days late. Search by supplier, tick **Overdue only**, sort by any column, **Export** or **Print**. Click a supplier's name to see their unpaid bills; the **Pay** button on its row opens the payment box.

![Payables by supplier with age groups](images/payables-3-payables.jpg)

### Expenses

**Menu → Money out → Expenses** is for costs that have no supplier bill: electricity, courier, tea, repairs.

1. Click **Add expense**. Pick the **Head** (the list is in **Settings → Lists → Expense heads**; it starts empty, so add your heads there first).
2. Type the **Amount** (the total paid, GST included), and the **GST included** if you know it (for the accountant). Choose how it was paid, who it was **paid to** and a note.
3. Click **Save expense**. Put a photo of the bill in the **Files** tab of the expense. If the internet drops, press **Try again**: the expense is not recorded twice.

The list has filters for head and **Export**; the expense page has **Edit** and **Delete** (hidden, never erased). An expense head used on an expense cannot be deleted from Settings → Lists.

![An expense with its attachments](images/payables-4-expense.jpg)

### On a phone

The lists become short rows, the bill lines stack, and the Pay supplier box lists the bills one under the other. No page scrolls sideways.

![Payables on a phone, dark mode](images/payables-5-phone.jpg)

### Who can do what

At the start:

- **Owner**: everything, and the only one who cancels a supplier payment.
- **Accounts**: enter, edit and cancel supplier bills, pay suppliers, see Payables, and enter expenses.
- **Salesperson**: none of these screens.

The screens have their own rows in Settings → Roles & permissions: **Supplier bills**, **Supplier payments**, **Payables** and **Expenses**. (An existing install gives the two new rows, Supplier payments and Payables, only to the Owner: tick them for Accounts.)

## 30. Dashboard

The **Dashboard** is the first page after you sign in (**Menu → Overview → Dashboard**). It shows what needs doing today in one place, so you don't have to open every list.

### Needs attention: start here

The first card is your list of things to do. One line is one thing: what it is, and how late.

- **Tap a line** and the page opens where you do it.
- A **red** picture means it is late, or will be soon: orders, jobs, overdue invoices.
- The others: follow-ups of today, quotations waiting for approval or about to expire, designs waiting for an answer, orders ready to send, orders to bill, orders waiting for their advance, suppliers to pay, and low stock.
- It shows up to eight lines. **Show all** opens the rest, **Show fewer** closes them.
- *Nothing needs you right now* means you are done.

### The figures

Everyone opens the same page, but each person sees only the figures of the screens they may open (Settings → Roles & permissions), counted over **their own** records when their rights are "Own". A part that is not for you is left out.

| Card | Figures |
|---|---|
| **Sales** | Follow-ups today (and how many are overdue), Open leads (and how many are new this month), Quotes waiting for approval (and the value of all open quotes), Sales this month (and last month), before GST, less the credit notes issued that month |
| **Production** | Orders in production, Ready to send (everything packed, not sent yet), Late orders (promised date passed, not yet sent), Deliveries due this week, Late jobs (on the production board) |
| **Stock** | Low stock |
| **Money** | Outstanding (and how much is overdue), Overdue invoices, Collections this month, **Waiting for advance** (confirmed orders whose advance is not fully in, and how much is still to come), Not yet invoiced (orders ready, sent or part sent with something still to bill), Payables due this week, Expenses this month |

**Tap any figure** to open the list behind it, already filtered the same way: *Late orders* opens Orders with the "Late" filter, *Not yet invoiced* opens Orders with that status, *Late jobs* opens the production board with only the late ones. The figure and the list agree. A zero is grey: nothing to do there.

How the numbers are counted:

- **Sales** is the value of **raised invoices before GST**, by invoice date. Cancelled invoices are left out.
- **This week** means **today and the next 6 days**. Anything already past its date is counted as **overdue** or **late** instead.
- **This month** runs from the 1st of the month to today.
- **Collections this month** is the money received less the money paid back to customers.
- **Open quotes** are Draft, Waiting for approval, Sent and Approved quotations, at their totals **with GST**, as on the Quotations list.

![The Owner's dashboard](images/dashboard-1-owner.jpg)

### Below the figures

- **Sales by month**: a bar chart of sales (before GST) for this month and the 5 months before it. This month's bar is gold.
- **New leads by source**: leads added this month, by where they came from.
- **Pipeline**: open quotations by status, with their count and value.
- **Orders by status**: the orders still going.
- **Production board**: how many jobs are in each column of the board.

The page loads fresh each time you open it, or when you come back to it. If it could not load, tap **Try again**.

### On a phone

**Needs attention** comes first, then the figures one under the other, then the chart and the lists. Nothing scrolls sideways.

![The dashboard on a phone, dark mode](images/dashboard-2-phone.jpg)

### Who can do what

The dashboard has its own row in Settings → Roles & permissions (**Dashboard**, View). Every starting role has it. Which figures a person sees depends on their other rows: take away **Payables**, for example, and *Payables due this week* goes too. The Super Admin's switches in System → Feature switches work the same way: switch off *Supplier bills & expenses*, and the Payables and Expenses figures go for everyone.

## 31. Export for Tally

If Mostrar keeps its books in Tally, you do not need to type the sales again. The ERP makes one file with the invoices, receipts, credit notes and money paid back to customers of a period, and your accountant imports it into Tally.

**Who can use it:** anyone with **Export** on the Invoices row (the Owner and Accounts at the start).

### Making the file

1. Open **Invoices** and click **Export for Tally** (on a phone, tap **Filters** first).
2. Choose **From** and **To** (it starts with this month). One year at most.
3. Check the six **ledger names**. They must be spelled exactly as in your Tally: *Sales*, *Output CGST*, *Output SGST*, *Output IGST*, *Round Off* and *Cash* are the usual ones. Your accountant corrects them once; the screen remembers them on this computer.

![Export for Tally on a phone](images/tally-1-dialog.jpg)

4. Click **Download Tally file**. You get a file like `tally-20261101-20261130.xml`.

### What is in the file

| In the ERP | In Tally |
|---|---|
| Raised, Part paid and Paid invoices | **Sales** vouchers: the customer owes the total; Sales, CGST, SGST or IGST and Round off are credited |
| Receipts that are still valid (advances and payments) | **Receipt** vouchers: the bank or Cash is debited, the customer is credited |
| Credit notes that are issued | **Credit Note** vouchers: the Sales voucher turned round |
| Money paid back to customers: receipts marked **Refunded**, and **Pay back credit** | **Payment** vouchers, dated on the day it was paid back: the customer is debited, the bank or Cash is credited |

- Drafts, cancelled invoices, cancelled receipts and cancelled credit notes are **left out**. So is an invoice where every item is at ₹0.
- A receipt paid in **Cash** uses your Cash ledger. A bank receipt uses the **bank name** of the account chosen on the receipt, so the ledger in Tally should have that same name. An account or payment mode you removed later in Settings keeps its name in the file.
- Each customer is added to Tally as a ledger under **Sundry Debtors** (Tally says "already exists" for the ones it has, and carries on).
- **Two customers with the same name** get two ledgers: the oldest keeps the plain name, the others get their customer code behind it, for example *ABC Jewellers (CU/0042)*. A customer named like one of your banks or like one of the six ledger names gets the code too. If you change a customer's name in the app, its ledger name can change as well: tell the accountant.
- You see only the records your own data scope allows, as on the lists. Without the View right on **Receipts** or **Credit notes** those are not in the file, and the box says so.
- **Refunded receipts:** the Payment voucher uses the bank of the receipt, because *Mark refunded* does not ask which bank the money left from. Its note asks to check the bank.

### Importing in Tally

In Tally, open the company, then **Import → Data → Vouchers** (or **Gateway of Tally → Import Data**) and choose the file. Tally shows how many vouchers were created and lists any it refused, usually because a ledger name does not match.

> Importing the same dates twice creates the vouchers twice. The ERP does not remember what it exported, so import each period once.

### What Tally does not hear about by itself

The file shows how things stand on the day you download it. **An invoice, receipt, credit note or pay-back entry cancelled after you exported it stays in Tally.** Tell your accountant about each one, so it is corrected in Tally by hand.

**Not included:** supplier bills, supplier payments and expenses, stock items, TDS/TCS.

## 32. Dispatch and installation

When job cards are **Packed**, you make a **delivery challan** that goes with the goods. Orders that need fitting at the shop then get an **installation visit** with photos and the customer's sign-off. These steps move the order on by themselves: **Dispatched**, then **Installed**, then **Closed** once it is fully invoiced and paid.

**Who can use it:** the **Dispatch** row in Settings → Roles & permissions. At the start the Owner does everything, Accounts sees all challans and visits, and a salesperson sees only their own orders' ones.

### Make a challan

1. Open the order and go to its **Dispatch** tab. **New challan** shows when at least one job card is packed and not on another challan.
2. Check the **date** (today, never later) and **Deliver to**: one of the customer's showrooms, or their own address.
3. Tick the **job cards** going in this load. All packed ones are ticked at first. Untick any that go later: part deliveries are fine, and each job card goes on one challan only.
4. List the **boxes**. Each job card starts as one box; change the text, add or remove boxes. Box numbers (1, 2, 3…) are given in order.
5. Fill in the **transport** details: transporter, vehicle no., LR no. and the driver's phone. All are optional.
6. Choose **Make challan**. It gets the next number (DC/0001…) and the status **Ready**.

![The order's Dispatch tab](images/dispatch-1-order-tab.jpg)

### Print, dispatch and deliver

- **Print** gives the challan PDF: customer, delivery address, each job card with **what is sent and how many** and a small photo beside each item (chapter 16, *Item photos*), the boxes, the transport details, and lines to sign. It shows **no prices**.
- The page lists the same: under each job card its items with size, finish and quantity. **Count the goods against this list before they leave.**
- **Dispatch** (when the truck leaves) asks you to confirm. Its job cards become **Done**. When every job card of the order has been dispatched, the order becomes **Dispatched**.
- After that, the line at the top says **All done** and what the order needs next, for example the invoice, with **Open the order**.
- Was a job moved back to the workshop after the challan was made? The line names it: finish that job, or **Edit challan** and take it off.
- A **Ready** challan can be changed or **deleted** (its job cards are free again). A dispatched challan cannot be deleted, but **Edit** still changes the transport details (for example a new vehicle number) until it is delivered.
- **WhatsApp** opens WhatsApp with the **Dispatch** message from Settings → Templates. The message carries the order number, the challan number and the transport details.
- **Mark delivered (optional)** asks for the date and the name of the person who received the goods. After that the challan cannot be changed. You can skip it: the order can be fitted, invoiced and closed without it.

![A dispatched challan](images/dispatch-2-challan.jpg)

The invoice print also shows the numbers of the order's dispatched challans.

### Fitted, in one box

When the order is **Dispatched** and has **Installation required** ticked, **Fitted** on the order records the finished work in one box. (Forgot the tick? **More → Edit** on the order, chapter 19.) If the order still has to be invoiced and you may do that, **Make invoice** is the dark button and **Fitted** is a lighter one at the top.

- **Photos**: at least one, of the finished work or the signed sheet (JPG, PNG, WebP or PDF).
- **Fitted on**: starts with today; it cannot be a later day.
- **Fitted by**: starts with the fitter of the planned visit, if there is one.
- **Signed by**: starts with the contact person at the delivery site, or the customer's main contact. Change it if somebody else signed.

**Save as fitted** makes the order **Installed**. This cannot be undone.

![The Fitted box](images/proc08-6-fitted.jpg)

A photo is saved as soon as you add it. If you close the box after that, the order keeps a **Planned** visit with your photo, and **Fitted** continues it.

**Who can use it:** someone with **Create** and **Edit** on **Dispatch**. For a visit that is planned already, **Edit** is enough.

### Plan a visit for a later day (optional)

1. **Plan installation** shows on the order's **Dispatch** tab once something has been dispatched, and as a lighter button at the top of the order once everything has gone. Enter the planned date, the fitter if known, and notes.
2. The button on the order then says **Open installation**. The visit page is made for a phone: the site, the person to meet (tap to call), the notes and the photos. **Change** changes the date, the fitter and the notes. **Delete** removes a planned visit.
3. The line at the top says **Next**, with the same **Fitted** button, or **Waiting for** the role that may do it. When it is done, it says **All done**, and what the order still needs, for example the invoice. Something to note after that goes in **Activity**.

![An installation visit on a phone](images/dispatch-3-installation.jpg)

### The Dispatch screen

**Menu → Production → Dispatch** has two tabs of its own. **Challans** lists every challan, with a status filter, search, columns and **Export**. **Installations** starts with the planned visits, soonest first.

![The Dispatch screen](images/dispatch-4-list.jpg)

### When an order closes

An order is **Closed** by itself when everything on it is sent and invoiced, all its invoices are **Paid**, and it is dispatched (and installed, if installation is required). The order opens again (back to Dispatched or Installed) if that stops being true, for example when the Owner cancels a receipt, or a wrong invoice is billed again.

The customer does not want the rest? The order would never close by itself. The Owner uses **Close with what was sent** (chapter 19).

## 33. Reports

Reports turn what is already in the ERP into tables you can read, download as Excel or print. Open **Reports** in the menu.

**Who can use it:** anyone with **View** on the Reports row. A report is listed only if you can open the screens it reads, and its numbers cover only the records you can see on those screens. A Salesperson sees reports about their own leads, quotations, orders and invoices; the cost reports are shown only to people who can **see cost** (the Owner).

### Reading a report

1. Click the **Report** box and choose one. They are grouped by area: **CRM, Sales, Production, Stock & purchase, Finance** and **Owner only**.
2. Reports that work on dates have a **Dates** button (it starts with this month): pick a month, or fill in **From** and **To**. Reports that describe "today" (Pending orders, Stock summary, Outstanding and ageing and similar) have no dates. **Stock ledger** also has a **Material** box.
3. The table shows the rows and, where it makes sense, a **Total** row in bold. On screen the first 500 rows are drawn; the Excel file always has all of them.

![Choosing a report](images/reports-1-choose.png)

4. **Excel** downloads the same table (needs **Export** on Reports). **Print** opens the browser's print box: choose a printer, or **Save as PDF** (needs **Print** on Reports).

![The sales register](images/reports-2-sales-register.png)

### The reports

| Area | Report | What it shows |
|---|---|---|
| CRM | Leads by source | Leads made in the dates by source: won, lost, still open |
| | Lead conversion | Leads per month and the conversion % |
| | Lost reasons | Leads marked Lost, by reason |
| | Follow-up compliance | Per salesperson: open leads, overdue, due today, calls/visits/WhatsApps logged in the dates |
| | Salesperson performance | Per salesperson: leads, quotations, orders, sales, money collected |
| Sales | Quotation register | Quotations made in the dates (revised older versions left out) |
| | Order register | Orders made in the dates (cancelled left out) |
| | Pending orders | Orders still going, days late, billed and left to bill |
| | Delivery performance | Promised date against the day the last challan left |
| Production | Job cards by stage | Open job cards by the stage they are in, with how many are late |
| | Delay report | Job cards past their target date, not yet packed |
| | Average days per stage | Days taken against days planned, per stage |
| Stock & purchase | Stock summary | Every active material, on hand today (cost and value need See cost) |
| | Stock ledger | Every movement in the dates, for one material or all |
| | Low stock | Materials at or below their minimum |
| | Material consumption per order | Material issued to each order's job cards, net of returns |
| | Purchase register | Purchase orders placed in the dates (needs See cost) |
| | Supplier-wise purchases | The same, added up per supplier (needs See cost) |
| Finance | Sales register | Raised invoices and credit notes (in minus) with B2B/B2C, GSTIN and the GST split, for GSTR-1. Name and GSTIN are those of the day the invoice was raised |
| | GST summary: B2B and B2C | The register added up by type |
| | GST summary: HSN | Sales by HSN/SAC and GST rate, credit notes taken off |
| | Outstanding and ageing | Same figures as the Outstanding screen |
| | Collections | Payments received in the dates, and credit paid back to customers (with a minus) |
| | Payables | Same figures as the Payables screen |
| | Expenses | Expenses in the dates |
| Owner only | Order profitability | Per order: value before GST, material cost, margin and margin % |
| | Customer-wise sales and margin | The same added up per customer |

### Good to know

- **Money:** sales are shown **before GST** unless a column says otherwise. Credit notes are *not* taken off the order or sales figures, only in the GST reports.
- **Profitability:** cost is the material issued to the order's job cards minus what was returned, at the stock's average cost. Labour and overheads are not included.
- **Purchase reports** are made from purchase orders (Draft, Pending approval and Cancelled left out). Supplier bills are in the **Payables** report.
- **Follow-up compliance:** Mostrar has no separate follow-up records, so this counts open leads against their Next follow-up date, plus the calls, visits and WhatsApps written in Activity.
- A report with more than 10,000 rows (only the Stock ledger can get there) asks you to choose a shorter period or one material.

![A report on a phone](images/reports-4-phone.png)

## 34. Data import

On go-live you do not need to retype Mostrar's old Excel lists. **Data import** reads an Excel file, checks every row, and adds the rows only when the whole file is correct. Open **Settings → Data import** (the second tab at the top).

**Who can use it:** the Owner. Others need the **Data import** row in Settings → Roles & permissions: **View** opens the page, **Create** checks and imports.

### What can be imported

| Import | One row is | Also needed |
|---|---|---|
| Customers | One customer, with the main contact | Salesperson names must match a user |
| Products and prices | One size of a product (rows with the same **Product code** make one product with several sizes) | Units and GST rates must already exist in Settings |
| Materials | One material | Units and GST rates must already exist |
| Opening stock | One material's stock in hand on one date | The material must be imported first and have no stock lines yet |

Open orders and opening outstanding (money customers owed before the ERP) are **not** imported yet. Ask us for them once you have the final sheets.

### How to import

![The Data import page](images/import-1-page.jpg)

1. Choose **What to import**, then **Download template**. The Excel file has a **Data** sheet (the column names, row 1) and a **Notes** sheet that says what to write in each column. A star after a column name means it must be filled.
2. Fill the **Data** sheet from row 2. Keep the column names in row 1. You can paste from your old sheet; the order of the columns does not matter. Up to **2,000 rows** per file.
3. Back in the ERP choose the file and click **Check the file**. Nothing is saved by a check.
4. If it says **No errors found**, click **Import**. The rows are added.

### If the file has problems

![Problems found](images/import-2-problems.jpg)

The page lists each problem with its **row number** (the same number you see in Excel), the **column** and **what to fix**. **One mistake stops the whole file**, so nothing is half imported. Fix the Excel file and check it again.

### Good to know

- **The import only adds.** A customer name, GSTIN, product code or material code that already exists is an error: it never changes or overwrites what is in the ERP. To change prices later use **Products → Update prices**.
- **Customers** get the next customer number (CU/0001…). GSTIN is checked; the state is read from it. With no GSTIN, write the state name or its 2-digit code. A blank **Salesperson** means you.
- **Products:** sizes are typed in **cm** (30.5 = 305 mm). A new **Category**, **Model** or **HSN code** in the file is added to your lists automatically, and the page tells you which. HSN codes added this way have the description "Added by data import": ask your accountant to fix them in Settings → Tax. **Cost price** is kept only if you have the See cost right.
- **Opening stock** needs the See cost right (it has rates). It is dated the stock-taking day (not in the future). It counts as the material's **Opening** line in the stock ledger.
- Dates can be written like **31-Oct-2026** or **31/10/2026**. Keep PIN codes, HSN codes and mobile numbers as text so Excel does not drop the zeros.
- Import in this order: **Customers**, **Products**, **Materials**, then **Opening stock**.

![The import on a phone](images/import-3-phone.jpg)

## Coming next (added here as each task is built)

| Task | What you will be able to do |
|---|---|
