# Mostrar ERP: Installation guide (first-time setup)

| | |
|---|---|
| Who this is for | Whoever sets up the app on Mostrar's server for the first time (the Super Admin from our team) |
| You need | The server running the app, its console or log, and the database details |
| Takes | About 10 minutes |
| Last updated | 19 Nov 2026 (task 1.1) |

You do this **once per installation**. When it is finished, the setup screen disappears for good.

---

## Before you start, have these ready

1. **The database.** Either:
   - **SQL Server**: server name (for example `localhost`), and either the server's Windows login or a SQL user name and password, **or**
   - **PostgreSQL**: server name, port (usually 5432), user name and password.

   The database itself (for example `mostrar_erp`) is created for you if it does not exist. It must be **new or empty**.
2. **Your own login** (Super Admin): name, email, password.
3. **The company**: name, state, GSTIN (optional; can be added later).
4. **The Owner's login** (Mostrar's administrator): name, email, mobile and a temporary password.

**Passwords** need at least 8 characters, including a letter and a number.

---

## Step 0: Find the setup key

When the app starts for the first time, it writes a **setup key** in its console window and in its log file:

```
First-time setup is required. Open the app in a browser and enter this setup key: N986-6BY5-93TQ-4EH8-TCTB-YNCM
```

The key is also saved in the file `App_Data/setup-key.txt` on the server. It stops a stranger who finds the website from setting it up.

---

## Step 1: Enter the setup key

Open the app in a browser. It goes to the setup screen on its own.

1. Type or paste the **setup key**. Capital letters, spaces and dashes don't matter.
2. Click **Continue**.

![Setup key step](images/setup-1-key.jpg)

A wrong key is refused:

![Wrong setup key](images/setup-1-wrong-key.jpg)

---

## Step 2: Database

1. Choose **SQL Server** or **PostgreSQL**.
2. Enter the **server**, and the **port** only if it isn't the usual one.
3. Enter the **database name**, for example `mostrar_erp`.
4. For SQL Server on the same office PC, tick **Use the server's Windows login**; otherwise enter the user name and password.
5. Click **Test connection**.
6. When it says **Ready**, click **Continue**.

![Database step, SQL Server](images/setup-2-database-sqlserver.jpg)

![Connection tested, ready](images/setup-2-database-tested.jpg)

If it says **Cannot use this database**, the message explains why (wrong password, server not found, or the database already has users). Fix it and test again. **Continue** only works after a successful test.

---

## Step 3: Super Admin (your login)

Enter your name, email and password twice. Mistakes are shown under the field:

![Super Admin step with errors](images/setup-3-superadmin-errors.jpg)

---

## Step 4: Company

The company name and state (Tamil Nadu, 33) are filled in already. Change them if needed. The **state** decides CGST + SGST or IGST on invoices.

The **GSTIN** is optional. If you enter one, its check digit is verified:

![Company step](images/setup-4-company.jpg)

![GSTIN error](images/setup-4-gstin-error.jpg)

---

## Step 5: Owner (Mostrar's administrator)

Enter the Owner's name, email, mobile and a **temporary password**. They must change it the first time they sign in.

![Owner step](images/setup-5-owner.jpg)

---

## Step 6: Review and finish

Check everything, then click **Finish setup**. It takes up to a minute.

![Review step](images/setup-6-review.jpg)

When it says **Setup is complete**, click **Go to sign in**. Sign in as the **Owner** (email or mobile number, and the temporary password you chose). The app then asks the Owner to choose their own password before anything else opens; see *Signing in* in the [user manual](03-user-manual.md).

(The picture below is from before sign-in existed: its button then read *Open the app*.)

![Setup complete](images/setup-7-complete.jpg)

---

## What setup created

| Item | Default |
|---|---|
| Roles | Owner, Salesperson, Accounts |
| GST rates | 0%, 5%, 18%, 40% switched on; 12% and 28% kept but switched off |
| Units | Nos, Set, Pcs, Sqft, Mtr, Kg |
| Production stages | Material issue, Cutting / CNC / laser, Assembly, Wrapping, Finishing, QC, Packing |
| Branch | "Head office" (code HO), which can be renamed later in Settings |
| Logins | You (Super Admin) and the Owner |

All of these can be changed later in **Settings** (built in later tasks).

---

## Important after setup

- **Back up the `App_Data` folder with the database.** It holds the saved connection, which is encrypted, and the keys that unlock it. Without the same `keys` folder, the app cannot read its saved connection. It also holds the sign-in key (`auth-signing-key.txt`); losing that only signs everyone out.
- **`App_Data/files` holds every attached photo and PDF.** Back it up at the same time as the database: the database lists the files, the folder holds them. To keep files on another disk, set `Files__Path` (for example `D:\MostrarFiles`) before the first upload.
- **Use HTTPS on the live server.** Sign-in cookies are only protected in transit over HTTPS.
- **Setup is locked.** It cannot be run again from the browser. Changing the database type later is a server task for our team (back up, set up again, move the data).

## Problems

| You see | Do this |
|---|---|
| "That setup key is not right" | Copy the key again from the console, log or `App_Data/setup-key.txt` |
| "Could not connect: …" | Check the server name, port, user name and password, and that the database server is running |
| "This database already has users" | Choose a new database name, or an empty database |
| "Too many attempts" | Wait one minute; setup allows 20 tries a minute |
| The app shows the dashboard instead of setup | Setup is already done on this server |
