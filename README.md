# Locality Civic Portal

**Working name — Harshith can rename it.**

A website (not an app) for one locality to raise civic problems, track them
transparently, and get them fixed — with an AI assistant that helps officials
prioritise and assign work.

Problems covered: potholes, street lights, drainage, unfinished construction,
water, and other local issues. Demo locality: **Yelahanka New Town, Bengaluru**.

Built from the locked Final Plan (`../files/Locality-Civic-Portal-Final-Plan.md`,
26 Nov 2026).

## What is built (MVP)

- **Dual login** — Admin (Officer, Contractor) and Residents (Resident, Social
  Worker). Role-based access: contractors see only their assigned works,
  officers see everything, social workers verify/update, residents raise/verify.
  Officer / contractor / social worker accounts need **approval** (ID proof)
  before they get those powers — try the pending account on the login page.
- **Sign up / Create account** (`/signup`) — anyone can create an account as
  Resident, Social Worker, or Contractor. Residents are approved immediately
  and can sign in and raise a complaint right away. Social workers and
  contractors are created **pending**: they cannot sign in with role powers
  until an officer approves them on the Officer Dashboard → Account Approvals
  (their request appears there, with the ID proof they gave). Officer
  accounts are **never** created by public sign-up — only by the portal
  admin. Sign-up works in live mode (Firebase Auth + `users/{uid}` profile,
  plus a `contractors/{id}` record for contractors) and in demo mode
  (saved in the browser's localStorage).
- **Resident home** — locality details + feed of ongoing works (start/end date,
  affected road, alternate route), Raise Complaint (category, title,
  description, location, geo-tagged photo via browser geolocation + file
  upload), **"Me too / I'm also affected"** button.
- **AI priority scoring — rule-based and transparent, not a black box:**
  Severity 40%, People Affected 30%, Pre-requirements ready 15%,
  Contractor free 15%, plus an ageing bonus (+1/day, max +10). The score and
  its factor breakdown are shown on every request. SLA deadlines by severity
  (Critical 3d, High 7d, Medium 14d, Low 30d) with auto-escalation on breach.
- **Duplicate handling** — same category + location within ~100 m (haversine)
  + similar text. Duplicates are merged, not deleted: "N similar reports
  merged" is shown, and the merged count feeds People Affected.
- **Officer dashboard** — AI-analysed ordered request list, contractor list
  with trade type (Road, Electrical, Drainage, Water, Construction) and
  Free / no. of assigned works, progress of ongoing works, assign work with
  deadline + prerequisites, threaded messages to contractors per work, list
  of works submitted as completed + verifications saying "not completed",
  account approvals.
- **Contractor dashboard** — assigned works only, accept / reject (reject
  **must** include a reason), update progress (Started / In Progress / % /
  Submitted as Completed with after-photo). On reject, the AI auto-suggests
  the next free contractor of the **same trade**.
- **Verification + rework loop** — contractor submits completed →
  social worker verifies first with a geo-tagged check → original resident
  gets **48h to confirm/dispute** (countdown shown, auto-close if no
  response) → if not done, the AI notifies the officer and, on the officer's
  instruction, puts the request back in the queue as rework with priority
  re-calculated.
- **Public timeline per complaint** — Raised → AI Checked/Merged → Assigned →
  In Progress → Submitted → Verified → Closed, or Rework → Re-assigned.

## Tech

Next.js 14 (App Router) + TypeScript + Tailwind CSS, Firebase Auth +
Firestore via the Firebase web SDK — configured **only** through
env vars (`NEXT_PUBLIC_FIREBASE_*`). No real secrets are in this repo.
Firebase Storage is intentionally **not** used (it now requires a Blaze
billing account) — photos stay file-name references until Phase 2.

## How to run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
npm run typecheck  # tsc --noEmit
```

## Demo accounts (demo mode)

| Role | Email | Password |
|---|---|---|
| Officer | officer@demo.local | officer123 |
| Contractor (Road) | ravi.road@demo.local | contractor123 |
| Contractor (Drainage) | suresh.drain@demo.local | contractor123 |
| Social Worker | lakshmi@demo.local | social123 |
| Resident | resident@demo.local | resident123 |
| Pending approval (locked) | anil.pending@demo.local | pending123 |

Demo walkthrough: sign in as Resident → raise a complaint (capture location,
upload a photo) → sign in as Officer → see it in the AI-ordered queue and
assign it → sign in as Contractor → accept and update progress, submit as
completed → sign in as Social Worker (Resident Home → verify) → sign in as
Resident to confirm within 48h. Try CMP-1004 on the home page to see a
completed rework loop, and CMP-1003 to see a submission awaiting verification.

In live mode these same emails/passwords are the seeded Firebase Auth
accounts (created by `npm run seed:firestore`) — the table does not change.

## Sign up — who can create an account, who needs approval

- **Resident** — sign up on `/signup` (name, email, password, locality) →
  approved immediately → sign in and raise a complaint right away.
- **Social Worker / Contractor** — sign up on `/signup` (same fields, plus
  ID proof / reason — required — and trade + phone for contractors) →
  account is created **pending**. Signing in while pending shows the
  pending-approval message, exactly like the seeded `anil.pending@demo.local`
  account. Their request appears in the Officer Dashboard → Account
  Approvals, and an officer Approves or Rejects it. On approval they can
  sign in with the same email and password.
- **Officer** — no public sign-up. Officer accounts are created by the
  portal admin only (the seeded officer account comes from
  `npm run seed:firestore`). The sign-up page says this plainly.

In live mode the rules in `firestore.rules` allow a new user to create
their own `users/{uid}` profile, their own pending `approvals` request
(email must match their Auth email, status must be `pending`), and — for
contractors — their own `contractors/{id}` record (`id` is `c-` + their
Auth uid). Re-publish `firestore.rules` after pulling this change,
or live sign-up will be denied. In demo mode sign-ups are saved in
localStorage like the rest of the demo data.

## Demo / seed vs real

- **No Firebase config present → demo mode.** Seed data for Yelahanka New
  Town is used, and changes are saved in the browser (localStorage) so flows
  can be tried end-to-end offline. A banner says DEMO MODE.
- **Firebase configured → live mode.** Real Firebase Auth sign-in, and
  Firestore collections (`complaints`, `contractors`, `workAlerts`,
  `approvals`, `users`, plus `complaints/{id}/meToo/{uid}`) read live with
  `onSnapshot`, so two browsers / two roles see the same data. Priority
  scoring is still computed client-side from that data (rule-based, in
  `lib/priority.ts`). Notifications stay local/in-memory in both modes.
  Photos are file-name references in both modes — real upload needs
  Firebase Storage (Blaze billing), which is Phase 2.

## Go live

Harshith's project `locality-civic-portal` (asia-south1) is already set
up: Email/Password Auth + Firestore (production mode) enabled, Storage
deliberately skipped, web app registered, `firestore.rules` published.

1. **`.env.local` (done on Harshith's laptop)** — copy `.env.example` to
   `.env.local` and fill in the web app config from Firebase → Project
   settings → Your apps → Config. Never commit it, never share it.
   If the values are wrong, fix them in `.env.local` — the two lines
   that most often break while pasting are `MESSAGING_SENDER_ID`
   (just the digits shown in Firebase, no extra characters or quotes
   in the middle) and `APP_ID` (one line, `1:<sender-id>:web:<hex>`).
2. **Publish the rules** — Firebase console → Firestore Database → Rules →
   paste `firestore.rules` → Publish. Re-publish it after any change to
   that file.
3. **Seed Firestore once** — in the `code` folder:
   ```bash
   npm run seed:firestore
   ```
   This creates the 6 Auth users + their `users/{uid}` profiles, then
   seeds contractors, workAlerts, approvals (as the officer) and the 6
   complaints (as the resident). It uses only the client SDK and reads
   `.env.local` — no service account, no keys in the repo. Run it ONCE:
   re-running it resets the seeded data to its original state.
4. **Restart the app** — stop `npm run dev` (Ctrl+C) and start it again:
   ```bash
   npm run dev        # http://localhost:3000
   ```
5. **Sign in with the seeded live accounts** — same emails/passwords as
   the demo table below (e.g. Officer `officer@demo.local` / `officer123`,
   Resident `resident@demo.local` / `resident123`). The pending account
   `anil.pending@demo.local` / `pending123` stays locked until an officer
   approves it in the Officer Dashboard.
6. **How to tell live vs demo** — in live mode the amber DEMO MODE banner
   is gone, and data you create in the app appears in the Firebase
   console → Firestore Database → Data (collections `complaints`,
   `contractors`, `workAlerts`, `approvals`, `users`). In demo mode the
   banner is shown and everything lives in the browser's localStorage.

If live mode shows an error banner at the top of the page, read it first:
it usually means the seed script has not been run yet, the rules were
not published, or `.env.local` has a broken line (see step 1).

## How to add Firebase config (from scratch)

1. Create a project at https://console.firebase.google.com
2. Enable Authentication (Email/Password) and Firestore (production mode).
   Skip Storage — it now requires a Blaze billing account.
3. Copy `.env.example` to `.env.local` and fill in the web app config.
4. Publish `firestore.rules`, run `npm run seed:firestore` once,
   restart `npm run dev`.
5. Never commit `.env.local`, `google-services.json`, or any service-account
   key — `.gitignore` already excludes `.env*`, `*.pem`, `*.key`, and
   service-account files.

## MVP vs Phase 2

MVP (this build): everything above, with rule-based AI scoring, plus live
Firebase Auth + Firestore wiring (demo mode kept as a fallback).
Phase 2 (not built): real photo upload via Firebase Storage (needs Blaze),
full LLM photo before/after comparison, map view with heatmap, Kannada /
local-language UI, SMS notifications, officer analytics export, contractor
ratings leaderboard.

## v2 — Locality feeds (Dec 2026, not yet deployed)

- 13 Bengaluru localities by Assembly constituency in `lib/localities.ts` (centre + radius, no fake ward polygons).
- Sign-up: locality dropdown + "Use my live location" (GPS → nearest locality in range, else nearest labelled as such). Feed follows the locality stored at sign-up; "Refresh my location" on the feed asks GPS again and only switches after the user confirms.
- Public home (/) now has About/how-it-works, Contractors (trade, allotted localities, assigned/rating/completed), Officials (allotted localities, tasks in progress) and ongoing works grouped by locality. No demo login credentials on any public page.
- Map: Leaflet + OSM tiles, client-only (`next/dynamic ssr:false`), locality range circle + complaint markers + user marker/accuracy circle. Lazy — behind a "Show locality map" button.
- `/profile` (all roles): edit name / phone / locality; request a role change (resident → social worker / contractor). Officer approves it in Officer Dashboard → Account Approvals (role-change requests are badged ROLE CHANGE); approval flips the user's role and creates a contractor record if needed. Officer role can never be requested.
- Rules change (re-publish `firestore.rules`): users may update their OWN name / phone / locality / localityId / localitySource only — role/approved/contractorId are not self-updatable. Role-change approvals need no new rule (the existing own-email pending-approval clause covers them).
- After overwriting + pushing, re-run `npm run seed:firestore` once in live mode to add the new multi-locality seed data (12 complaints, 6 alerts, 8 contractors) — it resets seeded data to the v2 set. Do NOT re-run it after real users have signed up.

## Project layout

```
app/                  Next.js App Router pages (/, /login, /signup, /resident, /officer, /contractor, /complaint/[id], /profile)
components/           TopBar, ScoreBreakdown, ComplaintCard + Timeline, LocalityBar, LocalityMap (Leaflet, client-only)
lib/types.ts          Roles, trades, categories, complaint/contractor/alert shapes
lib/priority.ts       Rule-based AI scoring, haversine duplicate rule, SLA, next-contractor suggest
lib/firebase.ts       Firebase init from env vars only (null in demo mode; no Storage)
lib/live.ts           Live Firestore helpers (transactions, onSnapshot, meToo, assign/reject)
lib/seed.ts           Bengaluru demo localities, users, contractors, complaints, alerts
lib/localities.ts     v2: 13 Bengaluru localities by Assembly constituency (centre + radiusKm), haversine GPS resolution
lib/geolocation.ts    v2: one-shot browser Geolocation (10s timeout, high accuracy)
firestore.indexes.json v2: composite indexes for localityId-filtered queries (only needed once a server-side locality query is added)
lib/store.tsx         Store — demo (localStorage) or live (Firestore + Auth), same UI/data model
scripts/seed-firestore.mjs   One-time seed: Auth users + profiles + Firestore seed data (reads .env.local)
firestore.rules       Live-mode rules — re-publish after any change
```
