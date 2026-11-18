# Mostrar ERP: User manual

| | |
|---|---|
| Who this is for | Mostrar's staff: Owner, Salesperson, Accounts |
| Version | Grows with every build task. Each finished task adds its screens here. |
| Last updated | 18 Nov 2026 (after task 0.6) |

> **What works today:** signing in and out (with email or mobile number), choosing your own password, the lock after 5 wrong passwords, a menu that shows only the pages your role allows, and the app's layout, menu, light and dark mode and phone view. The business modules (leads, quotations, orders, invoices…) arrive in the next tasks; their menu items show a "coming soon" page that names the task.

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
The app says **"Email or password is wrong."** It never says which one, so a stranger cannot find out whose accounts exist. The password box is cleared so you can type it again.

![Wrong password](images/login-2-wrong-password.jpg)

### After 5 wrong passwords: the account locks for 15 minutes
After 5 wrong passwords in a row, the account is **locked for 15 minutes**, even for the right password. Wait 15 minutes, then sign in again: you get 5 fresh tries. A correct sign-in also resets the count.

![Account locked](images/login-4-locked.jpg)

### Forgot your password?
Click **Forgot password?** The app explains what to do: **ask your Owner**. The Owner can set a new temporary password for you in *Settings → Users* (arrives in task 0.8), and you then choose your own at your next sign-in. If you are the Owner, contact the Mostrar ERP support team.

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
- If your session ends while the app is open (you signed out on another device, changed your password, or 30 days passed), the app says **"Your session has ended"** and shows the sign-in page. After you sign in, it takes you back to the page you were on.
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

Ask your Owner if you need that page. The Owner will be able to change what each role can do in *Settings → Users & roles* (task 0.8); a change applies straight away, with no need to sign in again.

### Our support team (Super Admin)
Our team's login sees only the **System** pages (and the component showcase). It never sees Mostrar's business records.

![Super Admin sees System only](images/perm-3-super-admin.jpg)

---

## 3. The screen at a glance

![The app on a desktop](images/app-ui-kit-light.jpg)

| Part | What it does |
|---|---|
| **Menu** (dark left panel) | Every module, in groups: Overview, Sales, Operations, Finance, Catalogue & website, Insights, Admin. The page you are on is marked in gold. |
| **Top bar** | Where you are (for example *Dashboard › Sales › Quotations*), search, your branch, notifications, connection status, theme and your account menu (your initials) |
| **Connection dot** | Green **Connected** = the server is reachable. Amber **Reconnecting** = check the internet or the server. |
| **Page** | The module you opened |

### Make the menu smaller or bigger
Click the **panel icon** at the top left of the top bar. The menu shrinks to icons only; point at an icon to see its name. Click again to show the names. On smaller laptops the menu starts as icons only.

![Menu as icons only](images/app-sidebar-rail.jpg)

---

## 4. Light and dark mode

Click the **monitor / sun / moon** button in the top bar:
- **Monitor**: follows your computer's setting (default)
- **Sun**: always light
- **Moon**: always dark

![Dark mode](images/app-dark-mode.jpg)

---

## 5. On a phone

The app works on a phone. Tap **☰** (top left) to open the menu, then tap a page.

| Menu on a phone | Page on a phone |
|---|---|
| ![Phone menu](images/app-phone-menu.jpg) | ![Phone page](images/app-phone-page.jpg) |

**Tables become cards on a phone:** each row is shown as a card, with every value labelled.

---

## 6. Lists and tables (how they will work in every module)

![A list with search, filters, export and paging](images/app-table.jpg)

- **Search box:** type part of a name; capital letters don't matter ("lakshmi" finds "Lakshmi Jewellers").
- **Column headers with arrows:** click to sort; click again to reverse.
- **Bottom bar:** how many rows there are, rows per page, and next and previous page.
- **Status badges:** grey = draft or new, navy = sent or in progress, amber = waiting or due soon, green = done or paid, red = late, overdue or cancelled, gold = featured.

## 7. Windows that pop up (dialogs)

![A dialog](images/app-dialog.jpg)

The first box is ready to type in. **Esc** or **×** closes the window without saving. Buttons that can't be undone are red and say exactly what they do (for example "Cancel invoice").

## 8. Using the keyboard
- **Tab** moves to the next box or button; **Shift+Tab** goes back.
- The first **Tab** on any page shows **Skip to content**, which jumps past the menu.

![Skip to content](images/app-skip-link.jpg)

---

## 9. First-time setup (done once, by our team)

The very first time the app is opened, it shows the setup wizard instead. See the [installation guide](01-installation-guide.md).

---

## Coming next (added here as each task is built)

| Task | What you will be able to do |
|---|---|
| 0.8 | Owner: add users, give them roles, change what each role can see and do (copy and compare roles) |
| 0.7, 0.10, 0.11 | Owner: company details, branches, GST rates, lists, production stages, message templates |
| 1.2 – 1.4 | Sales: leads, follow-ups, customers |
| D.1 – D.9 | Sales: the 3D Site designer in the customer's shop |
