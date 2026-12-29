# Garmin Biometric Sync — Implementation Plan

> **Status:** Planned — Implementation Reference
> **Last Updated:** 2026-12-29
> **Scope:** Automated & manual import of daily Garmin biometrics (`RHR`, `HRV`, `VO2`, `Sleep h`, `Wt lb`) via **Intervals.icu**

---

## 1. Architecture Overview

### Goal
Eliminate manual daily entry of Garmin biometrics in **Track → Garmin Daily** (`src/views/TrackView.tsx`) while leaving workouts, set logs, treadmill tests, notes, and subjective fatigue (`Fatg`, 1–5) completely untouched and manually controlled.

### Why Intervals.icu Is the Chosen Bridge
- **Garmin Connect limitations:** Garmin offers no free consumer REST API and no single unified native CSV export (Weight and RHR are separate CSV downloads; Sleep, HRV, and VO2 max require a slow bulk privacy export ZIP of JSON files).
- **Apple Health gap:** Garmin Connect syncs RHR, Sleep, Weight, and VO2 max to Apple Health, but notably omits overnight HRV.
- **Intervals.icu advantages:** Uses Garmin's **official** OAuth partner sync (stable, free account), receives RHR, HRV, Sleep, Weight, and VO2 max automatically, and exposes both:
  1. A clean **Wellness CSV export** (no auth/server needed; works offline and on GitHub Pages).
  2. A simple **REST Wellness API** (ideal for hands-free daily syncing into Cloud Firestore).

### Data Flow

```mermaid
flowchart LR
  Watch["Garmin Watch"] --> GC["Garmin Connect"]
  GC -->|"Official OAuth sync"| ICU["Intervals.icu"]

  ICU -->|"Phase 1: Export wellness.csv"| CSV["Track → Garmin Daily → Import CSV"]
  CSV --> Merge["mergeGarminDaily()"]
  Merge --> Local["localStorage (+ auto Firestore sync if signed in)"]

  ICU -->|"Phase 2: REST API (Basic Auth)"| GHA["Daily GitHub Action\nscripts/sync-intervals-garmin.mjs"]
  GHA -->|"Admin SDK transaction"| FS["Firestore\nusers/{uid}/workbooks/hybrid12"]
  FS -->|"subscribeCloudWorkbook()"| App["Live Web App / PWA"]
```

- **Phase 1 (Offline & Cloud — GitHub Pages + Firebase Hosting):** Download `wellness.csv` from Intervals.icu and drop it into **Track → Garmin Daily**. Works identically whether using local-only GitHub Pages or cloud-synced Firebase Hosting.
- **Phase 2 (Hands-Free Daily — Firebase Hosting only):** A scheduled GitHub Action fetches recent wellness JSON from the Intervals.icu API every morning and transactionally merges only `garminDaily` biometric fields into Firestore. The next time the app opens, `subscribeCloudWorkbook` (`src/firebase/sync.ts`) pulls the update automatically.

---

## 2. Metric Mapping, Unit Conversions & Merge Rules

### Field Mapping (`Intervals.icu` → `GarminDailyInput` in `src/engine/types.ts`)

| Intervals.icu JSON / CSV Field | Source Unit / Format | App Field (`GarminDailyInput`) | Conversion / Rule |
| :--- | :--- | :--- | :--- |
| `id` (JSON) / `date` or `id` (CSV) | `YYYY-MM-DD` | `dayIndex` (map key) | UTC day delta from `state.assumptions.week1Monday`, strictly bounded to `[FIRST_DAY_INDEX (-7), lastDayIndex(getTimeline(state.assumptions))]` |
| `restingHR` | bpm (number) | `rhr` | `Math.round(val)` (finite & `> 0`) |
| `hrv` | ms, rMSSD (number) | `hrv` | `Math.round(val)` (matches integer input placeholder in `TrackView.tsx`; finite & `> 0`) |
| `vo2max` | ml/kg/min (number) | `vo2` | `Math.round(val * 10) / 10` (sparse—Garmin only updates on qualifying activities) |
| `sleepSecs` | seconds (integer) | `sleepH` | `Math.round((sleepSecs / 3600) * 10) / 10` |
| `weight` | **kg** (Intervals.icu always stores metric kg internally) | `bodyWtLb` | `Math.round(weightKg * 2.2046226218 * 10) / 10` |
| `fatigue` | 1–4 subjective scale (1 = fresh, 4 = exhausted) | `fatigue` | **Not auto-synced** — Garmin has no native 1–5 fatigue metric; always preserve manual user input |
| *(none)* | — | `notes` | **Not auto-synced** — always preserve manual user input |

### Non-Destructive Merge Rules
1. **Valid numbers only:** Only apply finite values `> 0`. Blank, `null`, `NaN`, `0`, or negative incoming values never overwrite an existing number.
2. **Preserve manual & non-Garmin data:** Always retain `fatigue`, `notes`, and every other top-level `TrainingState` slice (`assumptions`, `exerciseConfigs`, `sessionLogs`, `setLogs`, `exerciseNotes`, `treadmillTests`).
3. **Explicit merge modes:**
   - **`fill-empty` (safe default for manual CSV imports):** Populate a field only when the existing entry is `null` or missing.
   - **`overwrite-biometrics` (default for daily auto-sync):** Update `rhr`, `hrv`, `vo2`, `sleepH`, and `bodyWtLb` whenever the incoming value is valid and non-null (useful when Garmin refines morning sleep/RHR), while still preserving `fatigue` and `notes`.
4. **Idempotency:** Re-importing the same CSV or re-running the daily sync when no values changed must produce zero state changes and skip Firestore writes.

---

## 3. Codebase Constraints & Guardrails

> [!IMPORTANT]
> Read these constraints before writing any import or sync code. Violating them can break client-side cloud sync or expose private health data in a public repo.

- **Firestore 280-entry cap (`firestore.rules`):** Client writes are validated with `isBoundedMap(state.garminDaily, 280)`. Incoming rows **must** be filtered to `[FIRST_DAY_INDEX, lastDayIndex(timeline)]` (91 days for W0–W12, plus 14 days per vacation week). Never import years of unfiltered history into `garminDaily`.
- **Dynamic timeline end with vacation weeks (`src/engine/schedule.ts`):** Always compute the upper bound using `lastDayIndex(getTimeline(state.assumptions))`. Do **not** hardcode `83`.
- **Exact Firestore document schema (`firestore.rules`, `src/firebase/sync.ts`):**
  - Document path: `users/{uid}/workbooks/hybrid12`
  - Top-level keys (exact): `{ version: 1, updatedAt, state }`
  - `state` keys (exact): `version`, `assumptions`, `exerciseConfigs`, `sessionLogs`, `setLogs`, `exerciseNotes`, `garminDaily`, `treadmillTests`
  - Values must never contain `undefined`, `NaN`, or `Infinity` (use `null`, matching `stripUndefinedDeep` in `src/firebase/sync.ts`).
  - Even though the Firebase Admin SDK bypasses Security Rules, writing an invalid shape or `> 280` keys would cause every subsequent browser `setDoc` write to be rejected.
- **Browser CORS:** Direct browser `fetch()` calls to `https://intervals.icu/api/v1/...` are blocked by CORS in static SPAs. Phase 1 avoids CORS via local CSV file upload; Phase 2 fetches server-side in GitHub Actions.
- **Public repository Actions log privacy:** Because this repository is public, GitHub Actions logs are publicly readable. `scripts/sync-intervals-garmin.mjs` **must never** log API keys, Firebase UIDs, raw JSON responses, or personal health values (weight, RHR, HRV, sleep, VO2, notes). Log only aggregate counts, e.g. `Sync complete: 4 days updated, 0 skipped, dryRun=false`.

---

## 4. Phased Roadmap

| Phase | Deliverable | Where It Runs | Effort |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Connect Garmin Connect to Intervals.icu and verify wellness data | External web setup | ~10 min |
| **Phase 1** | Pure CSV parser/merge engine (`src/engine/garminImport.ts`), unit tests, and **Import CSV** UI in **Track → Garmin Daily** | GitHub Pages & Firebase Hosting (offline-safe) | Small PR |
| **Phase 2** | Node 22 sync script (`scripts/sync-intervals-garmin.mjs`) + daily GitHub Action (`.github/workflows/sync-garmin.yml`) writing to Firestore | Firebase Hosting (hands-free daily sync) | Small PR |
| **Phase 3** | Optional polish (diff preview, native Garmin CSV support, Workload Identity Federation) | Either | As needed |

---

## 5. Phase 0: One-Time Intervals.icu & Garmin Setup

- [ ] **1. Create a free account** at [intervals.icu](https://intervals.icu).
- [ ] **2. Connect Garmin Connect:** Go to **Settings → Connections → Garmin Connect → Authorize**. Enable wellness sync (resting HR, HRV, sleep, weight, VO2 max) and trigger historical backfill.
- [ ] **3. Confirm data arrives:** Wait for the initial sync to finish, then open **Calendar → Wellness** and verify that recent rows show `restingHR`, `hrv`, sleep duration, weight, and VO2 max (if Garmin has logged a qualifying activity).
- [ ] **4. Test CSV export:** Open **Calendar → Options → Wellness → Download CSV**. Inspect the first line in a text editor and confirm column headers include `date` (or `id`), `restingHR`, `hrv`, `sleepSecs`, `weight`, and `vo2max`.
- [ ] **5. *(Phase 2 only)* Copy personal API key:** Go to **Settings → Developer Settings → API Key** and save it temporarily in your password manager (never commit it to the repo or `.env` files).

---

## 6. Phase 1: Core Engine & In-App CSV Import

> **Tip:** Before saving any downloaded `wellness.csv` samples or test credentials in the repo folder, consider adding `wellness*.csv` and `*service-account*.json` to `.gitignore`.

### Step 1.1 — Create `src/engine/garminImport.ts`
Add a pure, zero-dependency module containing:

- **Types:**
  - `ExternalWellnessRow`:
    ```ts
    export interface ExternalWellnessRow {
      dateIso: string; // YYYY-MM-DD
      rhr: number | null;
      hrv: number | null;
      vo2: number | null;
      sleepH: number | null;
      bodyWtLb: number | null;
    }
    ```
  - `GarminMergeMode = 'fill-empty' | 'overwrite-biometrics'`
  - `GarminImportSummary`:
    ```ts
    export interface GarminImportSummary {
      rowsParsed: number;
      daysUpdated: number;
      fieldsUpdated: number;
      skippedOutOfRange: number;
      skippedInvalidDate: number;
    }
    ```
  - `GarminImportResult`: `{ nextState: TrainingState; summary: GarminImportSummary }`
- **Functions:**
  - `parseIntervalsWellnessCsv(csvText: string): ExternalWellnessRow[]`
    - Strip optional UTF-8 BOM (`\uFEFF`), handle CRLF (`\r\n`) and LF (`\n`), and parse quoted CSV fields safely (no extra npm dependency required).
    - Match column headers case-insensitively: `date` or `id`, `restingHR`, `hrv`, `vo2max`, `sleepSecs`, `weight`.
    - Validate `YYYY-MM-DD` dates with `parseUtcDate` from `src/engine/calculations.ts`.
    - Convert `sleepSecs` → `sleepH` and `weight` (kg) → `bodyWtLb` using the rounding rules in Section 2; discard non-finite or `<= 0` numbers as `null`.
  - `dateIsoToDayIndex(week1Monday: string, dateIso: string): number | null`
    - Compute `(parseUtcDate(dateIso) - parseUtcDate(week1Monday)) / 86_400_000` using `parseUtcDate` from `src/engine/calculations.ts` and confirm the result is an integer.
  - `mergeGarminDaily(state: TrainingState, rows: ExternalWellnessRow[], options?: { mode?: GarminMergeMode }): GarminImportResult`
    - Compute bounds from `FIRST_DAY_INDEX` and `lastDayIndex(getTimeline(state.assumptions))` (`src/engine/schedule.ts`).
    - Default `mode` to `'fill-empty'`.
    - Preserve existing `fatigue`, `notes`, and non-null fields (in `fill-empty` mode).
    - Return `{ nextState: state, summary }` unchanged if `daysUpdated === 0` (reference equality makes idempotency easy to test and avoids unnecessary saves/uploads).

### Step 1.2 — Add unit tests in `src/engine/__tests__/garminImport.test.ts`
Cover at minimum:
- Unit conversions: `weight` kg → `bodyWtLb` (1 decimal) and `sleepSecs` → `sleepH` (1 decimal).
- Both `date` and `id` header names (case-insensitive).
- UTF-8 BOM, CRLF line endings, and quoted CSV values (e.g. notes containing commas).
- Filtering dates before `FIRST_DAY_INDEX` (`-7`) or after `lastDayIndex(timeline)`.
- Respecting `assumptions.vacationWeeks` (extended timeline accepts later dates).
- Preserving manual `fatigue` and `notes` in **both** merge modes.
- `fill-empty` keeps existing biometric values while filling `null` fields; `overwrite-biometrics` updates only incoming non-null biometric fields.
- Ignoring blank, `0`, negative, and `NaN` cells (never wiping existing values).
- Re-importing identical data returns `daysUpdated: 0` and unchanged state reference.

### Step 1.3 — Wire handler in `src/App.tsx`
- Add `handleImportGarminCsv` (accepting `(csvText: string, mode: GarminMergeMode): GarminImportSummary`) that parses with `parseIntervalsWellnessCsv` and applies `mergeGarminDaily` to `state`.
- No extra persistence code is needed: existing `saveTrainingState` and `useCloudSync` effects automatically persist to `localStorage` and push to Firestore when signed in.
- Pass `onImportGarminCsv` down to `<TrackView />`.

### Step 1.4 — Add CSV import UI in `src/views/TrackView.tsx`
Inside the `subTab === 'garmin'` section (alongside the week filter row above the table):
- Add an **Import CSV** button triggering a hidden `<input type="file" accept=".csv,text/csv" />` (mirroring the JSON import pattern in `src/views/MoreView.tsx`).
- Add a compact merge-mode selector:
  - `Fill blanks only` (`fill-empty`, default)
  - `Update Garmin metrics` (`overwrite-biometrics`)
- Show a dismissible inline feedback banner with `GarminImportSummary` (e.g., `Updated 14 days (52 values) · 120 rows outside W0–W12 skipped`) or a clear parse error message.
- Reset the `<input>` value after reading so the user can re-upload the same filename later.

### Step 1.5 — Verify Phase 1
1. Run `npm test`.
2. Run `npm run build` (and `npm run build:firebase` if using Firebase mode).
3. Start `npm run dev`, open **Track → Garmin Daily**, and upload a real `wellness.csv` exported from Intervals.icu.
4. Confirm:
   - `RHR`, `HRV`, `VO2`, `Sleep h`, and `Wt lb` populate on the correct dates.
   - Trailing `RHR 7d` / `28d`, `HRV 7d` / `28d`, `Slp 7d` / `28d`, and `VO2 7d` columns recalculate.
   - Charts in `src/components/TelemetryPanel.tsx` reflect the imported data.
   - Existing `Fatg` and `Notes` entries remain unchanged.
   - Re-uploading the same file in `fill-empty` mode reports `0` updated days.

---

## 7. Phase 2: Hands-Free Daily Sync (Intervals.icu → GitHub Actions → Firestore)

> **Prerequisite:** You must be signed in to **Firebase Cloud Sync** on the Firebase-hosted app at least once so that the Firestore document `users/{uid}/workbooks/hybrid12` already exists.

### Step 2.1 — Provision a least-privilege service account & locate your UID
1. Open **Firebase Console → Authentication → Users** and copy your account's **User UID** (keep it private; do not paste into repo files).
2. Open **Google Cloud Console → IAM & Admin → Service Accounts**.
3. Create a dedicated service account named `garmin-wellness-sync`.
4. Grant it **only** the `Cloud Datastore User` role (`roles/datastore.user`) — minimal scope for reading/updating Firestore documents.
5. Create a JSON key for that service account, copy its full contents for Step 2.2, and **immediately delete the downloaded JSON file** from disk.

### Step 2.2 — Add GitHub Actions Secrets
Go to **Repository → Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret Name | Value |
| :--- | :--- |
| `INTERVALS_API_KEY` | Personal API key from Intervals.icu (**Settings → Developer Settings**) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full JSON content of the `garmin-wellness-sync` key |
| `FIREBASE_USER_UID` | `<YOUR_FIREBASE_UID>` from Firebase Auth Users |

### Step 2.3 — Create `scripts/sync-intervals-garmin.mjs`
Write a Node 22 ESM script (matching the style of `scripts/generate-icons.mjs`). Keep `firebase-admin` strictly out of `src/` so Vite never bundles server code.

**Required behavior:**
1. Parse env vars and CLI args:
   - Required: `INTERVALS_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_USER_UID`.
   - Optional: `SYNC_MODE` (`'overwrite-biometrics'` default, or `'fill-empty'`), `--dry-run` flag.
2. Initialize `firebase-admin/app` (`cert(JSON.parse(serviceAccountJson))`) and `firebase-admin/firestore`.
3. Run inside `db.runTransaction(async (tx) => { ... })`:
   - Read `users/${uid}/workbooks/hybrid12`. If missing, exit cleanly with a message instructing the user to sign in once via the app.
   - Read `data.state.assumptions.week1Monday` and `data.state.assumptions.vacationWeeks`.
   - Derive `[startOffset, endOffset]` matching `src/engine/schedule.ts`:
     - `FIRST_DAY_INDEX = -7`
     - `totalWeeks = 13 + 2 * (Array.isArray(vacationWeeks) ? vacationWeeks.length : 0)`
     - `lastOffset = FIRST_DAY_INDEX + totalWeeks * 7 - 1`
     - Query range: `oldest = startIso`, `newest = min(endIso, todayUtc + 1 day)` (1-day buffer handles local timezone rollover).
   - Fetch Intervals.icu JSON:
     ```js
     const auth = Buffer.from(`API_KEY:${apiKey}`).toString('base64');
     const url = `https://intervals.icu/api/v1/athlete/0/wellness?oldest=${oldest}&newest=${newest}`;
     const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
     ```
   - Map each row (`id`, `restingHR`, `hrv`, `vo2max`, `sleepSecs`, `weight`) using the exact conversion and merge rules from Section 2.
   - Guardrail checks before writing:
     - Every key is an integer string within `[FIRST_DAY_INDEX, lastOffset]`.
     - Total key count in merged `garminDaily` is `<= 280` (matching `firestore.rules`).
     - No `undefined`, `NaN`, or `Infinity` values exist anywhere in the merged map (use `null`).
     - Preserve existing `fatigue` and `notes` on every day.
   - If `daysUpdated === 0` or `--dry-run` is set, skip `tx.update(...)`.
   - Otherwise update **only** the `garminDaily` slice and timestamp:
     ```js
     tx.update(docRef, {
       'state.garminDaily': mergedGarminDaily,
       updatedAt: Date.now(),
     });
     ```
4. Print **only aggregate counts** to stdout (never print UIDs, API keys, URLs with user data, or biometric values):
   ```text
   Sync complete (mode=overwrite-biometrics, dryRun=false): fetched=21, updatedDays=3, updatedFields=11, skippedOutOfRange=0
   ```

### Step 2.4 — Add `.github/workflows/sync-garmin.yml`
Reference workflow YAML:

```yaml
name: Sync Garmin Wellness

on:
  schedule:
    # 13:00 UTC (~8:00 AM EST / 9:00 AM EDT) after morning watch sync
    - cron: '0 13 * * *'
  workflow_dispatch:
    inputs:
      dry_run:
        description: 'Log counts without writing to Firestore'
        type: boolean
        default: false
      mode:
        description: 'Merge mode for existing Garmin fields'
        type: choice
        options:
          - overwrite-biometrics
          - fill-empty
        default: overwrite-biometrics

permissions:
  contents: read

concurrency:
  group: garmin-wellness-sync
  cancel-in-progress: false

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install firebase-admin
        run: npm install --no-save firebase-admin

      - name: Run wellness sync
        env:
          INTERVALS_API_KEY: ${{ secrets.INTERVALS_API_KEY }}
          FIREBASE_SERVICE_ACCOUNT_JSON: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_JSON }}
          FIREBASE_USER_UID: ${{ secrets.FIREBASE_USER_UID }}
          SYNC_MODE: ${{ github.event.inputs.mode || 'overwrite-biometrics' }}
        run: |
          if [ "${{ github.event.inputs.dry_run }}" = "true" ]; then
            node scripts/sync-intervals-garmin.mjs --dry-run
          else
            node scripts/sync-intervals-garmin.mjs
          fi
```

### Step 2.5 — Verify Phase 2
1. Open **GitHub → Actions → Sync Garmin Wellness → Run workflow** with `dry_run: true`.
2. Inspect the workflow log:
   - Confirm aggregate counts look accurate (`fetched`, `updatedDays`, `updatedFields`).
   - Confirm **zero** secrets, UIDs, or personal biometric values appear anywhere in the log.
3. Re-run with `dry_run: false`.
4. Open the Firebase-hosted app on phone/laptop:
   - Confirm **Track → Garmin Daily** updates live (or on reload) via `subscribeCloudWorkbook` (`src/firebase/sync.ts`).
   - Confirm workouts, set logs, `Fatg`, and `Notes` are untouched.
   - Make a manual edit in the browser to confirm client-side Firestore writes still pass `firestore.rules`.

---

## 8. Phase 3: Optional Future Enhancements

- **CSV diff preview modal:** Show which days/fields will change before committing a manual CSV upload.
- **Native Garmin Connect CSV parsers:** Add fallback parsers for Garmin's standalone **Weight CSV** and **Reports → Heart Rate CSV** alongside Intervals.icu CSV.
- **Optional fatigue mapping:** If you ever track subjective fatigue inside Intervals.icu, add an opt-in checkbox with explicit scale conversion (Intervals.icu `1–4` → app `1–5`).
- **Keyless auth hardening:** Replace `FIREBASE_SERVICE_ACCOUNT_JSON` with Google Cloud **Workload Identity Federation** so no long-lived service account key exists in GitHub Secrets.
- **Private execution:** If you prefer even workflow run timestamps to stay private, move the scheduled sync to a private repository or a scheduled Cloud Run job.
