# Full Feature Test and Fix Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development, plus superpowers:systematic-debugging for every failure and superpowers:test-driven-development for every fix. Steps use `- [ ]`.

**Goal:** Run the app on `http://localhost:9003`, exercise every feature, fix every defect at its root cause, and re-verify.

**Architecture:** Parallel agents do work that is safe to parallelise (code audit, HTTP tests with separate cookie jars). One browser driver does the Chrome tests one role at a time, because all tabs share one cookie jar. Fixes are made after triage, by one writer per file.

**Spec:** the user request of 2026-11-27; feature list in `README.md`; formulas in `METHODOLOGY.md`.

## Baseline (2026-11-27)

- Branch `feature/phase-1b-data-trust`; Node 24.16.0; `.env` has every key the app reads.
- `npm run typecheck` and `npm run lint`: clean. `npm test`: 16 files, 86 tests passed.
- Not yet run: dev server, production build, Playwright, any live integration.

## Global Constraints

- Work on a new branch `fix/full-feature-pass` from the current branch. One commit per fix. No push or PR without asking.
- Fix defects only. No new features, redesigns or dependency upgrades.
- Never print, log or commit values from `.env`.
- Supabase is the real project in `.env`: create only `qa-*@example.com` accounts, never edit or delete other rows, apply no migration without asking.
- AI and Earth Engine calls use real quota: one happy path and the failure cases per feature, no load testing. Stay under 15 calls per minute per action.
- Leave `.venv/` and `digest.txt` alone.

## Review Focus

- AI provider quota or failure: a clear message, never invented numbers.
- No imagery (ocean, polar night, narrow or future date range): a clear message, not zeros or a hang.
- Expired or tampered session, disabled user, demoted admin: access is refused on pages, APIs and server actions.
- One user must never see another user's history, jobs or profile.
- Coordinates `0,0`, `±90/±180`, comma decimals, malformed or huge CSV: validated, no crash.

## Phase 0: Start and preflight

- [ ] Create the branch. Run `npm run dev`; `/` returns 200.
- [ ] Run `npm run build` (stop dev first, since both write `.next`) and `npm run test:e2e`.
- [ ] Read-only check that tables from migrations 0001-0007 exist.
- [ ] One minimal live call each: Gemini, Groq, HuggingFace, Earth Engine, Open-Meteo, NASA POWER, SoilGrids, Nominatim. Record working / failing.
- [ ] Confirm the Chrome extension is connected.
- [ ] Register `qa-viewer`, `qa-viewer2`, `qa-admin` with random passwords kept in the scratchpad. Promote `qa-admin` (approval 1).

## Phase 1: Parallel testing (report only, no edits)

Each agent returns: ID, feature, steps, expected, actual, evidence, suspected `file:line`, severity.

- [ ] **Agent A, auth and security (HTTP):** register, login, logout, me, onboarding, profile, email, password; middleware redirects and `?next=`; all `/api/admin/*` as anonymous, viewer and admin; cross-user access; server actions without a session.
- [ ] **Agent B, satellite pipeline:** `compute-metrics`, job queue, change analysis, land cover, thumbnails, timelapse; 3 sources × point and polygon; results checked against `METHODOLOGY.md`.
- [ ] **Agent C, AI and data (flows):** weather, satellite pass, crop plan, irrigation, soil moisture, yield, risk, scenario, crop suggestion and advice, insights, report, chatbot, speech, coordinate suggestion, geocoding; provider fallback; fabricated or hard-coded values.
- [ ] **Agent D, code audit:** admin, settings, preferences, history, 13 locale files (missing or untranslated keys), dead controls, README drift.

## Phase 2: Chrome verification (one driver, in order)

Every row also checks for console errors and failed network requests.

| ID | Area | Checks |
| :-- | :-- | :-- |
| P1 | Landing, header, footer, 404 | links, mobile menu, contact sheet, theme, language |
| P2 | Register, login, logout | validation, wrong password, redirects |
| P3 | Onboarding | each step, back and next, persistence after reload |
| P4 | Settings | account, email, password, farm profile, notifications, theme |
| D1 | Input panel | coordinates, name search, AI suggestion, radius, polygon draw and clear, source, dates, CSV upload, history |
| D2 | Compute | progress, summary cards, change insight, land cover, errors |
| D3 | GIS view | layers, compare slider, CSV, GeoJSON and raster-summary exports |
| D4 | Charts and metrics | time series, ground-truth comparison, sorting, per-metric insight, CSV, report, timelapse |
| D5 | Weather and passes | cards, forecast, refresh |
| R1 | `/predict` and its dashboard tab | all 8 tools |
| C1 | `/crop-advisor` and its dashboard tab | suggest, advanced advice, speech |
| H1 | Chatbot (landing and dashboard) | text, location context, history, audio, voice input where permitted |
| A1 | Admin | overview, users (filter, page, edit, export), user detail, analyses, activity, analytics, settings |
| X1 | Cross-cutting | 13 languages, dark mode, 390 px width, keyboard use |

## Phase 3: Triage and fix

- [ ] Merge and deduplicate findings into `docs/qa/2026-11-27-findings.md`.
- [ ] Order: P0 broken or security, P1 wrong data, P2 UX, P3 cosmetic. Fix all of them; report anything blocked.
- [ ] Per fix: reproduce, find the root cause, add a failing test in `src/test/` where testable (otherwise record the Chrome reproduction), fix, rerun, commit.
- [ ] Parallel fix agents only for groups that share no files.

## Phase 4: Regression and report

- [ ] `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` all pass.
- [ ] Repeat every failed Chrome row, plus a full smoke pass: register, compute, predict, crop advisor, chatbot, admin. Record a GIF.
- [ ] Final review of the branch diff.
- [ ] Report each ID as pass, fixed, blocked or not testable, with the reason. Leave the server running. List the `qa-*` accounts for removal (approval 1).

## Decisions needed before starting

1. **Test data:** permission to create the three `qa-*` accounts in your Supabase, set one to `admin`, and delete only those three and their rows afterwards.
2. **Known non-working features.** Recommended handling:

| Item | Now | Recommendation |
| :-- | :-- | :-- |
| Contact form | shows "submitted" but sends and stores nothing | say it is not connected, or store messages (needs a new table) |
| Admin settings | Save shows a toast, persists nothing | label as not yet available |
| Historical baseline | simulated values fed to AI text | remove from the AI context |
| `analyst` role | behaves like `viewer` | leave, document |
| R² / regression line | not implemented | leave, it is a new feature |
