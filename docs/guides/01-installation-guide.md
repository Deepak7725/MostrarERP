# Mostrar ERP: Installation guide (server, setup, backups)

| | |
|---|---|
| Who this is for | Whoever sets up the app on Mostrar's server for the first time (the Super Admin from our team) |
| You need | The server running the app, its console or log, and the database details |
| Takes | About 2 hours the first time (server), then 10 minutes (setup) |
| Last updated | 25 Dec 2026 (the update of tasks H.1 to H.10: two database changes, one check on SQL Server) |

**Mostrar's live app runs on our Whois.com hosting (Plesk), at `https://mostrar.sabareeza.com`** (owner's decision, 1 Dec 2026). Follow *Live on the Whois.com hosting (Plesk)* just below, then the setup wizard. *Split hosting on Plesk* (optional) moves the API to `apimostrar.sabareeza.com`. Part A (own Windows server with IIS) is kept for a later move to an office server. When setup is finished, the setup screen disappears for good. *Backups*, *Restoring a backup*, *Updating the app* and the *Free test site (Render + Neon)* are near the end.

---

## Live on the Whois.com hosting (Plesk)

The hosting is **Windows Plesk on IIS 10**, and the domain's DNS is run by that same Plesk (its name servers are `*.webhostbox.net`, not the Whois.com DNS panel). So adding a subdomain in Plesk also creates its DNS record: no fixed IP, router ports or office PC are needed. Sign in to Plesk yourself; never paste Plesk or database passwords into chat or into files in the project. Keep them in a password manager.

**1. The subdomain** (Plesk → *Websites & Domains*)

The app uses the subdomain **`mostrar.sabareeza.com`**, which already existed in Plesk with its own free Let's Encrypt certificate. (A new one can be made with **Add Subdomain**, name and parent domain only. On this hosting that job can wait in Plesk's queue for a long time: *"Queued"*, then *"2 in progress"* at the bottom right. That is why the existing subdomain was used.)

![Websites & Domains: the subdomains of sabareeza.com](images/plesk-1-domains.jpg)

Before the app goes on it, **download the old page** that was on it (part 4, step 2).

**2. Hosting Settings** (click **mostrar.sabareeza.com** → **Hosting & DNS** → **Hosting**)

1. At the top, check: **Document root** `mostrar.sabareeza.com`; under *SSL/TLS support*, **Enabled** and **Redirect visitors from HTTP to HTTPS via a SEO friendly 301 redirect** both ticked, and **Certificate** = *Lets Encrypt mostrar.sabareeza.com*. Plesk renews this certificate by itself. (No certificate in the list? Open **SSL/TLS Certificates** → *Install a free basic certificate provided by Let's Encrypt*, tick the subdomain only, **Get it free**.)

   ![Hosting Settings: document root and HTTPS](images/plesk-2-hosting-settings.jpg)

2. Scroll down to *Web scripting* and **tick Additional write/modify permissions** (the app writes its `App_Data` and `logs` folders inside its own folder). Leave the other boxes as they are; the *Microsoft ASP.NET version* (4.8) does not matter to our app.
3. **Leave the Password box under *System user's credentials* empty**: typing there changes the hosting login password.
4. Click **Save**.

   ![Hosting Settings: Additional write/modify permissions](images/plesk-3-write-permissions.jpg)

**3. The database** (Plesk → *Databases* → *Add Database*)

1. **Database server:** open the list and pick **`103.21.58.192:1433 (default for MS SQL, v16…)`**. The first choice, *MariaDB*, will **not** work with the app.

   ![Database server list: MariaDB and MS SQL](images/plesk-5-database-server.jpg)

2. **Database name:** Plesk starts it with the hosting user's prefix (`sabar46i_`); keep it and add `mostrar_erp`, so the name is **`sabar46i_mostrar_erp`**.
3. **Related site:** `mostrar.sabareeza.com`.
4. Keep **Create a database user** ticked; user name **`mostrar_app`**; **Generate** a password, show it with the eye icon and save it in the password manager straight away (setup Step 2 needs it). Leave *User has access to all databases…* unticked.
5. **Create Database**.

   ![Add Database, filled in](images/plesk-4-add-database.jpg)

In setup Step 2 the **server** is `103.21.58.192` and the **port** `1433`.

**4. Put the app on the hosting**

1. On the developer PC, in PowerShell in the project folder, make the **Plesk release** (no `.exe`, because the hosting blocks `.exe` files; the app runs on the hosting's own .NET 10, out of process, and `deploy\web.plesk.config` becomes its `web.config`):
   ```powershell
   .\deploy\publish.ps1 -Output C:\Temp\MostrarRelease -Plesk
   ```
2. Plesk → **Files** → open the folder `mostrar.sabareeza.com`. It held an old page (`App_Data`, `css`, `img`, `test`, `index.html`, `web.config`…). The owner did not need it, so it was not kept (to keep a copy: tick all → **Archive** → *Add to Archive* → download the zip). Tick the box next to **Name** (selects all, `App_Data` too) → **Remove** → Yes. Only the green `..` is left.

   ![The old files in the folder](images/plesk-6-old-files.jpg)

   ![The folder after Remove](images/plesk-7-folder-empty.jpg)

3. **Upload the files themselves, not a zip.** On this hosting **Extract Files** fails (whole zip and split parts alike), so: in `mostrar.sabareeza.com` click **Upload**, select **all files** of `C:\Temp\MostrarRelease` (Ctrl+A in the file box; folders are not picked up) and upload. Then make the folders with **New → Create Directory** and upload each folder's files into it: `wwwroot` (its `index.html` and `favicon.png`), then inside `wwwroot` the folders **`assets`** and **`draco`** with their files, and `deploy`. After setup, **System → Info** checks every uploaded file (see *Updating the app*). `web.config`, `Mostrar.Api.dll` and the `wwwroot` folder must sit straight inside `mostrar.sabareeza.com`.
4. Open `https://mostrar.sabareeza.com/setup`. The first start takes up to a minute. If it shows an error, see *Problems* (Plesk).

**5. Setup wizard**

1. The setup key: Plesk → **Files** → `mostrar.sabareeza.com\App_Data\setup-key.txt` (click it to view).
2. Follow **Step 1** onwards below. In **Step 2** choose **SQL Server**, server `103.21.58.192`, port `1433`, database `sabar46i_mostrar_erp`, user `mostrar_app`, leave **Use the server's Windows login** unticked, type the password saved in part 3, and tick **Trust the server's certificate** if *Test connection* complains about the certificate. It should say the database exists; that is fine (it is empty).

**6. Check, the same day**

1. **Restart test** (proves the encryption keys survive a restart): use *Recycle* on the application pool (step 1.3) or, if there is none, open `web.config` in Plesk **Files**, click **Save** without changing anything. Open the address again and sign in. If it shows the setup page or an error instead, **stop and tell our team** (see *Problems*: keys on Plesk).
2. From a phone on mobile data (not office Wi-Fi), open `https://mostrar.sabareeza.com`: padlock shown, sign-in works.
3. Upload one product photo and print one quotation PDF, to check the app can write its files.
4. **Copy the keys once**: Plesk **Files** → tick `App_Data` → **Add to archive** → download the zip and keep it on the **USB backup drive**. Without `App_Data\keys` a backup of the database cannot be used.
5. Set up the **Plesk backups** (*Backups*, below) before Mostrar starts entering data.

---

## Split hosting on Plesk: app and API on two addresses

This is an option, not required. The app's screens stay at **`https://mostrar.sabareeza.com`** as plain files, and the API (the part with the database, `App_Data` and the files) moves to **`https://apimostrar.sabareeza.com`**. Staff use the same address as before, but **everyone signs in once more** after the switch. Customer links sent before the switch keep working: the PDF links on the old address stop, but the 3D view links still open. Send again any quotation link a customer still needs.

**Rules that must stay true**
- Both addresses end in **`.sabareeza.com`**. The sign-in cookies only travel between addresses of the same site. An API on another domain (for example `mostrar-api.com`) would make sign-in fail.
- The API only accepts the app's address. It is written into the API's `web.config` as `Hosting__AppUrl`, and `publish.ps1` does this for you. Any other site, other `sabareeza.com` subdomains included, gets "403" on any change.

**1. Make the API subdomain** (Plesk → *Websites & Domains* → **Add Subdomain**)
1. Name `apimostrar`, parent `sabareeza.com`, document root `apimostrar.sabareeza.com`. Wait until the job at the bottom right is finished (it can be slow on this hosting).
2. **SSL/TLS Certificates** → *Install a free basic certificate provided by Let's Encrypt* → tick `apimostrar.sabareeza.com` → **Get it free**. Then in **Hosting Settings**, tick the HTTPS redirect as in part 2 above.
3. **Hosting Settings** → tick *Additional write and modify permissions* (as in part 1, step 2).
4. Check: `https://apimostrar.sabareeza.com` shows the Plesk default page with a padlock.

**2. Make the two packages** (developer PC, PowerShell in the project folder)

```powershell
.\deploy\publish.ps1 -Output C:\Temp\MostrarApi -Plesk -Part Api -AppUrl https://mostrar.sabareeza.com
```

```powershell
.\deploy\publish.ps1 -Output C:\Temp\MostrarWeb -Part Web -ApiUrl https://apimostrar.sabareeza.com
```

`C:\Temp\MostrarApi` is the API with no `wwwroot`. Its `web.config` holds `Hosting__AppUrl`. `C:\Temp\MostrarWeb` is the screens: `index.html`, `favicon.png`, `assets`, `draco` and a `web.config` that sends every page address to `index.html`.

**3. Switch over, in this order** (about 30 minutes; do it outside office hours)
1. **Backup Manager → Back Up** by hand, and wait for it to finish. In **Files**, tick everything in `mostrar.sabareeza.com` **except `logs`** (today's log is in use and stops the archive) → **Add to archive** → name it `combined-before-split.zip`. This is the way back for the next hour only: it holds the encryption keys and sits in a folder the web server can serve, so it is removed in step 9.
2. **Upload the API** into `apimostrar.sabareeza.com`, the same way as part 4 above (all files; the `deploy` folder is not needed there). Remove Plesk's starter files there first (`App_Data`, `.user.ini`, `index.html`, `web.config`).
3. **Copy `App_Data`**: in **Files**, open `mostrar.sabareeza.com`, tick `App_Data` → **Copy** → to `/apimostrar.sabareeza.com`. It holds `setup.json` and `keys`, so the API finds the same database and can read the saved connection. Both sites run on the same server, so the machine-protected keys still work.
4. Open `https://apimostrar.sabareeza.com/health` → **Healthy**, and `https://apimostrar.sabareeza.com/health/ready` → **Healthy**. A setup page or "Degraded" means `App_Data` is not in the right place: **stop here**. The old address still works and nobody is locked out.
5. In `mostrar.sabareeza.com`, make `app_offline.htm` ("Updating, back in 10 minutes"). Then tick everything **except** `app_offline.htm` and `combined-before-split.zip` → **Remove**.
6. **Upload the screens**: all files of `C:\Temp\MostrarWeb` (including `web.config`) straight into `mostrar.sabareeza.com`, then make the folders `assets` and `draco` and upload their files. Delete `app_offline.htm`.
7. **Check** in a fresh browser window:
   - `https://mostrar.sabareeza.com` shows the sign-in page, and sign-in works;
   - opening a deep page such as `/leads` and pressing F5 shows the page, not "404";
   - a product photo, a quotation PDF and a design's 3D view all load;
   - **Settings → Website** shows the enquiry address `https://apimostrar.sabareeza.com/api/public/enquiries`.
8. **Copy the keys again**: tick `App_Data` in `apimostrar.sabareeza.com` → **Add to archive** → download → USB drive. From now on, back up `apimostrar`'s `App_Data` (not `mostrar`'s).
9. **Remove the way back from the server**: when step 7 is all right, download `combined-before-split.zip` from `mostrar.sabareeza.com` to the USB drive, then tick it → **Remove**. Never leave a zip with `App_Data` in a website folder: anyone who guesses its name could download it.

**Going back** (if step 7 fails): in `mostrar.sabareeza.com`, remove the uploaded screen files, then **Extract** `combined-before-split.zip`. If Extract fails, upload the last combined release as in part 4. Open `https://mostrar.sabareeza.com`. The database was never changed, so nothing is lost. Leave `apimostrar` as it is, or remove its files.

**Updating the app after the split:** see *Updating the app* near the end.

---

## Part A: Own Windows server with IIS (instead of the Plesk hosting)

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
| User limit | 5 active users. Super Admins do not count. Only you can change it, in **System → User limit** |

Except the user limit, all of these can be changed later in **Settings** (built in later tasks).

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
- **The `keys` folder works only on the computer that made it** (Windows protects it for that machine). A backup restored on the **same** server needs nothing more; on another one follow *Moving to another server*.
- **Use HTTPS on the live server.** Sign-in cookies are only protected in transit over HTTPS.
- **Quotation links use the address people open the app with.** The PDF link sent on WhatsApp or by email is built from the app's own address (for example `https://erp.mostrarpack.com/api/public/quotations/…`). IIS (Part A) passes it on by itself; behind another proxy, turn on forwarded headers (end of Part A), or the links will point to the inner address. Anyone with a link can open that quotation's PDF until its Valid till date, so links are long random codes and the address answers at most 60 times an hour per visitor.
- **PDF licence.** Quotation PDFs are made with QuestPDF under its free **Community** licence, which covers companies with yearly revenue under US$1 million (Mostrar confirmed this on 25 Nov 2026). If Mostrar grows past that, buy a QuestPDF Professional licence and change the one line in `Infrastructure/Documents/Pdf.cs`. The fonts used in the PDF (Marcellus, IBM Plex) are free under the SIL Open Font Licence and are built into the app; nothing needs installing on the server.
- **Setup is locked.** It cannot be run again from the browser. Changing the database type later is a server task for our team (back up, set up again, move the data).

## Backups

### On the Whois.com hosting (Plesk): the live app

`deploy/backup.ps1` cannot run on shared hosting. Plesk's own **Backup Manager** does the nightly backup, and a weekly copy goes to the **USB drive**.

**Set it up (once):** subdomain or *Websites & Domains* → **Backup & Restore** (Backup Manager) → **Schedule**:
- **Activate this backup task**, **Daily**, at 02:00;
- keep **30** backups (or the most the plan allows);
- what to back up: **all configuration and content** (this takes the files, including `App_Data`, **and** the SQL Server database);
- OK. Then click **Back Up** once by hand and check it finishes without errors.

**Every week (Monday):** Backup Manager → click the newest backup → **Download**. If Plesk offers a password for the download, set one and keep it in the password manager (without it the file cannot be restored). Copy the file onto the USB drive, keep the last 8 weeks there, and keep the drive away from the office now and then (fire, theft).

**Before every app update:** Backup Manager → **Back Up** by hand.

**If the plan has no scheduled backups** (the *Schedule* button is missing or greyed out): ask Whois.com support to switch it on; until then, click **Back Up** by hand every evening.

**Restoring (Plesk):** Backup Manager → click the backup of the day you want → **Restore** → everything (files and database). Everything entered after that backup is lost. Then open the app, sign in and check a few recent records. To restore from the USB drive, first **Upload** the file in Backup Manager.

### On your own Windows server (Part A)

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

On a **new server** the saved setup cannot be read. Follow *Moving to another server* just below.

*Tested on 29 Nov 2026 on SQL Server and PostgreSQL: backup, change, restore, then the change was gone, the files were as at backup time and sign-in worked.*

## Moving to another server

Use this when the server is lost, or the app moves (another Plesk server, an office server, the developer PC to try a backup). The data and the files come along; the keys do not, because Windows ties them to the old machine. **Nothing is lost:** the keys only protect the saved database password and the sign-in key.

1. Put the app's files on the new server (*Live on the Whois.com hosting*, part 4, or Part A steps 1–7). **Do not run the setup wizard.**
2. Restore the **database** from the backup.
3. From the backup's `App_Data` copy **only the `files` folder** into the new `App_Data`. **Leave out** `keys`, `setup.json`, `auth-signing-key.txt` and `setup-key.txt`.
4. Tell the app where the database is. In the new server's `web.config`, inside `<environmentVariables>`, add these two lines with the new server's own values (SQL Server; for PostgreSQL write `PostgreSql` and its connection string):
   ```xml
   <environmentVariable name="Database__Provider" value="SqlServer" />
   <environmentVariable name="Database__ConnectionString" value="Server=<server>,1433;Database=<database>;User Id=<user>;Password=<password>;TrustServerCertificate=True" />
   ```
   Keep this file private: it now holds the password.
5. Start the app and open it. It goes straight to the sign-in page. Everyone signs in once more with their usual password.
6. Check: open a product photo, an attached file and a quotation PDF, then **System → Info**.

If the app says *The saved setup … cannot be read*, `setup.json` from the old server was copied too: remove it on the **new** server and do step 4. An `auth-signing-key.txt` from the old server does no harm: the app writes a warning in its log and makes a new one.

*Tested on 24 Dec 2026 on the developer PC: an empty App_Data folder with a foreign sign-in key and the two lines of step 4 started at the sign-in page, and sign-in worked.*

## Updating the app

### Read first: the update of 31 Dec 2026 (tasks K.1 to K.7)

This update changes the database. The API runs four migrations by itself at its first start: `CounterDesigns`, `CompanyUserLimit`, `CounterArranging` and `ShopCounterLook`.

1. **Take a backup first: the database and the `App_Data` folder**, both from the same moment. Going back to the old version needs that backup.
2. **Upload the API and the screens together.** The new counter screens need both.
3. **Look at the number of active users** before the update (*Settings → Users*, with **Show switched-off users** not ticked). From the first start each company may have **5 active users**. With more than 5 nobody is signed out, but nobody can be added or switched on again until there are fewer than 5. If that is not what you want, sign in as Super Admin straight after the update and change the number in **System → User limit**.
4. If you have not done it yet: check `READ_COMMITTED_SNAPSHOT`, steps 2 and 3 of the 25 Dec note below.
5. The two old conditions on the live quotation stay until you remove them in *Settings → Templates → Print layout → Quotation*: the new default is only used by new installations.

### Read first: the update of 25 Dec 2026 (tasks H.1 to H.10)

This update changes the database. The API runs two migrations by itself at its first start: `JobCardOrderLine` and `MoneyFollowsCustomer`.

1. **Take a backup first: the database and the `App_Data` folder**, both from the same moment. Going back to the old version needs that backup.
2. **SQL Server only: look whether `READ_COMMITTED_SNAPSHOT` is on.** With it, people who read a list do not wait for somebody who is saving money. The app switches it on only for a database it made itself; the live one was made in Plesk. Run this on the live database (put in the real name):
   ```sql
   SELECT name, is_read_committed_snapshot_on FROM sys.databases WHERE name = 'sabar46i_mostrar_erp';
   ```
   **1** = on, nothing to do. **0** = off: do step 3.
3. **Switch it on while the app is stopped.** The command needs the database to itself and ends every open connection. On Plesk: `app_offline.htm` is in the API folder (step 4 below) and has been there for a minute. On your own server: the `Mostrar` application pool is stopped.
   ```sql
   ALTER DATABASE [sabar46i_mostrar_erp] SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;
   ```
   Run the first query again: it must say **1**. On shared hosting the database user may not be allowed to do this: then ask Whois.com support to run it.
4. Go on with the normal steps below. PostgreSQL needs nothing: skip 2 and 3.

After the update, check on **Settings → Numbering** that the invoice and credit note numbers are at most 16 characters.

**On the Whois.com hosting (Plesk), app and API on two addresses (the live site):**

1. Commit the work first. The update package is only made from committed work, so it is always exactly one version.
2. On the developer PC make both packages, each into a **new folder name** (put today's date in it):
   ```powershell
   .\deploy\publish.ps1 -Update -Output C:\Temp\MostrarApi-1224 -Plesk -Part Api -AppUrl https://mostrar.sabareeza.com
   ```

   ```powershell
   .\deploy\publish.ps1 -Update -Output C:\Temp\MostrarWeb-1224 -Part Web -ApiUrl https://apimostrar.sabareeza.com
   ```
   An update package has **no `web.config`**, so the live settings cannot be overwritten. It has **`release-files.txt`**, the list of its files with a fingerprint of each. The command stops when there is uncommitted work, or when the folder already has files in it.

   **The tests run first.** For the API this takes about 8 to 10 minutes, and SQL Server and PostgreSQL must be running on this PC. For the screens it takes a few minutes. If a test fails, the command stops with a red message and makes **no package**: nothing goes live until it is put right. `-SkipTests` at the end of the command leaves the tests out. Use it **only in an emergency**: nothing has then checked what you upload, and the command says so in a loud warning.
3. Backup Manager → **Back Up** by hand, and wait for it to finish.
4. **API first.** Plesk **Files** → `apimostrar.sabareeza.com` → **New → Create File** named `app_offline.htm` (any text, for example "Updating, back in 5 minutes"). Then **Upload**: select **all files** of `C:\Temp\MostrarApi-1224` (Ctrl+A; about 80 files) and overwrite when asked. The `deploy` folder is not needed. Delete `app_offline.htm`. Open `https://apimostrar.sabareeza.com/health/ready` until it says **Healthy**: the first start updates the database (up to a minute).
5. **Then the screens**, in `mostrar.sabareeza.com`: upload all files of the package's `assets` folder into `assets` (old ones can stay), the files of `draco` and `downloads` into theirs, then `favicon.png` and `release-files.txt`, and **`index.html` last**.
6. **Check the upload:** press **Ctrl+F5**, sign in as Super Admin and open **System → Info**. *Screens files* and *API files* must both say **All files right**, and no yellow *Not the same release* may show. A red box names every file that is missing or different: upload just those again and click **Refresh**.

   ![Two screen files are wrong: one is missing, one is an old copy](images/system-8-wrong-files.jpg)

**Never touch `App_Data`, `logs` or `web.config`.** Only when the release notes say that `deploy/web.static.config` changed, make the web package once without `-Update` (another new folder) and upload its `web.config` too.

If the app does not start, look at the newest file in `logs`. To go back: upload the previous packages in the same way; if the update changed the database, restore the backup from step 3.

**On the Whois.com hosting (Plesk), one address:** the same, with one package: `.\deploy\publish.ps1 -Update -Output C:\Temp\MostrarRelease-1224 -Plesk`. Its `wwwroot` folder holds the screens of step 5.

**On your own Windows server (Part A):**

1. Run the backup by hand (see *Backups*, step 3).
2. Make a new release folder on the developer PC: `.\deploy\publish.ps1 -Update -Output C:\Temp\MostrarRelease-1224` (commit first; a new folder name each time). It runs all the tests first, as in step 2 above.
3. Stop the `Mostrar` application pool.
4. Copy the new release folder's contents over `C:\Mostrar\app`. **Keep `App_Data` and `logs`** (the release has neither, so a plain copy leaves them alone).
5. Start the application pool. The app updates its database by itself when it starts (and, once, moves older uploads into readable folders; see *Important after setup*). Sign in and check **System → Info**: both lines say **All files right**.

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

**Sample data:** sign in as the Owner, open **Settings → Data import** and upload the made-up files in `docs/samples/import` in order: `1-customers`, `2-products`, `3-materials`, `4-opening-stock` (click **Check**, then **Import**). To change them, edit and run `make_sample_import.py` in the same folder.

**Starting again from empty:** in Neon, delete and re-create the `mostrar_erp` database (Branches → main → Databases), then repeat step 2.

---

## Problems

| You see | Do this |
|---|---|
| **System → Info**: *files are missing or different* | The upload was not complete. Upload the named files again from the same release folder, then **Refresh**. `questpdf_….dll` in the list means the 32-bit file was uploaded: every PDF would fail. Take it from the release folder |
| **System → Info**: *Not the same release as the API* | Press **Ctrl+F5**. If it stays, only one of the two packages was uploaded, or `index.html` was forgotten |
| `publish.ps1 -Update` says *A back-end test failed* or *A front-end test failed* | No package was made. If the tests could not connect, start SQL Server and PostgreSQL on this PC and run it again. Else the development team fixes the fault first |
| `publish.ps1` says *There is uncommitted work* or *already has files in it* | Commit first; choose a new folder name |
| The log says *The sign-in key … cannot be read here* | `App_Data` came from another server. A new key was made and everyone signs in once more. Nothing else to do |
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
| Plesk: *HTTP Error 500.19*, *500.30* or *502.5* after uploading | `web.config` is not straight inside `mostrar.sabareeza.com` (it sits one folder down), the release was made without `-Plesk` (an `.exe` is blocked), or the hosting has no ASP.NET Core Module: ask Whois.com support to enable ASP.NET Core hosting for the site. The reason is in the newest file in `logs` |
| Plesk: setup says it cannot save, or nothing appears in `App_Data` | *Additional write and modify permissions* is not ticked (part 1, step 2) |
| Plesk: after the restart test the app shows setup again or an error about keys | **Keys on Plesk**: the hosting does not let the app keep its Windows-protected keys between restarts. Don't enter real data. Tell our team: it needs a small change in the app (keys protected another way). Ask Whois.com support whether *Load User Profile* can be turned on for the site's application pool; that also fixes it |
| Plesk: 3D props do not show | The hosting refuses to send files named `.glb`; the app stores models as `.bin` since 1 Dec 2026. Upload the prop's model again if it was added before that |
| Plesk: uploading a big 3D prop fails | IIS on the hosting refuses requests over about 30 MB. Compress the model (gltf-transform) or keep props smaller |
| Split hosting: sign-in does nothing or says the server could not be reached | The app was built with a wrong `-ApiUrl`, or `apimostrar` has no certificate. Open `https://apimostrar.sabareeza.com/health` in the browser; it must say *Healthy* with a padlock. Remake the Web package with the right address |
| Split hosting: actions fail with "403" | The API's `web.config` has a different `Hosting__AppUrl` than the address in the browser (check `https://` and no `www`). Fix it in Plesk **Files** and save the file (the API restarts) |
| Split hosting: a page shows "404" after F5 | `web.config` is missing in `mostrar.sabareeza.com` (it sends page addresses to `index.html`), or the host lacks the IIS *URL Rewrite* module: ask Whois.com support |
| Plesk: the app is slow the first time each morning | Shared hosting stops idle sites; the first open starts it again (10–30 s). Normal |
| Website enquiries don't arrive as leads | Check the key in the website matches **Settings → Website** (a new key stops the old one), that the address is right and reachable over HTTPS, and the browser console on the website for a 401/429 answer |
