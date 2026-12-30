# Dan's Fitness — Training Dashboard

A mobile-first, installable Progressive Web App (PWA) built from the 12-week hybrid strength & conditioning workbook (`Hybrid_Training_12_Weeks.xlsx`). Preserves every formula, pyramid weight progression rule, Garmin rolling average, treadmill test check, and chart—wrapped in a dark athletic cockpit built for quick gym logging.

The [Alpine design guide](docs/alpine/README.md) documents the proposed mist blue and slate theme with desktop and mobile references.

## Live App

- **GitHub Pages**: https://danielbsimpson.github.io/fitness-tracker-dashboard/

## Install on Your Phone

- **iPhone / iPad (Safari)**: Open the live URL, tap **Share**, then **Add to Home Screen**.
- **Android (Chrome)**: Open the live URL, tap the menu (**⋮**), then **Install app** or **Add to Home screen**.

Once installed, the app works offline at the gym and saves all workout logs locally in your browser.

## Backup & Transfer

Open **More → Backup and export** to:
- **Export Excel (`.xlsx`)**: Download a 10-sheet workbook: the original template's sheets plus the 4-phase roadmap.
- **Export / Import JSON Backup**: Move or back up your exact logs between phone and laptop.
- **Preview Sample Data**: Safely inspect all charts with five weeks (W0–W4) of demo data without overwriting your logs.

## Moving the Plan Around

- **Break Day** (Today): pushes that workout and the rest of the week back a day. Saturday and Sunday absorb the first two; after that the last workout is dropped and counts as missed. It is unavailable once that workout or a later one that week is done.
- **Vacation week** (Today → Workout options): adds a week off plus a warm-up return week before the selected week, and moves every later date back two weeks.

Both can be undone from Today.

## Local Development

```bash
npm install
npm test
npm run dev
npm run build
```

For the workout and Program browser checks, run `npx playwright install chromium` once and then `npm run test:browser`. To use an installed copy of Chrome, set `BROWSER_CHANNEL=chrome` instead of installing Chromium. The checks use isolated browser storage and start a local server on port 5193.
