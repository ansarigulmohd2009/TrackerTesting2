# Managed Wi-Fi Pipeline Tracker
Vanilla HTML5/ES-modules front end (no build step) + Google Apps Script back end. See **SETUP.md**.

```
index.html          app entry
css/app.css         styles (light + dark)
config.js        Back paste your Apps Script URL here
dist/app.js         Back bundled app (what index.html loads; works from file:// and GitHub Pages)
js/*.js             readable source modules (rebuild: npm install && npm run build)
js/main.js          shell, routing, login
js/model.js         fields, derived columns (ARC, TCV, RAG, FY ...)
js/analytics.js     all dashboard calculations
js/api.js, demo.js  server client / in-browser demo backend
js/views/*.js       dashboards, opportunities, weekly, settings, CSV import
backend/Code.gs     Apps Script (paste into the Sheet)
vendor/chart.umd.js Chart.js 4.4.1 (MIT)
```

## Three looks
Pick a look with the Plain / Modern / Dark buttons in the top bar (also on the sign-in page). The choice is remembered in the browser.
- **Plain** (default): flat white and grey, grid-line tables, text-only buttons.
- **Modern**: the original dark sidebar with icons and soft cards.
- **Dark**: near-black dashboard with rounded cards, tinted KPI tiles and quiet tables. It stays dark whatever the light/dark button says.

Styles: `css/app.css` (modern), `css/plain.css`, `css/dusk.css` (dark). Plain and Dark are scoped overrides, so Modern is untouched.

## Priority accounts
Separate module (sidebar group "Priority accounts"): `js/pa.js`, `js/views/priority.js`, `js/demo-pa.js` (demo data) and the "PRIORITY ACCOUNTS" block in `backend/Code.gs`. It reads opportunities but never changes the existing analytics. See SETUP.md for upgrade steps.
