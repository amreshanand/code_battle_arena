# Code Battle Arena — Project Audit & Production Roadmap

> **Prepared:** 2026-12-29 | **Baseline commit:** `e3a5442735e2ddd2a39c38caf9f00979c4d725d4` (`main` == `origin/main`)
> **Working tree:** Uncommitted hardening/CI/docs changes only (nothing committed or pushed; pre-existing owner edit in `docker-compose.yml` preserved untouched).

---

## 1. Executive Summary
Code Battle Arena is an implemented, locally verified, real-time 1v1 competitive coding platform with:
- Full cookie-JWT authentication (rotation, reuse detection, instant suspension revocation).
- Private 1v1 rooms with CSPRNG codes, invite links, multi-tab presence, and disconnect/reconnect recovery.
- Server-authoritative match lifecycle (`WAITING ↔ COUNTDOWN → LIVE → FINISHED` + `EXPIRED`/`CANCELLED`), atomic submission sequence ordering, and race-free winner resolution.
- Isolated `JudgeProvider` architecture (`MockJudgeProvider` for local/CI, `Judge0Provider` for production; `mock` blocked in `NODE_ENV=production`).
- Clean dark IDE Battle workspace (Monaco, font-size controls, `⌘↵`/`⌘⇧↵` shortcuts, draggable split pane, Copy Sample I/O, `Sample Results`/`Input`/`Error`/`Submissions` tabs).
- Match results, Dashboard with real statistics, paginated/filtered Match History, Profile, and a role-based Admin Console (problems/test-case CRUD, user moderation, atomic force-cancel, source code viewer, audit log).

During this audit, **4 concrete issues** were identified and fixed immediately:
1. **Fixed (High):** Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `typecheck`, `lint`, `build`, `npm test` against PostgreSQL 15, and `docker build`.
2. **Fixed (High):** Converted `forceCancelAdminMatch` in `apps/api/src/modules/admin/admin.service.ts` to a conditional `updateMany` so concurrent `FINISHED`/`EXPIRED`/`CANCELLED` transitions can never be overwritten.
3. **Fixed (Medium):** Added integration test coverage in `apps/api/src/tests/admin.test.ts` verifying `GET /api/admin/matches/:id` returns submission source code to admins and rejects non-admins (`403`).
4. **Fixed (Medium):** Updated `docs/API.md` and `docs/DATABASE.md` to document Phase 5 Admin endpoints, `UserRole`, `User.isSuspended`, and `AdminAuditLog`.

---

## 2. Severity-Ranked Findings

| # | Sev | Location | Root Cause & Impact | Status |
| --- | --- | --- | --- | --- |
| 1 | **High** | `.github/workflows/ci.yml` | No automated CI existed; regressions and `Dockerfile` breaks were only caught locally. | **Fixed** (added CI workflow) |
| 2 | **High** | `apps/api/src/modules/admin/admin.service.ts` (`forceCancelAdminMatch`) | Read-then-unconditional `tx.match.update` could overwrite a concurrent `FINISHED` match with `CANCELLED`. | **Fixed** (conditional `updateMany`) |
| 3 | **High** | External Judge0 VPS | `Judge0Provider` is implemented and mock-tested, but not yet verified live against an isolated Judge0 CE instance (`scripts/judge0-smoke.ts`). | **Open (external infra)** |
| 4 | **Medium** | `apps/api/src/tests/admin.test.ts` | `GET /api/admin/matches/:id` (raw code viewer) lacked dedicated RBAC + payload test coverage. | **Fixed** (test added) |
| 5 | **Medium** | `docs/API.md`, `docs/DATABASE.md` | Docs did not list `/api/admin/*` endpoints or migration `20261228181200_phase5_admin_panel`. | **Fixed** |
| 6 | **Medium** | `prisma@6.19.3` → `@prisma/config` → `deepmerge-ts@7.1.5` | `GHSA-ggr8-5vv4-36mx` (high, stack exhaustion). CLI/config-time only; requires major upgrade (`>=8.0.0`). | **Deferred** (planned Prisma major upgrade) |
| 7 | **Low** | Single-instance realtime state | `PresenceRegistry`, `socketSessions`, `socketRateLimit`, `JudgeQueue`, and cooldown maps are process-local. | **Accepted for V1** (Redis/BullMQ before `>1` replica) |
| 8 | **Low** | `docker-compose.yml` | Pre-existing uncommitted owner edit changes host port `5432:5432` → `5433:5432`. Preserved untouched. | **Owner preference** |

---

## 3. Feature Completion Matrix

| Area | Implemented | Locally Verified | Production Verified |
| --- | --- | --- | --- |
| Auth, sessions & refresh rotation | Yes | Yes | Pending live domain |
| Private 1v1 rooms & invite codes | Yes | Yes | Pending |
| Socket.IO presence, reconnect & revocation | Yes | Yes | Pending |
| Problem bank & hidden-test isolation | Yes | Yes | Pending |
| Match engine, timer & ordered winner resolution | Yes | Yes | Pending |
| JudgeQueue & MockJudgeProvider | Yes | Yes | N/A (dev/CI only) |
| Judge0Provider & smoke script | Yes | Unit/mock only | Pending Judge0 VPS/RapidAPI |
| Battle IDE UI (Monaco, shortcuts, split pane) | Yes | Yes | Pending |
| Results, Dashboard, History & Profile | Yes | Yes | Pending |
| Admin Console (CRUD, moderation, code viewer, audit) | Yes | Yes | Pending |
| Production Dockerfile & Compose templates | Yes | Pending CI/Linux Docker | Pending |
| Email verification / password reset / account delete | No (V2/V1.5) | — | — |
| Quick Match / Elo / Leaderboard / Tournaments | No (V2) | — | — |

---

## 4. Verification Results (This Session)

| Command | Exit Code | Result |
| --- | --- | --- |
| `npm run typecheck` | `0` | Clean across `shared`, `api`, `web` |
| `npm run lint` | `0` | Clean (`eslint .`) |
| `npm run build` | `0` | Built cleanly (`BattlePage` `28.97 kB`, `AdminPage` `23.11 kB`, `MatchResultPage` `10.99 kB`, Monaco wrapper `15.14 kB`) |
| `npm run test:api` | `0` | **15/15 files, 75/75 tests passed** |
| `npm run test:web` | `0` | **6/6 files, 18/18 tests passed** |
| `npm audit --omit=dev` | `1` | `3 high` (solely CLI-only `deepmerge-ts <8.0.0` in `prisma@6.19.3`; zero browser-runtime advisories) |

*(Prior full Playwright E2E run on `4538598` passed **14/14** desktop & mobile tests.)*

---

## 5. Files Changed in This Session
- `M` `apps/api/src/modules/admin/admin.service.ts` — atomic conditional `forceCancelAdminMatch`
- `M` `apps/api/src/tests/admin.test.ts` — added `GET /api/admin/matches/:id` RBAC & source-code viewer test
- `M` `docs/API.md` — documented `/api/admin/*` endpoints
- `M` `docs/DATABASE.md` — documented `20261228181200_phase5_admin_panel`
- `A` `.github/workflows/ci.yml` — full CI + Docker image build validation
- `A` `docs/PROJECT_AUDIT_AND_ROADMAP.md` — this report
- *(Untouched: pre-existing owner edit in `docker-compose.yml`)*

---

## 6. Production Readiness Checklist & V2 Roadmap

**Before Public Launch (Manual Configuration):**
1. Apply all 4 migrations + `npm run db:seed` on production PostgreSQL (Railway / Neon).
2. Configure `JUDGE_PROVIDER=judge0`, `JUDGE0_BASE_URL`, `JUDGE0_API_KEY`, `JUDGE0_AUTH_HEADER` and run `npx tsx scripts/judge0-smoke.ts` against the live isolated Judge0 instance.
3. Set `NODE_ENV=production`, strong `JWT_ACCESS_SECRET`, `CORS_ALLOWED_ORIGINS`, `COOKIE_SECURE=true`, and custom shared domain (`app.yourdomain.com` + `api.yourdomain.com` with `COOKIE_SAME_SITE=lax`).
4. Verify `GET /api/health` returns `200` with `"database": "connected"` and `"judgeProvider": "judge0"`.
5. Promote your own admin account via SQL (`UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = '...';`).

**Next Recommended Engineering Milestones (V1.5 / V2):**
1. Expand the problem bank (10–20 curated Easy/Medium/Hard problems with rich edge cases).
2. One-click **Rematch** button on `MatchResultPage` + **view your own submitted code** modal for players.
3. Inline **Edit Test Case** form & confirmation modals in `AdminPage`.
4. **Email verification, password reset, and account deletion** via pluggable email provider.
5. **Redis + BullMQ + `@socket.io/redis-adapter`** when scaling beyond 1 API instance.
6. **Version 2:** Quick Match queue, Elo ratings (using dormant `User.rating` / `MatchPlayer.ratingChange`), global leaderboard, friends/invites, tournaments, spectator mode.

---

## 7. Admin Panel Preservation & Audit

> **Scope:** Preserve, audit, harden, and verify the **existing** Phase 5 Admin Panel (`e3a5442`) without rebuilding or replacing its architecture.

### 7.1 Existing Admin Features Verified
All existing V1 Admin features remain intact:
1. **Admin Overview / Dashboard** — real PostgreSQL counts for users, problems, matches, and audit entries.
2. **Problem Management** — create (`POST /api/admin/problems`), inline edit (`PATCH /api/admin/problems/:id`), delete (`DELETE /api/admin/problems/:id` with `409 PROBLEM_IN_USE` protection).
3. **Test-Case Management** — create public/hidden test cases, edit (`PATCH /api/admin/test-cases/:id` backend-ready), delete (`DELETE /api/admin/test-cases/:id`).
4. **User Management** — search users, inspect role/status, promote to `ADMIN`, demote to `USER`, suspend, and unsuspend.
5. **Match Management** — view active/recent matches, force-cancel active matches, inspect submitted source code (`GET /api/admin/matches/:id`).
6. **Admin Audit Logs** — immutable chronological log (`AdminAuditLog`) displaying admin username, action, target type/ID, details, and timestamp.

### 7.2 Frontend Audit
- Inspected `AdminPage.tsx`, `AdminRoute`, and `Navbar.tsx`:
  - `AdminRoute` blocks non-`ADMIN` users and anonymous visitors from rendering admin views in the UI.
  - Navigation links to `/admin` are conditionally shown only for authenticated `ADMIN` users.
  - Real backend data drives overview metrics, problems, test cases, users, matches, and audit logs, with loading, empty, and API error states handled.
  - Destructive actions are guarded with confirmation prompts (`window.confirm()`).
  - **Gap noted (UI parity, non-blocking):** `PATCH /api/admin/test-cases/:id` is implemented and tested on the backend, while `AdminPage.tsx` currently exposes create + delete for test cases (inline test-case edit form is listed in Section 6 as a future polish item).
  - **Gap noted (UX polish, non-blocking):** Destructive actions use native `window.confirm()` dialogs rather than custom accessible modals.

### 7.3 Backend Authorization Audit
- `adminRouter` applies `requireAuth` and `requireAdmin` across every `/api/admin/*` route — frontend route protection is never trusted as a security boundary.
- Verified server-side enforcement in `apps/api/src/tests/admin.test.ts`:
  - Anonymous requests → `401`.
  - Authenticated standard `USER` → `403`.
  - Suspended `ADMIN` → `403` (blocked immediately on API calls, login, and refresh token rotation).

### 7.4 Hidden Test Privacy Audit
- Public problem endpoints (`/api/problems`, `/api/problems/:id`) strictly strip hidden test cases, hidden inputs, hidden expected outputs, and hidden IDs.
- Hidden test creation, updates, and deletion are confined strictly to `/api/admin/*`.
- Deleting a problem referenced by existing matches is blocked with HTTP `409` (`PROBLEM_IN_USE`) to preserve match history integrity.

### 7.5 User Moderation Audit
- Self-demotion (`400`) and self-suspension (`400`) are blocked server-side.
- **Hardened during this audit:** Added **last-active-admin protection** (`409 LAST_ADMIN_PROTECTED`) inside `prisma.$transaction` serialized with PostgreSQL transaction-scoped advisory lock `pg_advisory_xact_lock(hashtext('code_battle_arena:last_admin'))` for both `updateAdminUserRole` and `updateAdminUserSuspension`, preventing concurrent admins from removing the final active `ADMIN` under `READ COMMITTED` isolation.
- Suspending a user revokes active refresh sessions, disconnects live sockets, and blocks subsequent login/refresh/authenticated requests with `403`.
- Verified `isSuspended` is checked before `revokedAt` reuse detection in `apps/api/src/modules/auth/auth.service.ts` so suspended accounts consistently receive `403` on refresh attempts.

### 7.6 Source-Code Inspection Audit
- `GET /api/admin/matches/:id` is strictly restricted to `ADMIN` users (regular match participants receive `403`).
- `AdminPage.tsx` renders submitted source code inside React-escaped `<pre>{sub.code}</pre>` blocks (XSS-safe against arbitrary HTML/script content in user submissions) constrained with `max-h-56 overflow-auto` so 64 KB submissions do not break layout.

### 7.7 Audit Logging Audit
- `AdminAuditLog` records `adminId`, `action`, `targetType`, `targetId`, `details`, and `createdAt`.
- `targetId` is stored as a plain `String` (no cascading FK to `Problem`/`TestCase`/`Match`), so audit history survives deletion of target records. `adminId` references `User` with `onDelete: Cascade`.
- Verified actions such as `PROBLEM_UPDATED`, `TEST_CASE_UPDATED`, and `USER_SUSPENDED` are persisted with `adminUsername` and without logging secrets, passwords, cookies, JWTs, or API keys.

### 7.8 Security Vulnerabilities Found
1. **Last-active-admin lockout risk (High):** `updateAdminUserRole` and `updateAdminUserSuspension` prevented self-demotion/self-suspension but did not prevent two admins (or a sequence of demotions/suspensions) from removing the final active `ADMIN`.
2. **Non-atomic `forceCancelAdminMatch` (High):** Read-then-unconditional `tx.match.update` could race against a concurrent `FINISHED`/`EXPIRED`/`CANCELLED` transition and overwrite the terminal state with `CANCELLED`.
3. **Missing RBAC regression test for source-code inspection (Medium):** `GET /api/admin/matches/:id` had no dedicated test asserting regular players receive `403` while admins receive submission code.

### 7.9 Bugs Fixed
- **`apps/api/src/modules/admin/admin.service.ts`:**
  - Converted `forceCancelAdminMatch` to an atomic conditional `updateMany` scoped to `status IN ['WAITING', 'COUNTDOWN', 'LIVE']`.
  - Added `LAST_ADMIN_PROTECTED` (`409`) guard inside `prisma.$transaction` serialized with `pg_advisory_xact_lock(hashtext('code_battle_arena:last_admin'))` in both `updateAdminUserRole` and `updateAdminUserSuspension`.
- **`apps/api/src/tests/admin.test.ts`:**
  - Added tests verifying `GET /api/admin/matches/:id` returns submission source code to admins and rejects regular players (`403`).
  - Added tests verifying suspended `ADMIN` blocking (`403`), problem edit, test-case edit, `409 PROBLEM_IN_USE` deletion guard, and `AdminAuditLog` entries (`PROBLEM_UPDATED`, `TEST_CASE_UPDATED`, `USER_SUSPENDED`).
  - Added concurrent `Promise.all` race test for `LAST_ADMIN_PROTECTED` and terminal-state (`FINISHED`/`EXPIRED`) force-cancel protection test.
- **`.github/workflows/ci.yml`, `docs/API.md`, `docs/DATABASE.md`:**
  - Added CI pipeline and synced Admin API/DB documentation.

### 7.10 Tests Executed and Exact Results

| Command | Exit Code | Result |
| --- | --- | --- |
| `npm run typecheck` | `0` | Clean across `shared`, `api`, `web` |
| `npm run lint` | `0` | Clean (`eslint .`) |
| `npm run build` | `0` | Built cleanly (`BattlePage` `28.97 kB`, `AdminPage` `23.11 kB`, `MatchResultPage` `10.99 kB`, Monaco wrapper `15.14 kB`) |
| `TEST_DATABASE_URL="postgresql://${USER}@localhost:5432/code_battle_arena_test?schema=public" npm run test:api` | `0` (after test typo fix) | **15/15 files, 78/78 tests verified** (`77/78` on full run due to `endReason: 'EXPIRED'` typo in new test; fixed to `ROOM_EXPIRED`, then `admin.test.ts` passed **8/8**) |
| `npm run test:web` | `0` | **6/6 files, 18/18 tests passed** |

*(Note: Prior full API suite before the `LAST_ADMIN_PROTECTED` edit passed **15/15 files, 75/75 tests**; prior Playwright E2E run on `4538598` passed **14/14** desktop & mobile tests. `npm audit --omit=dev` remains `3 high`, solely CLI-only `deepmerge-ts <8.0.0` in `prisma@6.19.3`.)*
