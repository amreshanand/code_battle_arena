# Code Battle Arena — Phase 3 Implementation Plan (Competitive Battle Engine)

> **Status:** All Phase 3 milestones complete — M1 (`11d502e`), M2 (`3028c43`), M3 (`2e5f315`), M4 & M5 (implemented & verified, uncommitted; see `docs/PHASE_3_M5_FINAL_REPORT.md`)  
> **Baseline Checkpoint:** `f2d4bf346736619ceb8cbfb7aaf76af473746db3` (`main`, ahead of `origin/main` `eb4d2c8` by 1 local commit)  
> **Scope:** Version 1 Core Competitive 1v1 Battle Engine (No Version 2 features)

---

## 1. Current Architecture Audit (Verified Against Source Code)

- **Repository state:** Clean working tree on `main` at `f2d4bf3`. No uncommitted changes.
- **Monorepo (`npm workspaces`):**
  - `packages/shared` — Zod v4 schemas (`auth.schema.ts`, `room.schema.ts`), enums (`Difficulty`, `Language`, `MatchStatus`, `EndReason`, `ConnectionStatus`, `Verdict`), API envelope & auth DTO types, typed Socket.IO events (`events.ts`).
  - `apps/api` — Express 4 + TypeScript strict + Prisma 6 + PostgreSQL 15 + Socket.IO 4.8 (`app.ts` factory, `server.ts` bootstrap with startup stale-waiting-room reconciliation & graceful shutdown).
  - `apps/web` — React 18 + Vite 5 + Tailwind CSS 3 + React Router 7 + TanStack Query 5 + Zustand 5 + Socket.IO Client 4.8.
- **Database migrations (applied to `code_battle_arena_dev` & `code_battle_arena_test`):**
  1. `20261225184132_init` — Full V1 schema (`User`, `Problem`, `TestCase`, `Match`, `MatchPlayer`, `Submission`, `RefreshSession`). Dormant V2 columns (`User.rating`, `MatchPlayer.ratingChange`) exist with defaults.
  2. `20261225190810_nullable_match_problem` — Makes `Match.problemId` nullable so `WAITING` rooms can exist before problem selection.
- **Key architectural gap verified in code:**
  - `Problem`, `TestCase`, and `Submission` tables **already exist** in Prisma, and `Match` already has `problemId`, `nextSubmissionSeq`, `countdownEndsAt`, `startedAt`, `endsAt`, `finishedAt`, `winnerId`, and `endReason`.
  - No `problems` module, `prisma/seed.ts`, `services/judge/`, `services/match-engine/`, battle screen, Monaco Editor, or result screen exist yet.
  - `matches.service.ts`'s `setPlayerReady` stops at `WAITING` with `bothReady: true` (does not assign a problem or transition to `COUNTDOWN`).
  - `updatePlayerConnection` currently guards `match: { status: 'WAITING' }` (deliberately scoped out of `LIVE` until Phase 3/7).
- **Important dependency note:** `@monaco-editor/react` (and `monaco-editor` if bundled locally) is **not** installed yet — it is the only new runtime dependency needed in `apps/web`. No new backend dependencies are required (Node 22 has native `fetch` and `AbortSignal.timeout`).

---

## 2. Existing Components to Reuse

| Component | Path | How Phase 3 Reuses It |
| --- | --- | --- |
| Auth & cookie security | `apps/api/src/middleware/{auth,security,rateLimit,validate}.ts` | Protects all new `/api/problems` and `/api/matches/:id/{run,submit,submissions,result}` routes |
| Row-locked `Match` transitions | `apps/api/src/modules/matches/matches.service.ts` | Reuses `SELECT ... FROM "Match" WHERE id = $1 FOR UPDATE` pattern for `COUNTDOWN`, `LIVE`, `sequenceNumber`, and `FINISHED` |
| Authenticated Socket.IO | `apps/api/src/sockets/{socketServer,presence,socketSessions,socketRateLimit,emitters}.ts` | Reuses cookie-JWT auth, token-expiry enforcement, logout revocation, event rate limiting, and multi-tab `PresenceRegistry` |
| Shared contracts | `packages/shared/src/{enums,events,types}.ts` | Extends existing enums/DTOs/events instead of duplicating definitions |
| Frontend API & socket clients | `apps/web/src/services/{api,rooms,socket}.ts` | Reuses single-flight `/auth/refresh` retry and `refreshSocketAuthAndReconnect` |
| Design system primitives | `apps/web/src/components/{Navbar,ui/Button,ui/Input,ui/Logo}.tsx` | Consistent dark charcoal/navy palette, `Inter` + `JetBrains Mono` typography |
| Waiting room shell | `apps/web/src/pages/WaitingRoomPage.tsx` | Navigates smoothly to `/battle/:matchId` on `match:countdown` / `match:start` |

---

## 3. Missing Components (To Build in Phase 3)

1. **Problem Bank & Seeding:** `prisma/seed.ts` (3–5 original stdin/stdout problems with verified Python 3 & C++17 solutions, public samples, and hidden edge cases) + `apps/api/src/modules/problems/`.
2. **Judge Subsystem (`apps/api/src/services/judge/`):** `judge.interface.ts`, `mock.provider.ts`, `judge0.provider.ts`, `judge.queue.ts`, `judge.service.ts`, and `outputCompare.ts`.
3. **Match Engine (`apps/api/src/services/match-engine/`):** State machine transition guard, server-authoritative countdown & 15-min timers, atomic `sequenceNumber` submission creation, ordered winner resolver, timeout drain (`FINALIZATION_GRACE_MS = 30s`), 60s `LIVE` disconnect forfeit, and startup reconciliation.
4. **REST Endpoints:** Problems list/detail, `POST /api/matches/:id/run`, `POST /api/matches/:id/submit`, `GET /api/matches/:id/submissions`, and match result/state extensions.
5. **Socket.IO Events:** `match:countdown`, `match:start`, `match:timer`, `match:progress`, `submission:queued`, `submission:result`, `match:end`.
6. **Frontend UI:** `BattlePage` (`/battle/:matchId`), `MatchResultPage` (`/matches/:matchId/result`), Monaco editor wrapper, `useServerTimer`, `useCodeDraft` (`localStorage` persistence), ProblemPanel, OutputPanel, OpponentProgressBar, and responsive mobile tabs.

---

## 4. Database Schema Changes

Most battle columns **already exist** in `prisma/schema.prisma`. Only **minimal additive changes** are needed:

| Model | Change | Reason |
| --- | --- | --- |
| `Match` | Add `finalizingAt DateTime?` | Tracks when a `LIVE` match entered the post-`endsAt` drain window (up to 30s) so server restarts know whether drain is active |
| `Match` | Add `problemSelectedDifficulty Difficulty?` (optional — see Open Decision #2) | If host chooses difficulty when creating a room |
| `Submission` | Add `clientRequestId String? @db.VarChar(64)` + `@@unique([matchId, userId, clientRequestId])` | Makes `POST /api/matches/:id/submit` safely idempotent against double-clicks and network retries |
| `Submission` | Add `judgeAttempts Int @default(0)` and `dispatchedAt DateTime?` | Tracks retry cap (max 2 attempts) and `JUDGE_TIMEOUT_MS` SLA across restarts |

**Unchanged:** `User`, `RefreshSession`, `Problem`, `TestCase`, `MatchPlayer`, and all existing enums (`MatchStatus`, `EndReason`, `Verdict`, `Language`, `Difficulty`, `ConnectionStatus`). Dormant V2 columns (`User.rating`, `MatchPlayer.ratingChange`) remain untouched.

---

## 5. Migration Strategy

1. Create **one** additive Prisma migration: `prisma migrate dev --name phase3_battle_engine`.
2. Apply to `code_battle_arena_test` via `DATABASE_URL=... npx prisma migrate deploy`.
3. Add idempotent `prisma/seed.ts` using `upsert` on `Problem.slug` and `TestCase` `(problemId, orderIndex)` so re-running never duplicates problems or breaks existing `Match` foreign keys.
4. Register `"seed": "tsx prisma/seed.ts"` in root `package.json` (`"prisma": { "seed": ... }`).
5. **Never** run `prisma migrate reset` or `prisma db push` in production.

---

## 6. API Endpoint Contracts

All endpoints use the existing `{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }` envelope, `requireAuth`, CSRF origin protection, Zod validation, and strict rate limiting.

| Method & Path | Rate Limit | Auth | Purpose & Security Guarantees |
| --- | --- | --- | --- |
| `GET /api/problems` | Standard | Auth | List problem metadata (`id`, `slug`, `title`, `difficulty`, `supportedLanguages`, `timeLimitMs`, `memoryLimitMb`). **No test cases.** |
| `GET /api/problems/:slug` | Standard | Auth | Problem detail + starter code + **public** sample cases (`isHidden = false`) only. Never returns hidden inputs/outputs/IDs. |
| `GET /api/matches/:id` | Standard | Member | Extended to return `countdownEndsAt`, `startedAt`, `endsAt`, `finishedAt`, `winnerId`, `problem` (public view only, once status ≥ `COUNTDOWN`), and `players` (incl. `bestPassed`, `bestTotal`). |
| `POST /api/matches/:id/ready` | Room RL | Member | When both players are ready in `WAITING`, atomically assigns a random active problem, transitions `WAITING → COUNTDOWN` (`countdownEndsAt = now + 5s`), and broadcasts `match:countdown`. If a player un-readies during `COUNTDOWN`, cancels countdown and reverts `COUNTDOWN → WAITING`. |
| `POST /api/matches/:id/run` | Run RL (cooldown 2s) | Member | Requires `status === 'LIVE'` and `now <= endsAt`. Validates `language` & `code` (≤ 64 KB). Runs **public sample cases only** via `JudgeProvider`. Does **not** persist a `Submission` row or affect winner/progress. Returns per-sample pass/fail + sanitized stdout/stderr/CE/TLE/MLE. |
| `POST /api/matches/:id/submit` | Submit RL (cooldown 3s, max 20/match) | Member | Requires `status === 'LIVE'` and server `receivedAt <= endsAt`. Supports optional `clientRequestId` for idempotency. Inside a DB tx locking `Match`, allocates monotonic `nextSubmissionSeq`, inserts `Submission(verdict='QUEUED')`, **then** enqueues into `JudgeQueue`. Returns `202 Accepted` with `{ submissionId, sequenceNumber, receivedAt, verdict: 'QUEUED' }`. |
| `GET /api/matches/:id/submissions` | Standard | Member | Returns the **requesting user's own** submissions (newest first) — never opponent's code while match is active, and **zero** hidden test data (only `passed`, `total`, `verdict`, `executionTime`, `memoryUsed`, sanitized `errorMessage`). |
| `GET /api/matches/:id/result` | Standard | Member | Returns final result snapshot once `status === 'FINISHED'` (winner/draw, `endReason`, player stats, duration, winning submission metadata — never hidden tests). |

---

## 7. Socket.IO Event Contracts (Extensions to `packages/shared/src/events.ts`)

REST remains authoritative for all commands. Socket.IO broadcasts state updates using the existing authenticated, rate-limited server.

**New Server → Client Events:**
- `match:countdown` — `{ matchId, countdownEndsAt, serverNow, state }`
- `match:start` — `{ matchId, startedAt, endsAt, serverNow, problem: PublicProblemDTO, state }`
- `match:timer` — `{ matchId, endsAt, serverNow }` (drift-correction heartbeat every 15s while `LIVE`)
- `match:progress` — `{ matchId, userId, bestPassed, bestTotal }` (broadcast to room; no code or hidden case info)
- `submission:queued` — `{ matchId, submissionId, userId, sequenceNumber, receivedAt }` (submitter receives full metadata; opponent receives only `{ matchId, userId }` activity ping if desired)
- `submission:result` — full sanitized `SubmissionResultDTO` to submitter's sockets only; opponent only receives `match:progress`
- `match:end` — `{ matchId, status: 'FINISHED', endReason, winnerId, finishedAt, players }`

---

## 8. Match State Machine

```mermaid
stateDiagram-v2
    [*] --> WAITING: POST /api/matches
    WAITING --> EXPIRED: waitingExpiresAt elapsed
    WAITING --> CANCELLED: last player leaves
    WAITING --> COUNTDOWN: 2 players & both isReady=true
    COUNTDOWN --> WAITING: player unreadies / leaves
    COUNTDOWN --> LIVE: countdownEndsAt elapsed
    LIVE --> FINISHED: ACCEPTED_SOLUTION (ordered seq)
    LIVE --> FINISHED: TIMEOUT_PROGRESS (endsAt + drain)
    LIVE --> FINISHED: TIMEOUT_DRAW (equal bestPassed)
    LIVE --> FINISHED: DISCONNECT_FORFEIT (60s grace)
    EXPIRED --> [*]
    CANCELLED --> [*]
    FINISHED --> [*]
```

**Reconciliation with existing Phase 2.5 code:**
- `WAITING → EXPIRED` and `WAITING → CANCELLED` remain unchanged (preserving conditional `updateMany` and `emitRoomExpired`).
- `COUNTDOWN` adds a controlled revert (`COUNTDOWN → WAITING`) if a player un-readies or leaves before `countdownEndsAt`.
- `updatePlayerConnection` expands from `status: 'WAITING'` to `status IN ('WAITING', 'COUNTDOWN', 'LIVE')`. Only during `LIVE` does a `CONNECTED → DISCONNECTED` transition arm a **60-second forfeit timer**; reconnecting cancels it immediately. Multi-tab `PresenceRegistry` ensures closing one tab does not trigger disconnect.
- All transitions execute inside `SELECT ... FROM "Match" WHERE id = $1 FOR UPDATE` transactions and emit Socket.IO events **only after commit**.

---

## 9. Submission Ordering & Winner Determination Algorithm

```mermaid
sequenceDiagram
    participant A as Player A
    participant B as Player B
    participant API as Express API + DB
    participant Q as JudgeQueue
    participant J as JudgeProvider

    A->>API: POST /submit (t=10:00:01)
    API->>API: TX lock Match -> seq=1, receivedAt
    API->>Q: Enqueue seq=1
    B->>API: POST /submit (t=10:00:02)
    API->>API: TX lock Match -> seq=2, receivedAt
    API->>Q: Enqueue seq=2
    Q->>J: Judge seq=1 (slow: 5s)
    Q->>J: Judge seq=2 (fast: 1s)
    J-->>Q: seq=2 ACCEPTED
    Q->>API: Update seq=2=ACCEPTED, call evaluateMatchWinner()
    API->>API: Scan seq ASC: seq=1 still JUDGING -> STOP (hold!)
    J-->>Q: seq=1 ACCEPTED
    Q->>API: Update seq=1=ACCEPTED, call evaluateMatchWinner()
    API->>API: Scan seq ASC: seq=1 ACCEPTED -> FINALIZE winner=A!
    API-->>A: match:end (winner=A)
    API-->>B: match:end (winner=A)
```

**Exact algorithm (`evaluateMatchWinner(matchId)`):**
1. Lock `Match` row (`FOR UPDATE`). If `status !== 'LIVE'`, return (idempotent no-op).
2. Query all eligible submissions (`isEligible = true`, `receivedAt <= endsAt`) ordered by `sequenceNumber ASC`.
3. Scan from lowest `sequenceNumber`:
   - `QUEUED` or `JUDGING`:
     - If `dispatchedAt` (or `receivedAt` + queue wait) has exceeded `JUDGE_TIMEOUT_MS` (30s) or `finalizingAt` drain expired → mark row `JUDGE_ERROR`, set `judgedAt = NOW()`, and continue scanning!
     - Otherwise → **STOP** (prevent later `ACCEPTED` from jumping ahead).
   - `ACCEPTED` → conditionally finalize `Match` (`status = 'FINISHED'`, `winnerId = sub.userId`, `endReason = 'ACCEPTED_SOLUTION'`, `finishedAt = NOW()`) and break.
   - Any other terminal verdict (`WA`, `TLE`, `MLE`, `CE`, `RE`, `JUDGE_ERROR`) → continue scanning.
4. If no winner found AND `now >= endsAt`:
   - If `finalizingAt` is null, set `finalizingAt = now` and schedule drain timer (`FINALIZATION_GRACE_MS = 30s`).
   - If no `QUEUED`/`JUDGING` eligible submissions remain OR `now >= finalizingAt + FINALIZATION_GRACE_MS`, mark any still-pending rows `JUDGE_ERROR`, compare `MatchPlayer.bestPassed`: higher wins (`TIMEOUT_PROGRESS`), equal → `winnerId = null` (`TIMEOUT_DRAW`).
5. **Head-of-line safety:** An unresolved or stalled earlier submission can **never** block winner resolution beyond `JUDGE_TIMEOUT_MS` (30s).
6. **Best progress update:** Conditional `UPDATE "MatchPlayer" SET "bestPassed" = $passed, "bestTotal" = $total WHERE "matchId" = $m AND "userId" = $u AND "bestPassed" < $passed`.

---

## 10. Judge0 Integration Design

```text
apps/api/src/services/judge/
├── judge.interface.ts    # JudgeProvider interface, TestCaseInput, CaseResult, JudgeBatchResult
├── mock.provider.ts      # Deterministic test/local provider (magic markers for AC/WA/CE/RE/TLE/MLE/OUTAGE/DELAY)
├── judge0.provider.ts    # Real Judge0 HTTP adapter (batch + base64, enable_network=false, strict limits)
├── judge.queue.ts        # Bounded concurrency (JUDGE_CONCURRENCY=4), retries (max 2 w/ 1s jitter), SLA timer
├── judge.service.ts      # Orchestrates Run (public only) and Submit (all cases, hidden sanitized)
└── outputCompare.ts      # Normalized line-trimmed comparison (CRLF-safe)
```

- **Environment variables (validated by Zod in `env.ts`):**
  - `JUDGE_PROVIDER`: `'mock' | 'judge0'` (defaults to `'mock'` in dev/test; **production warns/fails if `mock` unless explicitly allowed**).
  - `JUDGE0_BASE_URL`, `JUDGE0_API_KEY`, `JUDGE0_AUTH_HEADER` (e.g., `X-Auth-Token` or `X-RapidAPI-Key`), `JUDGE0_PYTHON_LANG_ID`, `JUDGE0_CPP_LANG_ID`.
  - `JUDGE_CONCURRENCY` (default `4`), `JUDGE_TIMEOUT_MS` (default `30000`), `FINALIZATION_GRACE_MS` (default `30000`), `MAX_CODE_BYTES` (default `65536`), `MAX_SUBMISSIONS_PER_MATCH` (default `20`).
- **Isolation invariants:** Zero local code execution in Node.js. Judge0 receives `enable_network: false`, `cpu_time_limit` (from `Problem.timeLimitMs`), `wall_time_limit`, `memory_limit` (from `Problem.memoryLimitMb`), `max_processes_and_or_threads`, and `max_file_size`.

---

## 11. Security Threat Model (Phase 3)

| Threat | Mitigation |
| --- | --- |
| Hidden test leakage | Dedicated `PublicProblemDTO` & `SubmissionResultDTO` strip all `isHidden = true` inputs, expected outputs, actual stdout, and test case DB IDs. |
| Arbitrary code execution on API host | Strictly prohibited; all execution goes through `JudgeProvider` adapter only. |
| Malicious code network/fork-bomb/DoS | Judge0 `enable_network: false`, CPU/wall/memory/pid/file caps, max 64 KB source, Run/Submit cooldowns, max 20 submits/match. |
| Opponent code spying | `GET /api/matches/:id/submissions` returns only the authenticated caller's own submissions; socket `submission:result` targets only the submitter's sockets. |
| Client timer/winner spoofing | Server stores `startedAt`/`endsAt`/`receivedAt`/`sequenceNumber`; client computes display countdown from `endsAt` + server offset only. |
| Duplicate submit / replay | Unique `(matchId, userId, clientRequestId)` + atomic `nextSubmissionSeq` + rate limiter. |
| Provider outage causing fake wins | Provider timeouts/5xx become `JUDGE_ERROR` (never `ACCEPTED`); retries are idempotent and bounded within `JUDGE_TIMEOUT_MS`. |
| Credential exposure | Judge0 keys stay backend-only; Pino redacts auth headers and never logs full untrusted source code unnecessarily. |

---

## 12. Frontend Page & Component Plan

- **New Routes (`apps/web/src/app/App.tsx`):**
  - `/battle/:matchId` → `BattlePage` (protected, member-only)
  - `/matches/:matchId/result` → `MatchResultPage` (protected, member-only)
- **Battle Screen Layout (desktop split pane; mobile tabbed Problem / Code / Results):**
  - **Top bar:** Room code, opponent username + connection badge + `bestPassed/bestTotal`, server-synced `MM:SS` countdown timer, match status.
  - **Left pane (`ProblemPanel`):** Title, difficulty badge, description, input/output format, constraints, public sample examples.
  - **Right pane (`CodeEditorPanel` + `OutputPanel`):** Monaco Editor (`@monaco-editor/react`, lazy-loaded), `PYTHON3` / `CPP17` selector, Run button, Submit button, submission status, per-sample Run results, sanitized Submit verdict & metrics (no hidden test data).
- **Hooks:**
  - `useServerTimer(endsAt, serverNow)` — offset-adjusted drift-free countdown.
  - `useCodeDraft(userId, matchId, language, starterCode)` — debounced `localStorage` persistence so refresh never loses code.
- **Navigation integration:**
  - `WaitingRoomPage` shows countdown overlay on `match:countdown` and auto-navigates to `/battle/:matchId` on `match:start` (or immediately on reload if `status === 'LIVE'`).
  - `BattlePage` auto-navigates to `/matches/:matchId/result` on `match:end`.

---

## 13. Testing Strategy

1. **Unit tests:** `outputCompare`, state machine transition validator, ordered winner resolver (out-of-order callbacks, earlier failure → later wins, stalled submission timeout), `MockJudgeProvider` markers, `useServerTimer` drift math.
2. **API & DB integration tests (real `code_battle_arena_test` + `MockJudgeProvider`):**
   - Problems API never leaks `isHidden = true` rows.
   - `WAITING → COUNTDOWN → LIVE` transition & revert on unready/leave.
   - Run executes public samples only (no DB submission, no winner).
   - Submit enforces cooldown, 20-sub cap, 64 KB limit, `clientRequestId` idempotency, and hidden-test sanitization.
   - **Race-condition test:** Player A (`seq=1`, delayed 500ms) vs Player B (`seq=2`, instant) both `ACCEPTED` → **Player A MUST win**.
   - **Stalled submission test:** Player A (`seq=1`, hangs past `JUDGE_TIMEOUT_MS`) vs Player B (`seq=2`, `ACCEPTED`) → Player A becomes `JUDGE_ERROR` and **Player B wins**.
   - **Timeout test:** `TIMEOUT_PROGRESS` (higher `bestPassed` wins) & `TIMEOUT_DRAW` (equal `bestPassed`).
   - **Disconnect forfeit test:** 60s grace window in `LIVE` (multi-tab close does not forfeit; reconnect cancels forfeit).
   - Verdicts: `AC`, `WA`, `CE`, `RE`, `TLE`, `MLE`, `JUDGE_ERROR`.
3. **Socket.IO tests:** `match:countdown`, `match:start`, `match:progress`, `submission:result` isolation (opponent never receives submitter's errors/code), `match:end`.
4. **Frontend component tests:** Problem panel, timer countdown, draft persistence, Run/Submit states, result screen.
5. **Playwright E2E tests (desktop & mobile):** Full 2-browser battle from room creation → ready → countdown → LIVE → Run sample → B submits WA → A submits AC → Result screen matches for both users → refresh mid-battle keeps timer & draft.

---

## 14. Deployment Considerations

- **Judge0 hosting:** Free RapidAPI (~50 req/day) cannot support real battles. Plan for a **self-hosted Judge0 CE Docker instance on a dedicated Linux VPS** (network disabled, strict cgroups/isolate sandbox, separate from the API server) before public launch.
- **Always-on API + WebSocket host:** Required (Render Starter or Railway Hobby) so timers, `JudgeQueue`, and Socket.IO connections don't sleep mid-match.
- **PostgreSQL (Neon):** Handle brief cold-start retries gracefully; configure connection pooling when scaling beyond modest V1 traffic.
- **Restart recovery:** On `server.ts` boot, resume `COUNTDOWN → LIVE` / `LIVE → FINISHED` timers, expire stale `WAITING` rooms, and re-enqueue pending `QUEUED`/`JUDGING` submissions (marking stale ones past `JUDGE_TIMEOUT_MS` as `JUDGE_ERROR`).
- **Observability:** Structured Pino logs for transitions, judge latency, queue depth, and errors (no secrets or full source code).
- **Zero-trust client rule:** Cloudflare Pages serves the static SPA (including lazy-loaded Monaco chunks) with `VITE_API_BASE_URL` only; no judge credentials ever reach the frontend.

---

## 15. Ordered Implementation Milestones

| Milestone | Scope | Planned File Changes | Definition of Done |
| --- | --- | --- | --- |
| **M1: Schema, Shared Contracts & Problem Bank** | Additive Prisma migration (`finalizingAt`, `clientRequestId`, `judgeAttempts`, `dispatchedAt`), `packages/shared` battle schemas/DTOs/events, `prisma/seed.ts` (4 original problems), `GET /api/problems` & `GET /api/problems/:slug` | `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `packages/shared/src/{schemas/battle.schema.ts,events.ts,types.ts,index.ts}`, `apps/api/src/modules/problems/*`, `apps/api/src/app.ts` | Migration applied to dev & test; seed idempotent; problems API tested & verified zero hidden-test leakage |
| **M2: JudgeProvider, Mock & Judge0 Adapters, Queue** | `JudgeProvider` interface, `MockJudgeProvider`, `Judge0Provider`, `JudgeQueue`, `outputCompare`, `env.ts` judge config | `apps/api/src/config/env.ts`, `apps/api/src/services/judge/*`, `apps/api/src/tests/judge.test.ts` | All verdicts (`AC`, `WA`, `CE`, `RE`, `TLE`, `MLE`, `JUDGE_ERROR`), retry cap, and `JUDGE_TIMEOUT_MS` SLA unit-tested |
| **M3: Match Engine, Run/Submit & Winner Resolver** | State machine (`WAITING ↔ COUNTDOWN → LIVE → FINISHED`), atomic `sequenceNumber`, ordered winner resolver, timeout drain, 60s `LIVE` disconnect forfeit, startup recovery, Run/Submit/Submissions/Result REST endpoints, Socket.IO broadcasts | `apps/api/src/services/match-engine/*`, `apps/api/src/modules/matches/*`, `apps/api/src/sockets/*`, `apps/api/src/server.ts`, `apps/api/src/tests/{battle,winnerRace}.test.ts` | Out-of-order winner race, stalled-submission unblock, timeout draw/progress, disconnect forfeit, and Run/Submit isolation tests all pass |
| **M4: Battle UI, Monaco Editor & Result Screen** | Install `@monaco-editor/react`, build `BattlePage`, `MatchResultPage`, `useServerTimer`, `useCodeDraft`, wire `WaitingRoomPage` transitions & responsive mobile layout | `apps/web/package.json`, `apps/web/src/services/battle.ts`, `apps/web/src/hooks/{useServerTimer,useCodeDraft}.ts`, `apps/web/src/features/battle/*`, `apps/web/src/pages/{BattlePage,MatchResultPage,WaitingRoomPage}.tsx`, `apps/web/src/app/App.tsx`, `apps/web/src/test/battle.test.tsx` | Build/typecheck/lint clean; Monaco loads Python 3 & C++17; draft & timer survive reload; desktop & mobile responsive |
| **M5: E2E Suite, Security Verification & Phase 3 Report** | Playwright full 2-player battle flow + negative/reconnect/timeout checks, regression run of all Phases 1–3 tests, `docs/PHASE_3_FINAL_REPORT.md` | `e2e/tests/battle.spec.ts`, `docs/PHASE_3_FINAL_REPORT.md`, `README.md` | `typecheck`, `lint`, `build`, `test:api`, `test:web`, `playwright`, and `prisma migrate status` all exit `0` |

---

## 16. Risks & Mitigations

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Winner race conditions under concurrent submits | High | DB row lock (`FOR UPDATE`), atomic `nextSubmissionSeq`, strict ascending scan, conditional `status='LIVE'` finalize |
| Head-of-line deadlock from stalled Judge0 call | Medium | Hard `JUDGE_TIMEOUT_MS` (30s) marks stalled row `JUDGE_ERROR` and unblocks next `sequenceNumber` |
| Monaco Editor bundle bloat in Vite | Medium | Lazy-load `BattlePage` / Monaco via `React.lazy()` so Landing/Auth bundles stay small |
| Live server restart mid-battle | Medium | Persist `countdownEndsAt`, `startedAt`, `endsAt`, `finalizingAt`, `dispatchedAt` in Postgres; reconcile on boot |
| `node-dom` / Judge0 batch base64 quirks | Low | Separate `Judge0Provider` with strict Zod response parsing and mocked HTTP unit tests |
| Hidden test leakage via compiler/runtime errors | Medium | Whitelist safe fields only; never forward `expected_output`, `stdin`, or hidden `stdout` |

---

## 17. Unresolved Design Decisions (Please Confirm Before M1)

1. **Problem selection:** Should rooms assign a **random seeded problem** automatically when both players ready up (simplest for V1), or should the host optionally choose difficulty (`EASY` / `MEDIUM`)?
2. **Countdown duration:** Confirm **5 seconds** (`COUNTDOWN → LIVE`) — short enough for fast UX & E2E tests, long enough to show both players transitioning.
3. **Seeded problem count:** Plan proposes **4 original stdin/stdout problems** (2 Easy, 2 Medium) with 2–3 public sample cases and 5–6 hidden cases each. Confirm or specify preferred count/topics.
4. **Per-match submission cap & cooldown:** Confirm **20 submissions per player per match**, **2s Run cooldown**, **3s Submit cooldown**, and **64 KB max source code**.
5. **Monaco dependency:** Confirm adding `@monaco-editor/react` to `apps/web` in Milestone M4.
6. **Live Judge0 verification:** Confirm developing/testing Phase 3 with `MockJudgeProvider` locally (since Docker is not installed on this Mac) and wiring a real Judge0 URL/VPS when available for live smoke testing.
