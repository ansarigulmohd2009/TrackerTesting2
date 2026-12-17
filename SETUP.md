# Wi-Fi Pipeline Tracker - setup guide

Front end: static HTML/JS on **GitHub Pages**. Back end: **Google Sheet + Apps Script**.
Try it first without any setup: just double-click `index.html` (leave `API_URL` empty) to demo mode with sample data
(logins: `admin/admin123`, `editor/editor123`, `viewer/viewer123`).

## 1. Create the Google Sheet backend (10 minutes)
1. Create a new Google Sheet, name it e.g. **Wi-Fi Pipeline Database**.
2. **Extensions > Apps Script**. Delete the sample code, paste the whole of `backend/Code.gs`, save.
3. (Optional) Project Settings > tick *Show appsscript.json* and paste `backend/appsscript.json`.
4. In the function drop-down choose **setup** > **Run**. Approve the permissions (Advanced > Go to project).
   This creates the tabs `Opportunities`, `Weekly`, `Lists`, `Settings`, `Users`, `AuditLog` and your first login:
   **username `admin` - password `ChangeMe@123`** (the app forces you to change it on first sign-in).
5. **Deploy > New deployment > Web app** to Execute as **Me** - Who has access **Anyone** > Deploy.
   Copy the **Web app URL** (ends in `/exec`).
   *"Anyone" only means the URL is reachable - every action still needs a username and password.*

## 2. Connect the front end
Open `config.js` and paste the URL:
```js
API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec',
```

## 3. Publish on GitHub Pages
1. Create a GitHub repo, upload **everything in this folder** (keep `.nojekyll`).
2. Repo > **Settings > Pages** > Source: *Deploy from a branch* > `main` / `/ (root)` > Save.
3. After a minute your app is live at `https://<your-user>.github.io/<repo>/`.

## 4. First use
* Sign in as `admin`, change the password, then **Settings > Users** to add people (roles: admin / editor / viewer).
* **Settings > Dropdown lists** is pre-loaded from your Excel (12 circles, 34 PAMs to zonal head, 11 stages with default probability...).
* Move existing data in with **Opportunities > Import CSV** (use the same headings as your Excel *Opportunity Master*; a template downloads from the dialog).

## Things worth knowing
* **Changing backend code later:** Deploy > *Manage deployments* > edit > **New version** (the URL stays the same).
* **Forgot the admin password:** open the Sheet > menu **Wi-Fi Tracker > Reset a user password...** (or edit the `Users` tab: delete the row, run `setup` again).
* **Passwords** are stored as salted, iterated SHA-256 hashes in the `Users` tab, never as plain text. 5 wrong attempts lock a username for 15 minutes. Sessions last 6 h of inactivity.
* **Data tabs store inputs only.** ARC, TCV, weighted value, age, RAG, status, closure month/quarter/FY, weeks-in-stage, movement are calculated by the app, using the same formulas as your Excel. You can edit cells in the Sheet directly (keep the header row, and dates as `YYYY-MM-DD`).
* Every create/update/delete/login is written to the `AuditLog` tab (visible to admins under *Settings > Activity log*).
* Comfortable up to a few thousand rows; the whole dataset loads once per visit.
* Do not share the Sheet itself with anyone you don't want reading the data/hash column.

* **Editing the code:** `index.html` loads the bundled `dist/app.js`. If you change files in `js/`, run `npm install` once, then `npm run build`. Settings like the API URL live in `config.js`, which needs no rebuild.

## Upgrading an existing deployment
1. Replace the code in Apps Script with the new `backend/Code.gs` and save.
2. **Deploy > Manage deployments > Edit edit > Version: New version > Deploy** (the URL stays the same).
3. Replace the front-end files on GitHub with the new ones (including `dist/app.js`). No need to run `setup` again: new columns (*bandwidth*, *stageEnteredDate*, *origPoDate*, *poDateSlips*) and the new tabs (`History`, `Snapshots`, `SnapshotDeals`) are created automatically the next time anyone signs in.
4. **Run `installTriggers` once** (Apps Script editor: pick `installTriggers` in the function list > Run > approve the permissions, which include sending email). It schedules a snapshot every Monday ~6 am and the email digest ~8 am. Safe to run again.
5. In the app: **Settings > Digest & snapshots** (admin): enter recipient emails, tick *Send the digest every Monday morning*, Save, then *Preview digest* or *Send digest now* to test. Press *Take snapshot now* once so the trend starts today.

## Leadership insights (Needs attention - Pipeline trend - Forecast trust)
- **Needs attention** lists open deals with: expected PO date passed, management support asked in the latest weekly update, high-value (default ≥ ₹50 L TCV) with Low confidence, next-action target date passed, or no weekly update for 2+ weeks. The two thresholds are in Settings > Digest & snapshots. The red number on the menu is the count.
- **Pipeline trend** charts the weekly snapshots and shows what changed since any earlier snapshot (new, moved forward, moved back, won, lost, removed). Trend history starts from your first snapshot; it cannot be rebuilt for earlier weeks.
- **Forecast trust** uses the stage-change history the app now records (the date each deal entered its stage, and how many times its expected PO date was pushed later). Stage speed and PAM reliability need some weeks of use before they become meaningful. Existing deals start counting from the day you upgrade.
- Google free accounts can send about 100 emails per day; the digest uses one per recipient list.

## Priority accounts (top account funnel tracker)

A separate module in the sidebar: **Priority accounts** and **Identified opps**. It has its own three tabs, created automatically the first time anyone opens it: `PriorityAccounts`, `PA_Meetings`, `PA_Opps`. No existing tab, column or screen is changed.

**Upgrading**
1. Open Extensions > Apps Script, replace the code in `Code.gs` with the new file and save.
2. Deploy > Manage deployments > edit (pencil) > Version: New version > Deploy. The web app URL stays the same.
3. Upload the new front-end files (including `dist/app.js`) to GitHub. You do not need to run `setup` again.

**How it works**
- One row per account: name, logo ID, contact person, contact no, email, CSM, ZH (filled from PAM), PAM, tier A/B/C, vertical, circle, annual potential, sites, current Wi-Fi vendor, contract end, decision maker, next meeting, notes.
- Many meetings per account. Last meeting and days since last contact are worked out from the meeting log; an account with no contact for 30 days is flagged.
- Many identified opportunities per account. **Qualify and add to funnel** opens the normal opportunity form, prefilled from the account and the idea. Saving creates the opportunity (with its first Weekly progress row, as usual) and marks the idea Qualified and linked.
- An account's funnel summary shows linked opportunities plus any opportunity with the same account name.
- Deleting an account deletes its meetings and identified opportunities, not funnel opportunities. Viewers can read but not change anything.

## Proposal and dropped dates (opportunity)
Three optional date fields were added to each opportunity (Stage and timeline section, list, CSV export and import): **Proposal submission date**, **Revised proposal submission date** and **Dropped date**. "Expected proposal date" is unchanged. Upgrade: paste the new `Code.gs`, Deploy > New version, upload the front-end files. The three new columns are added to the end of the `Opportunities` tab automatically on next load; existing data is untouched.
