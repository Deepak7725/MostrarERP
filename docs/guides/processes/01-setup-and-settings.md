# Process 1: Setup and settings

**Who:** the **Owner** (Settings is the Owner's). Our support team runs the first-time setup wizard once; everything below is what the Owner does after that.
**When:** before anyone starts using the app, and again whenever something changes (a new staff member, a new bank account, a new GST code).
**Done when:** the company details, bank account, logo and signature print correctly on a quotation, every staff member can sign in with their own role, and the lists (GST codes, payment modes, expense heads) are complete.

| Step | Where | Takes |
|---|---|---|
| 1. Company details, logo, signature | Settings → Company | 10 min |
| 2. Bank account | Settings → Company | 2 min |
| 3. Staff logins | Settings → Users | 2 min per person |
| 4. Who may do what | Settings → Roles & permissions | 10 min (once) |
| 5. Document numbers | Settings → Numbering | 5 min (once) |
| 6. GST rates and HSN/SAC codes | Settings → Tax | with your accountant |
| 7. Lists (units, sources, payment modes, expense heads) | Settings → Lists | 10 min |
| 8. Workflow rules | Settings → Workflow | 5 min |
| 9. Message texts and print layout | Settings → Templates | 10 min |
| 10. Alerts | Settings → Notifications | 5 min |

Open **Settings** from the bottom of the menu (Admin → Settings). The left side lists the sections; the right side shows the one you picked.

---

## 1. Company details, logo and signature

![Settings → Company](../images/proc01-1-company.jpg)

1. Open **Settings → Company**.
2. Check the **Company name** (it prints on every document) and type the **Legal name** if it differs (for example "Mostrar Pack Private Limited").
3. Check the **State**. It decides CGST + SGST (same state as the customer) or IGST (another state) on every quotation and invoice. Change it only with your accountant.
4. Type the **GSTIN** and **PAN**. A GSTIN with a wrong check digit is refused, so a typing mistake cannot reach an invoice. **Invoices cannot be raised until the company GSTIN is filled in.**
5. Type the **phone** (the customer's 3D page uses it for its **Call us** and **WhatsApp** buttons), **email**, **website** and the **address** (line 1, line 2, city, PIN code).
6. Click **Save company**. A short message "Company saved" appears at the bottom right for 3 seconds.
7. Under **Logo**, click **Choose file**, pick a PNG or JPG of up to 1 MB, then **Upload**. A wide logo on a white background prints best. For Mostrar, use `docs/samples/mostrar-logo-full.png` (the M followed by OSTRAR). The new logo shows on every PDF made from then on; PDFs already sent keep the old one.
8. Under **Signature**, do the same with a picture of the authorised signature. It prints above "Authorised signatory" when Settings → Templates says so.

## 2. Bank account

![Bank accounts on the Company page](../images/proc01-2-bank.jpg)

1. On the same page, click **Add account**.
2. Type the **Bank**, **Branch**, **Account number** and **IFSC** (11 characters, like HDFC0001234). A wrong IFSC shows the correct pattern.
3. Type the **UPI ID** if you have one. Invoices then print a QR code the customer scans to pay the balance.
4. Click **Save**. The first account is marked **Printed on documents**. With several accounts, click **Print this one** on the account that should print.

## 3. Staff logins

![Settings → Users](../images/proc01-3-users.jpg)

1. Open **Settings → Users** and click **Add user**.
2. Type the person's **Full name**, **Mobile** (10 digits) and **Email**. Each mobile and email can belong to one person only; a second use is refused ("Another user already signs in with this mobile number").
3. Type a **Temporary password** (8 or more characters, with a letter and a number).
4. Tick their **role**: **Salesperson**, **Accounts**, or **Owner**. Two roles are allowed; the more generous one wins.
5. Choose the **Default branch** and click **Save**.
6. Give the person their mobile number or email and the temporary password **in person or by phone**. At their first sign-in the app makes them choose their own password, which only they know.

![Adding a user](../images/proc01-4-add-user.jpg)

**Later changes**

- **How many people?** You can have 5 active users; beside **Add user** you see how many are used, for example **4 of 5 users**.
- **Forgot password:** click **…** at the end of the person's row, then **Reset password**, and type a new temporary password. They are signed out everywhere and choose their own at the next sign-in. This also unlocks an account locked after five wrong passwords. If someone other than the Owner manages users, they can do this only for people who have no more rights than they do; the box says so and stays grey. The Owner can do it for everyone.
- **Someone leaves:** click **Edit**, untick **Active**, **Save**. They are signed out on every device at once. Users are never deleted, so their history stays.

## 4. Who may do what

![Settings → Roles & permissions](../images/proc01-5-roles.jpg)

The app starts with three roles:

| Role | Can do (at the start) | Sees |
|---|---|---|
| **Owner** | Everything; cannot be changed | All records, cost prices |
| **Salesperson** | Leads, follow-ups, customers, site designs, quotations (5% discount without approval), orders | Only their own records; no cost prices |
| **Accounts** | Invoices, receipts, credit notes, outstanding, supplier bills and payments, expenses | All records, read-only outside billing; cost prices |

To change a right, open **Settings → Roles & permissions**, pick the role, tick or untick the action on the screen's row (View, Create, Edit, Delete, Approve, Export, Print; a row shows only the boxes that do something) and choose the **data scope** (Own, Branch, All). Dashboard and Reports have no data scope of their own: they follow the screens behind them. Click **Save**. The change applies at the person's next click; nobody needs to sign out.

Things to know:
- **Add** pages need Create and **Edit** pages need Edit on their screen. A person with View only sees "You don't have access to this page" if they open an Add link.
- **Max discount %** is the discount a role may give without the Owner's approval (Salesperson 5%).
- **See cost** shows cost prices and margins.

## 5. Document numbers

![Settings → Numbering](../images/proc01-6-numbering.jpg)

Each document type has a format such as `QT/{SEQ:4}` (QT/0001, QT/0002…). Before go-live, set the **Next number** of each type to continue from your old numbering (for example the next invoice after your last paper invoice). A number can never go back to one already used. **Invoice** and **credit note** numbers may be at most **16 characters** (the GST rule); a longer format is refused.

## 6. GST rates and HSN/SAC codes

![Settings → Tax](../images/proc01-7-tax.jpg)

1. **GST rates** start with 0, 5, 18 and 40% switched on (12 and 28% off). Leave them unless your accountant says otherwise.
2. Under **HSN / SAC codes**, click **Add code**, type the **Code** (4, 6 or 8 digits) and a **Description**, choose the **Usual GST rate** and **Save**. Codes starting with 99 are services (SAC), for example 998898 for installation.
3. Every product and every invoice line needs a code before the invoice can be raised, so add all your codes before go-live.
4. **Rounding**: totals round to the nearest rupee and show a "Round off" line. Choose "No rounding" only if your accountant asks.

## 7. Lists

![Settings → Lists](../images/proc01-8-lists.jpg)

Choose a list in the drop-down: **Units**, **Product categories**, **Models**, **Finishes**, **Colours**, **Lead sources**, **Lost reasons**, **Payment modes**, **Expense heads**, **Material categories**, **Prop types**. The transporter is typed on the delivery challan.

- **Add** a new item, **Edit** to rename, the arrows to change the order.
- An item already used is switched off instead of deleted, so old records still show it.
- **Expense heads start empty.** Add the heads Accounts needs (Transport, Electricity, Tea and snacks…) before they record expenses.

## 8. Workflow rules

![Settings → Workflow](../images/proc01-9-workflow.jpg)

| Setting | Meaning | Example |
|---|---|---|
| Quotation valid for (days) | Valid-till date of new quotations | 15 |
| Advance before production (%) | Share of the order value that must be received before any job card can start. 0 = no rule | 25 |
| Largest attachment (MB) | Biggest photo or PDF people can attach | 10 |
| Allow negative stock | Lets material be issued before its receipt is posted | Off |
| Open leads need a next follow-up date | Every open lead must have a date | On |

Below are the **production stages** (Material issue, Cutting / CNC / laser, Assembly, Wrapping, Finishing, QC, Packing) with their standard days, and the **status names** you can rename.

Click **Save settings** after changing anything.

## 9. Message texts and print layout

![Settings → Templates](../images/proc01-10-templates.jpg)

- **Message texts** for quotations (WhatsApp and email), dispatch and payment reminders (WhatsApp only). Words in braces such as `{CustomerName}` or `{Amount}` are filled in by the app.
- **Print layout** per document: logo position (Left, Centre, Right), show the signature, show bank details, terms and footer text. Each document shows only the options it uses.

## 10. Alerts

![Settings → Notifications](../images/proc01-11-notifications.jpg)

Seven alerts (quotation about to expire, design waiting, delivery due, payment overdue and others) appear under the bell at the top, checked once an hour. For each one choose **who** gets it (roles, named people, or the person responsible) and **when**.

---

## Common mistakes

| Mistake | What happens | Do this instead |
|---|---|---|
| Wrong state in Company | Every invoice gets the wrong GST type | Check the state with your accountant before the first quotation |
| No HSN codes | Invoices cannot be raised ("Every line needs an HSN/SAC code") | Add all codes in step 6 before go-live |
| Sharing one login | The audit log cannot tell who did what; a salesperson sees another's customers | One login per person |
| Deleting a user | Not possible: users are switched off | Untick Active |
| No expense heads | Accounts cannot record expenses | Add heads in Settings → Lists |

More detail: User manual, chapter 3 (Settings) and chapter 1 (Signing in).
