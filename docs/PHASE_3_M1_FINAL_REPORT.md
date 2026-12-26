# Code Battle Arena — Phase 3 Milestone M1 Final Report

> **Date:** 2026-12-27  
> **Baseline Checkpoint:** `f2d4bf346736619ceb8cbfb7aaf76af473746db3` (`main`, uncommitted working tree)  
> **Scope Completed:** **Milestone M1 Only** (Problem Bank & Match Lifecycle)  
> **M2–M5 Status:** **Untouched** (no battle engine timer/start, no judge providers, no Monaco editor, no result screen)

---

## 1. What Was Implemented

- **Additive Prisma Migration (`20261226190918_phase3_battle_engine`):**
  - `Match.finalizingAt DateTime?`
  - `Submission.clientRequestId String? @db.VarChar(64)` with `@@unique([matchId, userId, clientRequestId])`
  - `Submission.judgeAttempts Int @default(0)`
  - `Submission.dispatchedAt DateTime?`
  - Zero resets, zero destructive changes; applied cleanly to both `code_battle_arena_dev` and `code_battle_arena_test`.
- **Idempotent Problem Bank (`prisma/seed.ts`):**
  - 4 original stdin/stdout problems with Python 3 & C++17 starter code, verified via two consecutive seed runs on dev DB and one on test DB:
    - `balanced-brackets-check` (`EASY`) — 3 public samples, 5 hidden cases
    - `sum-of-even-squares` (`EASY`) — 2 public samples, 5 hidden cases
    - `longest-unique-window` (`MEDIUM`) — 2 public samples, 6 hidden cases
    - `minimum-meeting-rooms` (`MEDIUM`) — 2 public samples, 6 hidden cases
- **Shared Contracts (`packages/shared`):**
  - Added `problemSlugParamSchema` in `packages/shared/src/schemas/problem.schema.ts`.
  - Added `ProblemExampleDTO`, `PublicTestCaseDTO`, `ProblemSummaryDTO`, `PublicProblemDTO`, `ProblemsListResponse`, `ProblemDetailResponse` in `types.ts`.
  - Extended `RoomStateDTO` in `events.ts` with `problemId`, `countdownEndsAt`, `startedAt`, `endsAt`, `finishedAt`, `winnerId`.
- **Environment Config (`apps/api/src/config/env.ts`):**
  - `MATCH_COUNTDOWN_SECONDS` (default `5`, range `1–30`).
  - `MATCH_DURATION_MINUTES` (default `15`, range `1–180`).
- **Problems API (`apps/api/src/modules/problems/`):**
  - `GET /api/problems` (auth required) — summary metadata list, zero test cases.
  - `GET /api/problems/:slug` (auth required, Zod-validated slug) — full statement, starter code, examples, and **public** sample cases only (`where: { isHidden: false }`, explicit `select` omitting `id` and `isHidden`).
- **Match Lifecycle (`apps/api/src/modules/matches/matches.service.ts`):**
  - Under `SELECT ... FROM "Match" WHERE id = $1 FOR UPDATE`:
    - `WAITING → COUNTDOWN` automatically selects a random seeded problem and sets `countdownEndsAt = now + MATCH_COUNTDOWN_SECONDS` when 2 eligible players are both ready.
    - `COUNTDOWN → WAITING` reverts when a player un-readies or leaves while `countdownEndsAt > now`, clearing `countdownEndsAt` and `problemId` (and promoting host if the host left).
    - Rejects ready/unready (`409 ROOM_INVALID_STATE`) and leave (`409 ROOM_NOT_LEAVABLE`) once `countdownEndsAt <= now`.
    - Returns `503 NO_PROBLEMS_AVAILABLE` if no seeded problems exist.

---

## 2. Files Created & Modified

**Created:**
- `prisma/migrations/20261226190918_phase3_battle_engine/migration.sql`
- `prisma/seed.ts`
- `packages/shared/src/schemas/problem.schema.ts`
- `apps/api/src/modules/problems/problems.service.ts`
- `apps/api/src/modules/problems/problems.controller.ts`
- `apps/api/src/modules/problems/problems.routes.ts`
- `apps/api/src/tests/problems.test.ts`
- `apps/api/src/tests/lifecycle.test.ts`
- `docs/PHASE_3_M1_FINAL_REPORT.md`

**Modified:**
- `package.json` (`db:seed` script & Prisma seed config)
- `prisma/schema.prisma` (additive M1–M3 fields)
- `packages/shared/src/{types.ts,events.ts,index.ts}`
- `apps/api/src/config/env.ts`
- `apps/api/src/app.ts` (mounted `/api/problems`)
- `apps/api/src/modules/matches/matches.service.ts`
- `apps/api/src/tests/rooms.test.ts` (strengthened both-ready/leave assertions for `COUNTDOWN` / `WAITING` revert)
- `apps/web/src/test/rooms.test.tsx` (added new nullable `RoomStateDTO` fields to test fixture)

---

## 3. Security Considerations

- **Hidden test isolation:** Prisma queries filter `where: { isHidden: false }` with explicit `select` omitting `id` and `isHidden`. Verified in `problems.test.ts` that hidden IDs, inputs, and outputs are never returned.
- **No problem peeking/re-rolling:** Reverting `COUNTDOWN → WAITING` clears `problemId` and `countdownEndsAt`.
- **Auth & validation:** Both `/api/problems` routes require verified cookie JWT (`requireAuth`) and Zod parameter validation.
- **Concurrency:** `FOR UPDATE` row locking prevents duplicate countdown starts or lost unready/leave reverts.

---

## 4. Exact Verification Results

| Command | Exit | Result |
| --- | --- | --- |
| `npm run db:seed` (Run 1, dev) | `0` | `Seeded 4 problems idempotently.` |
| `npm run db:seed` (Run 2, dev) | `0` | `Seeded 4 problems idempotently.` (row counts verified unchanged) |
| `npm run db:seed` (test DB) | `0` | `Seeded 4 problems idempotently.` |
| `npm run test:api` | `0` | **PASS** — **6/6 files, 37/37 tests** (`rooms` 11, `sockets.hardening` 5, `auth` 10, `auth.audit` 4, `problems` 4, `lifecycle` 3) |
| `npm run test:web` | `0` | **PASS** — **2/2 files, 8/8 tests** (`auth` 4, `rooms` 4) |
| `npx prisma migrate status` | `0` | **PASS** — 3 migrations found; `Database schema is up to date!` (`code_battle_arena_dev`) |
| `npm run typecheck` | `0` | **PASS** — `shared`, `api`, `web` strict TS clean |
| `npm run lint` | `0` | **PASS** — 0 errors, 0 warnings |
| `npm run build` | `0` | **PASS** — web bundle `392.69 kB` (gzip `119.46 kB`) |

---

## 5. Known Limitations & Next Gate

- `package.json#prisma` prints a harmless Prisma 6 deprecation notice pointing to `prisma.config.ts` in Prisma 7.
- Socket `match:countdown` / `match:start` events, the 15-minute `LIVE` timer, `COUNTDOWN → LIVE` scheduler, `JudgeProvider`, Monaco editor, and Result screen are intentionally **not** implemented yet (M2–M5).
- Nothing was staged, committed, or pushed. Waiting for approval before starting **Milestone M2 (Battle State & Real-Time Synchronization)**.
