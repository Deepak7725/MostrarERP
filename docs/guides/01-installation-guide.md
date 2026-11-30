# Mostrar ERP: Installation guide (server, setup, backups)

| | |
|---|---|
| Who this is for | Whoever sets up the app on Mostrar's server for the first time (the Super Admin from our team) |
| You need | The server running the app, its console or log, and the database details |
| Takes | About 2 hours the first time (server), then 10 minutes (setup) |
| Last updated | 29 Nov 2026 (free test site on Render + Neon) |

You do Part A and the setup **once per installation**. When setup is finished, the setup screen disappears for good. *Backups*, *Restoring a backup*, *Updating the app* and the *Free test site (Render + Neon)* are near the end.

---

## Part A: Put the app on the server (once)

The app runs on one Windows computer (Windows Server, or Windows 11 Pro) with **IIS**, Microsoft's web server. The same computer runs the database. *(Linux with Nginx also works; ask our team. It is not covered here.)*

**On our developer PC: make the release folder**

1. Open PowerShell in the project folder and run:
   ```powershell
   .\deploy\publish.ps1 -Output C:\Temp\MostrarRelease
   ```
2. Copy the folder `C:\Temp\MostrarRelease` to the server, for example on a USB drive.

**On the server**

1. **Database.** Install **SQL Server** (Express is free) **or** **PostgreSQL 18**, with the installer's default options. Write down the PostgreSQL password you choose.
2. **IIS.** Start → *Turn Windows features on or off* (on Windows Server: Server Manager → *Add roles and features*) → tick **Internet Information Services**, then OK.
3. **.NET 10 Hosting Bundle.** Download it from dotnet.microsoft.com (*.NET 10 → Hosting Bundle*), install it, then restart the server.
4. **The app folder.** Make `C:\Mostrar\app` and copy everything from the release folder into it.
5. **The site.** Open **IIS Manager**:
   - *Application Pools* → *Add Application Pool*: name `Mostrar`, .NET CLR version **No Managed Code**. Then *Advanced Settings* → **Load User Profile = True** (needed for the encryption keys).
   - *Sites* → *Add Website*: name `Mostrar`, application pool `Mostrar`, physical path `C:\Mostrar\app`, binding **https**, port 443, host name (for example `erp.mostrarpack.com`) and the site's SSL certificate.
6. **Let the app write its own folders** (open PowerShell **as administrator**):
   ```powershell
   New-Item -ItemType Directory -Force C:\Mostrar\app\App_Data, C:\Mostrar\app\logs
   ```
   ```powershell
   icacls C:\Mostrar\app\App_Data C:\Mostrar\app\logs /grant "IIS AppPool\Mostrar:(OI)(CI)M"
   ```
7. **SQL Server only: let the app sign in with Windows login** (as administrator):
   ```powershell
   sqlcmd -S localhost -E -C -Q "CREATE LOGIN [IIS AppPool\Mostrar] FROM WINDOWS; ALTER SERVER ROLE dbcreator ADD MEMBER [IIS AppPool\Mostrar];"
   ```
   In the setup wizard, choose **Windows login**. (PostgreSQL uses the user `postgres` and its password.)
8. Open `https://<your address>/setup` in a browser and follow **Step 0** below. The setup key is in `C:\Mostrar\app\App_Data\setup-key.txt`.
9. Set up the **nightly backup** (see *Backups* below) the same day.

**Behind another proxy?** IIS passes the visitor's address and `https` to the app by itself. If you put another proxy in front (for example a tunnel or Nginx), add the environment variable `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` for the site, or quotation and 3D links will point to the inner address.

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
4. For SQL Server on the same office PC, tick **Use the server's Windows login**; otherwise enter the user name and password. For a cloud PostgreSQL (for example Neon), tick **Encrypted connection**; leave it off for a PostgreSQL on the office PC or server.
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

- **Back up the `App_Data` folder with the database** (the nightly backup below does both). It holds the saved connection, which is encrypted, and the keys that unlock it. Without the same `keys` folder, the app cannot read its saved connection. It also holds the sign-in key (`auth-signing-key.txt`); losing that only signs everyone out.
- **`App_Data/files` holds every attached photo and PDF, and a copy of every document the ERP prints.** Back it up at the same time as the database: the database lists the files, the folder holds them. To keep files on another disk, set `Files__Path` (for example `D:\MostrarFiles`) before the first upload. The folders are named after what they hold, so a file can be found by hand:

  | Folder in `App_Data\files` | What is in it |
  |---|---|
  | `products\<product code>\` | Product photos |
  | `library\props\<product code>-<variant>\` | Prop 3D models (`.glb`) |
  | `library\backdrops\` | Backdrop pictures |
  | `site-designs\<SD number>\Rev-<letter>\` | Snapshots and site photos of a design revision |
  | `installations\<order number>\` | Installation photos and sign-off |
  | `attachments\<record type>\<number>\` | Files attached to any other record (lead, quotation, order, job card, invoice…) |
  | `documents\quotations\<QT number>\` | A copy of each quotation version, for example `QT-0002-v2.pdf` |
  | `documents\invoices\<financial year>\` | Invoices, for example `2026-27\INV-0001.pdf` (Duplicate and Triplicate prints have their own file) |
  | `documents\credit-notes`, `receipts`, `purchase-orders`, `challans`, `job-cards` | One PDF per document number |
  | `documents\site-designs\<SD number>\Rev-<letter>\` | Design sheet, wall elevation and prop layout PDFs |

  A copy is saved **each time a document's PDF is made** (print, download or the customer's link) and replaces the earlier copy of the same document, so the folder always holds the latest print. Cancelled documents keep their copy; a draft invoice (no number yet) is not saved; Excel exports and reports are not saved. Never rename or move files in these folders by hand: the database points at them.
- **After updating from a version before 30 Nov 2026**, the first start moves the older uploads (folders named by year and month, for example `files\2026\11`) into the folders above and updates the database to match. The log says how many files moved. A file listed in the database but missing on disk stays where the database expects it and is named in the log; restore it from a backup. The empty year and month folders can be deleted afterwards.
- **Use HTTPS on the live server.** Sign-in cookies are only protected in transit over HTTPS.
- **Quotation links use the address people open the app with.** The PDF link sent on WhatsApp or by email is built from the app's own address (for example `https://erp.mostrarpack.com/api/public/quotations/…`). IIS (Part A) passes it on by itself; behind another proxy, turn on forwarded headers (end of Part A), or the links will point to the inner address. Anyone with a link can open that quotation's PDF until its Valid till date, so links are long random codes and the address answers at most 60 times an hour per visitor.
- **PDF licence.** Quotation PDFs are made with QuestPDF under its free **Community** licence, which covers companies with yearly revenue under US$1 million (Mostrar confirmed this on 25 Nov 2026). If Mostrar grows past that, buy a QuestPDF Professional licence and change the one line in `Infrastructure/Documents/Pdf.cs`. The fonts used in the PDF (Marcellus, IBM Plex) are free under the SIL Open Font Licence and are built into the app; nothing needs installing on the server.
- **Setup is locked.** It cannot be run again from the browser. Changing the database type later is a server task for our team (back up, set up again, move the data).

## Backups

A backup is **one folder per night**, for example `D:\MostrarBackups\2026-11-29_0200`, holding:

| Inside | What |
|---|---|
| `database.bak` (SQL Server) or `database.dump` (PostgreSQL) | All the data |
| `App_Data\` | The saved setup, the encryption keys, every attached photo and PDF, and the saved document copies (`files\documents`) |

Both halves are needed: without `App_Data` the database cannot be used, and without the database the files mean nothing. Backups are kept for **30 days** and copied to a **second place**.

**Set it up (once, on the server):**

1. Pick the backup folder on a **different disk** from the app if you can (for example `D:\MostrarBackups`), and a second place for the copy: a USB or network drive, or a OneDrive folder (for example `E:\MostrarBackups`).
2. **PostgreSQL only:** save the database password for the backup. Make the file `%APPDATA%\postgresql\pgpass.conf` (in the Windows account that runs the backup) with this one line, using the real password:
   ```
   localhost:5432:*:postgres:<password>
   ```
3. Try it once by hand in PowerShell **as administrator** (change `SqlServer` to `PostgreSql` and the database name if needed):
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Mostrar\app\deploy\backup.ps1 -Provider SqlServer -Database mostrar_erp -AppData C:\Mostrar\app\App_Data -BackupRoot D:\MostrarBackups -CopyTo E:\MostrarBackups
   ```
   It ends with **Backup finished OK**. A new dated folder appears in both places.
4. Run it every night: open **Task Scheduler** → *Create Task*:
   - *General*: name `Mostrar backup`, **Run whether user is logged on or not**, **Run with highest privileges**.
   - *Triggers*: New → **Daily**, 2:00 AM.
   - *Actions*: New → Program `powershell`, arguments: the same text as in step 3 after `powershell`.
   - OK, and type the Windows password when asked.

**Check it (once a week):** open `D:\MostrarBackups\backup.log`. Every night should end with *Backup finished OK*. A line with **BACKUP FAILED** says why. Take the USB drive copy off site now and then (fire, theft).

**Before every app update**, run the backup by hand (step 3).

## Restoring a backup

Use this when the server's disk failed, or data must go back to an earlier day. **Everything entered after that backup is lost.**

1. In **IIS Manager**, stop the `Mostrar` application pool.
2. In PowerShell **as administrator**, with the backup folder of the day you want:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Mostrar\app\deploy\restore.ps1 -Provider SqlServer -Database mostrar_erp -AppData C:\Mostrar\app\App_Data -From D:\MostrarBackups\2026-11-29_0200
   ```
   Type **YES** when asked. It ends with *Restore finished*.
3. Start the application pool again, sign in, and open a few recent records to check.

On a **new server**: do Part A steps 1–7 first (skip the setup wizard), then restore. The restore brings back the saved setup, so the app starts straight at the sign-in page.

*Tested on 29 Nov 2026 on SQL Server and PostgreSQL: backup, change, restore, then the change was gone, the files were as at backup time and sign-in worked.*

## Updating the app

1. Run the backup by hand (see *Backups*, step 3).
2. Make a new release folder on the developer PC (Part A).
3. Stop the `Mostrar` application pool.
4. Copy the new release folder's contents over `C:\Mostrar\app`. **Keep `App_Data` and `logs`** (the release has neither, so a plain copy leaves them alone).
5. Start the application pool. The app updates its database by itself when it starts (and, once, moves older uploads into readable folders; see *Important after setup*). Sign in to check.

If the app does not start after an update, look at the newest file in `C:\Mostrar\app\logs`. To go back: copy the old release back and restore last night's backup.

## Connecting the website's Enquiry form

The Enquiry form on mostrarpack.com can create a lead in the ERP by itself (source *Website*). Do this **once the ERP is on a server the internet can reach** (with HTTPS); until then the website keeps sending enquiries by WhatsApp and email only.

1. In the ERP, the Owner opens **Settings → Website**, picks who gets website leads, clicks **Make key** and then **Copy key**.
2. Note the address shown under **Website form sends to**, for example `https://erp.mostrarpack.com/api/public/enquiries`.
3. In the website folder (`E:\MOSTRAR_WEBSITE`), **back up `index.html` first** (the site has no git). Then:
   - Inside `<form id="enq">`, add a hidden trap box that people never see (spam bots fill it in, and such posts are dropped):

     ```html
     <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-5000px">
     ```

   - Add this **classic inline** script before `</body>` (not a module file: the site must also work when opened as a local file). Put the real address and key in the first two lines.

     ```html
     <script>
     (function () {
       var ERP = 'https://erp.mostrarpack.com/api/public/enquiries';
       var KEY = 'paste-the-enquiry-key-here';
       var form = document.getElementById('enq');
       if (!form || !window.fetch) return;
       function sendToErp() {
         var f = form.elements;
         var want = [];
         form.querySelectorAll('input[name="want"]:checked').forEach(function (c) { want.push(c.value); });
         fetch(ERP, {
           method: 'POST',
           headers: { 'Content-Type': 'application/json', 'X-Api-Key': KEY },
           body: JSON.stringify({ name: f.name.value, shop: f.shop.value, phone: f.phone.value, type: f.type.value,
             want: want, msg: f.msg.value, website: f.website.value })
         }).catch(function () {}); // WhatsApp and email still go out if the ERP can't be reached
       }
       form.addEventListener('submit', sendToErp);
       var mail = document.getElementById('sendMail');
       if (mail) mail.addEventListener('click', sendToErp);
     })();
     </script>
     ```

4. Deploy the website, send a test enquiry with your own mobile number, and check that it appears in **Leads** with source *Website*. Then mark the test lead Lost (or delete it while it is New).

What the ERP does with each post, and the limits:

| Item | Rule |
|---|---|
| Key | Sent in the `X-Api-Key` header. A wrong or missing key gets **401**. **Make new key** in Settings stops the old key at once, so update the website at the same time. |
| Limit | 10 enquiries an hour from one internet address (setting `Website__EnquiriesPerHour`); more get **429**. Behind a proxy or load balancer, make sure the server sees the visitor's own address. |
| Answer | **204** when saved (also for spam-trap posts, which are dropped); **400** with field errors when the name or mobile is missing or wrong. |
| Which sites | Any website may post to this one address (the key decides the company). No cookies are used; nothing else in the ERP is open to other sites. |

---

## Free test site (Render + Neon)

A free online copy for Mostrar's staff to try during the sign-off (Go-live pack), **with sample data only**. It is not the real server: no backups are promised, and it has these limits:

| Limit | What you see |
|---|---|
| Sleeps after 15 minutes with no visitors | The next first open takes about a minute; after that it is normal speed |
| The server's disk is wiped when it sleeps, restarts or updates | **Uploaded photos, attachments, 3D props and backdrops disappear.** Everything typed (leads, quotations, orders…) stays, because it is in the database |
| 750 free hours a month (Render) and 1 GB of database (Neon) | Enough for a few weeks of testing |

Logins survive the sleep, because the sign-in key is a fixed setting (step 4).

### 1. Database at Neon

1. Open **neon.com** and sign up (with GitHub is easiest).
2. **Create project**: name `mostrar-test`, PostgreSQL version 18, region **AWS Asia Pacific (Singapore)**, database name `mostrar_erp`.
3. Click **Connect**. Switch **Connection pooling** off. Note the **host** (ends in `.neon.tech`), the **user** (for example `neondb_owner`) and the **password** (click the eye). Keep them for steps 2 and 4.

### 2. Run the setup wizard once, from the developer PC

Render forgets the wizard's saved file, so the wizard runs on the developer PC, pointed at Neon. It creates the Super Admin, the company and the Owner in the Neon database.

1. In a PowerShell window in `backend`:

   ```powershell
   $env:Setup__DataPath = "$env:TEMP\mostrar-neon-setup"; dotnet run --project src/Mostrar.Api --launch-profile http
   ```

2. In a second window in `frontend`: `npm run dev`. Open `http://localhost:5173/setup`.
3. Follow Steps 0–6 above (the setup key is in the first window). In Step 2 choose **PostgreSQL**, server = the Neon host, database `mostrar_erp`, user and password from Neon (choose **Parameters only** in Neon's Connect window to see the password alone), and tick **Encrypted connection**. Use a sample company, not Mostrar's real details.
4. When setup is finished, stop both windows (Ctrl+C) and delete the folder `%TEMP%\mostrar-neon-setup`.

### 3. Make the sign-in key

In PowerShell, copy the line it prints (keep it private, like a password):

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RNGCryptoServiceProvider]::new().GetBytes($b); [Convert]::ToBase64String($b)
```

### 4. The web service at Render

1. Open **render.com** and sign up **with GitHub**. When asked, give Render access to the **MostrarERP** repository. If Render was already connected for another repository and MostrarERP is not listed, open **github.com/settings/installations** → **Render** → **Configure** → add **MostrarERP** → **Save**.
2. **New → Web Service**, pick **MostrarERP**. Render finds the `Dockerfile` at the top of the project.
3. Name `mostrar-erp-test`, region **Singapore**, branch `main`, instance type **Free**.
4. Under **Environment variables** add (names exactly, with two underscores):

   | Name | Value |
   |---|---|
   | `Database__Provider` | `PostgreSql` |
   | `Database__ConnectionString` | `Host=<Neon host>;Database=mostrar_erp;Username=<Neon user>;Password=<Neon password>;SSL Mode=Require` |
   | `Auth__SigningKey` | the line from step 3 (not Render's *Generate* button) |

   Optional: under **Advanced**, set **Health Check Path** to `/health`.

5. Click **Deploy web service**. The first build takes about 10 minutes. When the log shows `Now listening on: http://[::]:10000`, open the address at the top (`https://mostrar-erp-test.onrender.com` or similar) and sign in as the Owner.

**Updates and build minutes:** the free plan has 500 build minutes a month for the whole Render workspace (one build takes about 4 minutes). So that not every push rebuilds the site, set **Settings → Build & Deploy → Auto-Deploy → Off**, collect a few fixes, then click **Manual Deploy → Deploy latest commit**. New database changes are applied when the site starts.

**Sample data:** sign in as the Owner, open **Data import** (Admin menu) and upload the made-up files in `docs/samples/import` in order: `1-customers`, `2-products`, `3-materials`, `4-opening-stock` (click **Check**, then **Import**). To change them, edit and run `make_sample_import.py` in the same folder.

**Starting again from empty:** in Neon, delete and re-create the `mostrar_erp` database (Branches → main → Databases), then repeat step 2.

---

## Problems

| You see | Do this |
|---|---|
| "That setup key is not right" | Copy the key again from the console, log or `App_Data/setup-key.txt` |
| "Could not connect: …" | Check the server name, port, user name and password, and that the database server is running |
| "This database already has users" | Choose a new database name, or an empty database |
| "Too many attempts" | Wait one minute; setup allows 20 tries a minute |
| The app shows the dashboard instead of setup | Setup is already done on this server |
| The site shows *HTTP Error 500.19* or *500.31* | The .NET 10 Hosting Bundle is missing: install it and restart the server (Part A step 3) |
| The app starts, but setup says it cannot save, or sign-in fails after a restart | The app pool cannot write `App_Data`, or *Load User Profile* is off (Part A steps 5–6) |
| SQL Server: "Login failed for user 'IIS APPPOOL\Mostrar'" | Part A step 7 was skipped. After a restore, the restore script gives the database back to this login by itself |
| `backup.log` says **BACKUP FAILED** | Read the reason on that line. "Cannot open backup device" (SQL Server): run the backup once by hand as administrator. PostgreSQL "password authentication failed": check `pgpass.conf` |
| A customer says the quotation link "is not valid" or "has expired" | The quotation was not sent yet, was revised (send the new version's link), or is past its Valid till date (revise it to quote again). Links to the inner server address mean the proxy's forwarded headers are missing (see above) |
| Website enquiries don't arrive as leads | Check the key in the website matches **Settings → Website** (a new key stops the old one), that the address is right and reachable over HTTPS, and the browser console on the website for a 401/429 answer |
