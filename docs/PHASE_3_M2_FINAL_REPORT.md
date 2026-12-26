# Code Battle Arena — Phase 3 Milestone M2 Final Report

> **Date:** 2026-12-27  
> **Baseline Checkpoint:** `11d502e68f944cc0d30d0be05508ba07839379fa` (`main`, uncommitted working tree)  
> **Scope Completed:** **Milestone M2 Only** (Battle State & Real-Time Synchronization)  
> **M3–M5 Status:** **Untouched** (no Judge0, no `MockJudgeProvider`, no Run/Submit APIs, no Monaco editor, no submission-based winner resolution)  
> **Git:** Nothing committed or pushed.

---

## 1. What Was Implemented

- **Server-Authoritative Match Engine (`apps/api/src/services/match-engine/matchEngine.ts`):**
  - `startMatchIfCountdownElapsed(matchId, now)` — atomically transitions `COUNTDOWN → LIVE` using `FOR UPDATE` row lock + conditional `updateMany({ where: { id, status: 'COUNTDOWN' } })`, preserving `problemId`, setting `startedAt = countdownEndsAt`, `endsAt = startedAt + MATCH_DURATION_MINUTES * 60_000`, and emitting `match:start` + initial `match:timer` **exactly once**.
  - `finalizeExpiredMatchIfDue(matchId, now)` — atomically transitions `LIVE → FINISHED` once `endsAt <= now`, comparing `MatchPlayer.bestPassed` (`TIMEOUT_PROGRESS` vs `TIMEOUT_DRAW`), emitting `match:end` **exactly once**.
  - `finalizeDisconnectForfeitIfDue(matchId, now)` — atomically transitions `LIVE → FINISHED` with `DISCONNECT_FORFEIT` when exactly one player exceeds `MATCH_DISCONNECT_GRACE_SECONDS` (default `60s`) while the opponent stays connected (falls back to `TIMEOUT_PROGRESS` / `TIMEOUT_DRAW` if both exceed grace).
  - `computeRemainingMs(endsAt, now)` and `broadcastLiveTimers(now)` — server-authoritative drift-free timer calculation and heartbeat emitter.
  - `reconcileMatches(now)` — safe, idempotent recovery executed on server boot (`server.ts`) and every `1s` via an unref'd background lifecycle tick with an in-flight overlap guard (no Redis/BullMQ needed for single-instance V1).
- **Socket.IO Events & Emitters (`packages/shared/src/events.ts`, `apps/api/src/sockets/emitters.ts`, `socketServer.ts`):**
  - Added typed events: `match:countdown`, `match:start`, `match:timer`, `match:progress`, `match:end`.
  - Extended `RoomPlayerDTO` with `bestPassed` and `bestTotal`.
  - `matches.controller.ts` emits `match:countdown` when `POST /api/matches/:id/ready` transitions `WAITING → COUNTDOWN`.
  - `socketServer.ts` eagerly reconciles overdue `COUNTDOWN` matches on `room:subscribe` / `match:reconnect` and broadcasts `match:timer` every `MATCH_TIMER_HEARTBEAT_SECONDS` (default `15s`).
  - Expanded `updatePlayerConnection` in `matches.service.ts` to cover `status IN ('WAITING', 'COUNTDOWN', 'LIVE')` while still protecting terminal rooms (`EXPIRED`, `CANCELLED`, `FINISHED`).
- **Frontend Waiting Room Sync & Bug Fixes (`apps/web/src/pages/WaitingRoomPage.tsx`):**
  - Subscribed to `match:countdown`, `match:start`, `match:timer`, and `match:end`.
  - Fixed `COUNTDOWN` and `LIVE` rendering (previously treated any non-`WAITING` status as closed).
  - Fixed mobile `390×844` horizontal overflow on long usernames in `PlayerSlotCard` (`min-w-0 break-all` + `flex-wrap`).
  - Fixed React StrictMode `room:unsubscribe` / `room:subscribe` unmount race that caused transient self-disconnect badges in desktop E2E.
- **Env Config (`apps/api/src/config/env.ts`):**
  - `MATCH_DISCONNECT_GRACE_SECONDS` (default `60`, range `1–600`).
  - `MATCH_TIMER_HEARTBEAT_SECONDS` (default `15`, range `1–60`).

---

## 2. Database Changes

- **No schema changes or new migrations required.** All required columns (`countdownEndsAt`, `startedAt`, `endsAt`, `finalizingAt`, `finishedAt`, `winnerId`, `endReason`, `bestPassed`, `bestTotal`, `connectionStatus`, `disconnectedAt`) already existed from migrations `20261225184132_init`, `20261225190810_nullable_match_problem`, and `20261226190918_phase3_battle_engine`.

---

## 3. Files Created & Modified

**Created:**
- `apps/api/src/services/match-engine/matchEngine.ts`
- `apps/api/src/tests/matchEngine.test.ts`
- `docs/PHASE_3_M2_FINAL_REPORT.md`

**Modified:**
- `packages/shared/src/events.ts`
- `apps/api/src/config/env.ts`
- `apps/api/src/sockets/emitters.ts`
- `apps/api/src/sockets/socketServer.ts`
- `apps/api/src/modules/matches/matches.service.ts`
- `apps/api/src/modules/matches/matches.controller.ts`
- `apps/api/src/server.ts`
- `apps/web/src/pages/WaitingRoomPage.tsx`
- `apps/web/src/test/rooms.test.tsx`
- `docs/PHASE_3_IMPLEMENTATION_PLAN.md`
- `docs/OPENCODE_PROJECT_HANDOFF.md`

---

## 4. Exact Verification Results

| Command | Exit | Result |
| --- | --- | --- |
| `npm run typecheck` | `0` | **PASS** — `shared`, `api`, `web` strict TS clean |
| `npm run lint` | `0` | **PASS** — 0 errors, 0 warnings |
| `npm run build` | `0` | **PASS** — web bundle `394.13 kB` (gzip `119.93 kB`) |
| `npm run test:api` | `0` | **PASS** — **7/7 files, 43/43 tests** (includes `matchEngine.test.ts` 6/6) |
| `npm run test:web` | `0` | **PASS** — **2/2 files, 8/8 tests** |
| `npx playwright test --config=e2e/playwright.config.ts` | `0` | **PASS** — **8/8 passed** (`12.9s`, desktop & mobile) |
| `npx prisma migrate status` | `0` | **PASS** — 3 migrations found; `Database schema is up to date!` |

---

## 5. Known Limitations & Next Gate

- Single-instance V1 background tick (`1s` `setInterval`); multi-instance horizontal scaling requires a shared lock/queue (Redis/BullMQ, deferred).
- M2 timeout resolution compares `MatchPlayer.bestPassed` only; submission judging and the post-`endsAt` drain grace (`FINALIZATION_GRACE_MS = 30s`) arrive in **M3**.
- Nothing was committed or pushed to GitHub. Waiting for approval before committing M2 or starting **Milestone M3 (Submission & Judge Engine)**.
