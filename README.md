# Flowstate Training

A personal, offline-first iPhone web app (PWA) for structured **training tracks**, each with a full training log. You choose a track when you first open the app. The main track is the **12-Week Squat Rebuild**, an RPE-based programme that rebuilds squat strength and confidence for Olympic weightlifting. A second track, **Hyrox Prep**, is a **placeholder** with 4 sample weeks, used to test choosing and switching tracks. More tracks can be added.

- No account, server, analytics or network calls. All data stays on the device.
- Every change saves automatically to IndexedDB. You can close the app mid-set and resume later.
- Works offline once it's installed from Safari.

> **Disclaimer.** This is a training log and general programming aid, not a medical or diagnostic tool. If hip/groin or other symptoms worsen, persist or begin affecting normal movement, stop or modify the aggravating exercise and see a qualified sports physiotherapist or healthcare professional.

---

## Contents

1. [Features](#features)
2. [Training tracks](#training-tracks)
3. [The 12-Week Squat Rebuild](#the-12-week-squat-rebuild)
4. [Running, hosting, installing, storing: four different things](#running-hosting-installing-storing-four-different-things)
5. [Commands](#commands)
6. [Deploying (GitHub Pages)](#deploying-github-pages)
7. [Installing on your iPhone](#installing-on-your-iphone)
8. [Backups and restoring](#backups-and-restoring)
9. [iOS storage limitations](#ios-storage-limitations)
10. [Architecture](#architecture)
11. [Testing](#testing)
12. [Known limitations](#known-limitations)

---

## Features

| Screen | What it does |
|---|---|
| **Dashboard** | Current week and phase, 12-segment programme progress, prominent **Start workout** button, **Resume** card for an unfinished session, the progression suggestion for the next session, session count and weekly streak, last workout, backup reminder, offline badge. |
| **Programme** | All 12 weeks grouped by phase, back/front squat labels, completed / in-progress / upcoming status. Opening a week shows its full plan: objective, warm-up, sets/reps/RPE/rest, accessories, cues and progression criteria. **Edit plan** changes the template (exercises, sets, reps, RPE targets, rest, cues, warm-up checklist, accessories). Edits autosave and affect only sessions started afterwards. **Change** (top right) opens *Training tracks* to switch track or programme. |
| **Active workout** | **A** Readiness check (readiness, sleep, hip/groin 0–10, ankle stiffness 0–10, confidence, optional knee-to-wall cm for left and right, notes). **B** Warm-up checklist. **C** Primary squat: planned values shown in grey, actual weight/reps/RPE entered per set with large tick buttons, add/remove sets, your last same-variation session shown for reference. **D** Accessories: reorder, replace, remove or add. Every deviation is recorded in a change log. **E** Review (duration, session RPE, hip/groin, ankle, confidence, technique, weight shift, unusual fatigue, notes). Also: session timer, automatic rest timer after each set (+30 s, skip, optional beep), live save status, **Finish workout** with confirmation. |
| **Progress** | Back vs front squat trends for top-set weight, volume (weight × completed reps), average RPE and reps completed. Hip/groin, confidence and ankle stiffness before vs after. Readiness. Knee-to-wall left vs right. A planned-vs-actual table. **Best logged sets** per rep count, clearly labelled as training sets, *not* tested 1RMs. Every chart has a tap readout and a table view. |
| **History** | Every session with date, variation, completion, top set and session RPE, with filters. Open any session to inspect or edit it. Edits to completed sessions are kept and timestamped as amendments. |
| **Settings** | **Training tracks** (see and switch between every track and stored programme), export a JSON backup (iOS share sheet → *Save to Files*), import with validation and preview (merge or replace), CSV export (one row per set), storage usage, persistent-storage status, install guide, profile context, rest-timer sound. **Restore default plans** and **Start a new cycle** never delete history. **Delete training history** and **Delete all data** each require typing `DELETE`. |

### Progression suggestions

When you finish a session the app runs six transparent checks:

1. Prescribed work completed
2. RPE within target range
3. Technique and confidence held
4. Hip/groin symptoms not increased (including a rising trend across sessions)
5. Readiness and fatigue normal
6. Training trend versus the previous session of the **same variation**, plus cumulative fatigue across both variations

It then suggests one of four actions, always the most conservative one any check calls for:

| Suggestion | Triggered when |
|---|---|
| **Review symptoms before progressing** | Hip/groin ≥ 4/10 after training, rose ≥ 2 points during the session, or has risen three sessions running |
| **Reduce load or volume** | Less than 80% of planned reps done, any set ≥ 1 RPE above target, technique ≤ 2/5, or confidence ≤ 2/5 |
| **Repeat the same load** | Any caution (slight RPE overshoot, small symptom rise, confidence drop, poor sleep or readiness, unusual fatigue, worse trend), or missing RPE/symptom data |
| **Progress slightly** | Everything passed |

The suggestion targets the next session of the same variation (Week N + 2). Each one shows its reasoning ("Why?"). You can **Accept**, **Modify** (record what you'll do instead) or **Dismiss** it. It never changes loads by itself, and it never derives a kg increase from completion alone.

## Training tracks

A **track** is a complete programme: its weeks, sessions, targets, progression rules and introduction. On first launch the app shows **Welcome → Choose your track → track introduction → Start**. Nothing is created until you press Start.

- **Current track:** shown under Settings → Training track, with *Restore default session plans* and *Restart this track from Week 1*. Neither deletes any logged sessions.
- **Seeing and switching programmes:** **Change** in the Programme tab's header, or Settings → Training track → **Change track · view all programmes**, opens the *Training tracks* screen. It has two lists:
  - **Tracks in this app.** Every track, marked *Active*, *Paused* or *Not started*. *Switch to this track* resumes a paused track at its latest cycle. *Start this track* begins one you haven't used.
  - **Programmes on this device.** Every programme stored in the app: each track × cycle, with its start date, weeks done, session count and last activity. *Switch to this programme* makes any of them active again, including an earlier cycle of the same track.
- **Switching only changes which programme is active.** Week templates, plan edits, sessions and suggestions are untouched. An unfinished session from another programme can still be resumed from Home. History tags sessions from other programmes with their track and cycle.
- **Your history** is tagged with the track it belongs to and is kept when you restart or switch tracks.
- **Hyrox Prep (placeholder)** (`hyrox-prep`, [src/tracks/hyroxPrep.ts](src/tracks/hyroxPrep.ts)): 4 sample weeks. Each pairs a back or front squat block (RPE 5–6, then 6–7) with Hyrox stations (wall balls, sandbag walking lunges, burpee broad jumps). The track name, description and every week's objective say it's a placeholder. When the real programme is written, replace `HYROX_WEEKS` and keep the id. Its Programme tab currently reuses the squat track's phase names and summaries (Rebuild, Develop).
- **Adding a track** (for later development): create a definition in `src/tracks/` (id, name, description, facts, "how it works", Programme-tab intro, and its week templates) and add it to `TRACKS` in [src/tracks/registry.ts](src/tracks/registry.ts). It then appears on the track picker automatically. Track ids are stored on programmes and in backups, so never rename one once it has shipped. The session logging model is currently squat-shaped (back/front squat variation, squat-specific progression checks), so a track for a very different discipline will need those parts generalised.

## The 12-Week Squat Rebuild

One dedicated session per week, about 60–75 minutes. **Odd weeks are back squat and even weeks are front squat**, six sessions of each. Load is set by **RPE only**: no percentages and no 1RM arithmetic.

| RPE | Meaning |
|---|---|
| 6 | ~4 reps in reserve |
| 7 | ~3 in reserve |
| 8 | ~2 in reserve |
| 9 | ~1 in reserve |
| 10 | Maximum effort |

| Wk | Phase | Squat | Primary sets | Rest | Accessories |
|---|---|---|---|---|---|
| 1 | Rebuild | Back | 4 × 6 @ RPE 5–6 | 2.5 min | RDL, RFE split squat, dead bug |
| 2 | Rebuild | Front | 4 × 5 @ RPE 5–6 | 2.5 min | Step-down, calf raise, Copenhagen adduction |
| 3 | Rebuild | Back | 4 × 5 @ 6, 3 s lowering | 2.5 min | RDL, split squat, Pallof press |
| 4 | Rebuild | Front | 5 × 4 @ 6, 1 s pause | 2.5 min | Step-down, seated calf, dead bug |
| 5 | Develop | Back | 5 × 5 @ 6–7 | 3 min | RDL, split squat, Copenhagen |
| 6 | Develop | Front | 5 × 4 @ 6–7 | 3 min | Step-down, calf raise, Pallof |
| 7 | Develop | Back | 1 × 4 @ 7 + 3 × 6 @ 6 | 3 min | RDL, split squat, dead bug |
| 8 | Develop | Front | 1 × 3 @ 7 + 3 × 4 @ 6–7 | 3 min | Step-down, seated calf, Copenhagen |
| 9 | Transition | Back | 1 × 3 @ 7–8 + 3 × 4 @ 7 | 3 min | RDL, split squat, Pallof |
| 10 | Transition | Front | 1 × 2 @ 7–8 + 4 × 3 @ 7 | 3 min | Step-down, calf raise, dead bug |
| 11 | Transition | Back | 1 × 2 @ 7–8 + 3 × 3 @ 7 | 3.5 min | RDL, split squat, Copenhagen |
| 12 | Transition | Front | **Review session**: optional double up to RPE 8, 2 × 3 @ 6–7 | 3 min | Calf raise, dead bug |

Every session's warm-up covers ankle dorsiflexion (knee-to-wall), calf/soleus, hip mobility (90/90, adductor rock-backs or front-rack work), a paused goblet squat focused on tripod foot and even heel pressure, and ramp-up sets. Phase 3 adds squat jumps. Each week also has an objective, coaching cues for weightlifting carry-over, and written progress/repeat/reduce criteria.

The weight shift towards the left heel is *tracked* (weight-shift rating, knee-to-wall left vs right, left/right notes on split squats) rather than attributed to ankle mobility.

## Running, hosting, installing, storing: four different things

| | What it is | Where it runs | Needed in the gym? |
|---|---|---|---|
| **1. Development server** | `npm run dev` on your Mac, for changing the code. Hot reloads, no offline support. | Your Mac only. Stops when the terminal or Mac stops. | **No.** Never rely on it. |
| **2. Hosted production app** | The built `dist/` folder published to an HTTPS static host (GitHub Pages). | GitHub's servers, always on. | Only for the **first** install and for updates. |
| **3. Installed app** | Safari → *Add to Home Screen*. The service worker caches the whole app on the phone. | Your iPhone. | It *is* the gym app, and runs fully offline. |
| **4. Your workout data** | IndexedDB inside the installed app. | Only on your iPhone. Never uploaded. | Already there. Protect it with backups. |

Your Mac can be off and the phone can be offline in the gym. The installed app opens and saves normally. It checks the host for updates only when it next has a connection.

## Commands

Requires Node.js 20+ (`brew install node`).

```bash
cd ~/code/FlowstateTraining
npm install            # once

npm run dev            # dev server at http://localhost:5173
npm run dev:phone      # same, reachable from your phone on the same Wi-Fi (no offline/SW)
npm test               # 104 unit, persistence and UI-flow tests (Vitest)
npm run typecheck      # TypeScript
npm run build          # type-check + production build into dist/
npm run preview        # serve dist/ locally (http://localhost:4173)
npm run test:smoke     # real-Chrome check of dist/: SW, offline, persistence, 375px layout
npm run icons          # regenerate icons into public/
```

## Deploying (GitHub Pages)

GitHub Pages is free, always on and HTTPS (which iOS needs for service workers). It serves the app as static files, which is all this app needs. The workflow at [.github/workflows/deploy.yml](.github/workflows/deploy.yml) runs the tests, builds with the right sub-path and publishes on every push to `main`.

One-time setup:

```bash
cd ~/code/FlowstateTraining
git init -b main
git add .
git commit -m "Flowstate Training v1.1"
# Create an empty repo named FlowstateTraining on github.com (private repos also work with Pages
# on paid plans; public is fine — the repo contains code only, never your training data).
git remote add origin https://github.com/<your-username>/FlowstateTraining.git
git push -u origin main
```

Then, on github.com, open the repo's **Settings → Pages → Build and deployment → Source: GitHub Actions**. Wait for the *Deploy to GitHub Pages* action to go green (about 1 minute). The app will be at:

```
https://<your-username>.github.io/FlowstateTraining/
```

To ship a change later, commit and push. The installed app shows **"A new version is available"** with an **Update** button. It never reloads by itself mid-workout.

*Alternative host:* any static HTTPS host works. For example, run `npm run build` and drag `dist/` onto <https://app.netlify.com/drop>. For a host at a domain root, build with the default `BASE_PATH=/`. For any other sub-path, set `BASE_PATH=/that-path/` when building.

## Installing on your iPhone

1. Open the GitHub Pages URL in **Safari** (not Chrome; iOS only installs web apps from Safari's share sheet).
2. Tap **Share** (square with an up arrow), then **Add to Home Screen**, then **Add**.
3. Open **Flowstate** from the Home Screen icon. It runs full-screen without Safari's toolbars.
4. Complete onboarding. The app caches itself; a brief "Ready to work offline" message appears the first time.
5. Optional check: switch on Aeroplane Mode and open the app. It should load and save normally.

Data entered in Safari *before* installing isn't visible in the Home Screen app, because iOS keeps them separate. Install first, then train from the icon.

## Backups and restoring

**Make a backup** (do this every few sessions; the dashboard reminds you):
Settings → **Export backup (JSON)** → share sheet → **Save to Files** → iCloud Drive (for example a `Training` folder). The file is named like `flowstate-backup-2026-10-26-1910.json` and contains everything: programme, edits, sessions, suggestions and settings.

**Restore** (new phone, data lost, or reinstall):
1. Install the app (above). On the onboarding screen, tick **I understand**, then tap **Restore from a backup instead**. If the app is already set up, use Settings → **Choose backup file…**
2. Pick the `.json` file from Files.
3. The app validates the whole file first (format, version, every value's range, internal references) and shows a summary: session count, date range, export date. Nothing has changed at this point.
4. Choose:
   - **Merge into current data.** Adds sessions you don't have and updates any that are newer in the backup. Never deletes anything. Use this in almost all cases.
   - **Replace all current data.** Wipes the app and loads the backup. Requires typing `REPLACE`, and offers to export the current data first.

**CSV export** (Settings → *Export history (CSV)*) writes one row per set, for spreadsheets. It's for analysis only; restore from the JSON backup.

## iOS storage limitations

- iOS can delete a web app's stored data, for example when storage is low, or (under Safari's tracking-prevention rules) when a site hasn't been used for a while. Home Screen web apps are treated more generously than Safari tabs, but **no guarantee exists**. The app requests persistent storage and shows whether it was granted (Settings → Storage).
- Deleting the Home Screen icon, or clearing Safari *website data*, deletes the app's data.
- Private Browsing can't save data. The app shows an error if storage is unavailable.
- **Regular JSON backups in iCloud Drive/Files are the real safeguard.** Recovery is always: install → restore backup → continue.

## Architecture

```
FlowstateTraining/
├── index.html                  # iOS meta tags, inline boot screen
├── vite.config.ts              # Vite + PWA plugin (manifest, Workbox SW) + Vitest config
├── public/                     # icons (generated), favicon
├── scripts/
│   ├── generate-icons.mjs      # dependency-free PNG icon generator
│   └── smoke-test.mjs          # real-Chrome production smoke test
├── .github/workflows/deploy.yml
└── src/
    ├── main.tsx, App.tsx       # entry, routing switch, tab bar
    ├── domain/                 # pure logic — no React, no storage
    │   ├── schema.ts           # Zod data model = single source of truth for types + validation
    │   ├── limits.ts           # numeric limits (weight 0–500 kg / 0.25, reps 0–50, RPE 1–10 / 0.5…)
    │   ├── validation.ts       # input parsing: empty → null (never 0), comma decimals, steps
    │   ├── calculations.ts     # volume, top set, adherence, logged PRs, streak, week status
    │   ├── progression.ts      # suggestion engine (six checks → action + reasons)
    │   └── ids.ts              # stable UUIDs, ISO timestamps
    ├── tracks/                 # training tracks: types, registry, squat track, stable ids
    ├── programme/
    │   ├── library.ts          # warm-up, primary and accessory exercise definitions
    │   ├── defaultProgramme.ts # the 12-week plan as data
    │   └── build.ts            # templates → stored weeks; week → session snapshot
    ├── db/
    │   ├── database.ts         # Dexie (IndexedDB) schema + migration policy
    │   ├── repository.ts       # all reads/writes, transactional
    │   ├── backup.ts           # JSON export/validate/import (merge|replace), CSV
    │   └── errors.ts           # user-facing storage error messages
    ├── state/
    │   ├── autosave.ts         # debounced, serialised, retrying save queue
    │   ├── useAutosave.ts      # React binding; flushes on app hide/unmount
    │   ├── data.ts             # live queries (dexie-react-hooks)
    │   ├── router.ts           # hash router
    │   ├── files.ts            # share-sheet / download, file reading
    │   └── storage.ts          # persistence, quota, standalone detection
    ├── components/             # inputs, ratings, dialogs, save indicator, charts, suggestion card
    ├── screens/                # Onboarding, Dashboard, Programme, Week, Workout, History, Progress, Settings, Tracks
    ├── pwa/UpdatePrompt.tsx    # service-worker registration + "update available"
    └── test/                   # setup, fixtures, end-to-end UI workflow test
```

### Data model

**Naming and compatibility.** The app was renamed from *Squat Tracker* to *Flowstate Training* in v1.1. The on-device database name (`squat-tracker`) and the backup format id (`squat-tracker-backup`) were deliberately kept, so existing data and every backup exported so far keep working. Schema v2 adds `trackId` to programmes. Existing installs are upgraded automatically on first open, and v1 backups import with the squat track assigned.

IndexedDB tables: `programmes`, `weeks` (template per programme week), `sessions` (workout records), `suggestions`, `settings` (`app` + `profile`).

- **Stable IDs everywhere.** Programmes, weeks, template exercises, planned sets, sessions, session exercises, set records, modifications and suggestions all have UUIDs. Nothing relies on array positions or names.
- **Templates are separate from records.** A session copies its week's plan when it starts, so editing or resetting templates never rewrites history. The test suite checks this.
- **`null` means not recorded.** Empty inputs are never stored as 0.
- **Every write is validated** against the Zod schema, the same schema used for backup import. Invalid data is refused with a readable message rather than stored.
- **Timestamps** are ISO-8601 UTC: `createdAt`, `updatedAt`, `completedAt`, `amendedAt[]`, set `completedAt`, modification `at`, suggestion `decidedAt`.
- **No duplicates.** `startOrResumeSession` runs inside a transaction, so a week has at most one session even with double taps (tested with concurrent calls). Re-completing a session doesn't duplicate its suggestion.
- **Migrations.** Dexie `version(n).upgrade()` blocks (policy documented in `db/database.ts`). Backups carry `formatVersion` and `schemaVersion`. Files from newer app versions are rejected with an "update the app" message, and `migrateBackup` is where older formats will be upgraded.

### Autosave and reliability

The workout screen edits a local copy, so the UI responds instantly. A save queue writes the latest state about 0.4 s after the last change, never runs two writes at once, and flushes immediately when iOS hides the app (`visibilitychange`/`pagehide`) or you leave the screen. On failure it keeps your entries on screen, shows **Not saved** with a reason (for example "Storage is full…") and a **Retry** button, and retries automatically. The header indicator always shows *Saving… / Saved Xs ago / Not saved*.

### Decisions made

- **GitHub Pages** for hosting: free, HTTPS, no server, deploys from a push.
- **Hash routing**, so deep links and offline reloads work on any static host without rewrite rules.
- **Zod** for one model, used both for types and for runtime validation.
- **Hand-built SVG charts** instead of a chart library. They're small, work offline, and use gold = back squat (solid line, round points) and silver = front squat (dashed line, square points), so they stay distinguishable without colour.
- **Service worker update is prompt-based**, never automatic, so the app doesn't reload mid-set.
- **Weight entry convenience:** ticking a set adopts the planned reps and the previous set's weight (both visible in grey beforehand). RPE is never auto-filled.

## Testing

`npm test` runs 104 tests in Vitest with jsdom and a real IndexedDB implementation (fake-indexeddb):

| File | Covers |
|---|---|
| `domain/validation.test.ts` | Empty ≠ 0, ranges and steps for weight/reps/RPE/ratings, comma decimals, malformed input, schema rejection |
| `domain/calculations.test.ts` | Volume, top set, average RPE, planned-vs-actual, logged PRs, week status, weekly streak |
| `domain/progression.test.ts` | Every action path, same-variation comparison, symptom trend, cumulative fatigue, missing data, no-% guidance |
| `programme/programme.test.ts` | 12 weeks, odd/even alternation, phase RPE ceilings, no percentages, 60–75 min, warm-up coverage, accessory rotation, snapshot isolation; Hyrox placeholder builds 4 valid RPE-only weeks with its own track id |
| `db/repository.test.ts` | Idempotent seeding, no duplicate sessions (concurrent), exact restore, invalid-data refusal, completion + suggestion, amendments, template edits not touching history, reset/new cycle/delete history, switching programmes (only active flags change, exactly one active, unknown/unavailable rejected) |
| `db/backup.test.ts` | Export → wipe → import round-trip, rejection of bad/foreign/newer/inconsistent files, merge never deletes, newer-wins merge, replace, CSV escaping |
| `state/autosave.test.ts` | Debounce, serialisation, flush, error + retry, latest-wins |
| `test/tracks.test.tsx` | Through the real UI with the Hyrox placeholder track: list tracks and programmes, start another track, unfinished session kept and resumable, History track labels, switch back, opening from the Programme header |
| `test/workflow.test.tsx` | Through the real UI: onboarding → start → log sets → close and reopen → resume → finish → suggestion → history → amend; navigating all 12 weeks |

`npm run test:smoke` checks the production build in real Chrome at iPhone size: manifest, service worker control, onboarding, set logging and autosave, data surviving a reload, **opening and logging offline**, the Training tracks screen (opened from the Programme header and Settings; restart → two cycles listed → switch back to cycle 1; start Hyrox Prep → its 4-week programme → switch back to the squat track), no horizontal overflow at 375 px, and no page errors. It has also been run against the GitHub Pages-style sub-path build (`BASE_PATH=/FlowstateTraining/`).

## Known limitations

- **Not yet tested on a physical iPhone.** Verification was done in jsdom and in desktop Chrome emulating an iPhone screen. Safari-specific behaviour still needs checking on your phone: Add to Home Screen, the share-sheet backup export, persistent-storage grants, and the rest-timer beep (silent mode mutes it).
- **Rest timer** runs while the app is open. iOS suspends web apps in the background, so there's no notification when rest ends with the phone locked. The countdown is timestamp-based, so it's correct when you return.
- **One session per programme week.** To repeat a block, use *Start a new cycle* (history is kept) or edit the upcoming week's template.
- **Single device, no sync.** Move between devices with backup and restore.
- **Session RPE** is entered in whole numbers on the review screen (set RPE accepts half steps).
- Charts plot sessions in order (W1, W2…) rather than on a calendar time axis.
- The app is about 170 KB gzipped (mostly React and Zod), cached once for offline use.
