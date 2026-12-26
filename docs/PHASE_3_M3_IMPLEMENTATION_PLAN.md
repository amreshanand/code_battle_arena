# Code Battle Arena — Phase 3 Milestone M3 Implementation Plan (Submission & Judge Engine)

> **Status:** Planning Only — Awaiting Explicit Approval Before Implementation  
> **Baseline Checkpoint:** `3028c433c7bf3f534c4db70f3a4dad9d56e99e5a` (`main`, ahead of `origin/main` `eb4d2c8` by 3 local commits)  
> **Scope:** **Milestone M3 Only** (Submission APIs, `JudgeProvider` adapters, bounded `JudgeQueue`, ordered winner resolver, hidden-test isolation, tests)  
> **Deferred:** Monaco Editor / Battle UI (**M4**), Match Results screen / rematch flow (**M5**), Version 2 features.

---

## 1. Existing Architecture Reused (No Duplication)

- **Prisma models (already migrated in `20261225184132_init` & `20261226190918_phase3_battle_engine`):**
  - `Submission` already has `sequenceNumber` (`@@unique([matchId, sequenceNumber])`), `clientRequestId` (`@@unique([matchId, userId, clientRequestId])`), `receivedAt`, `dispatchedAt`, `judgedAt`, `judgeAttempts`, `verdict`, `passed`, `total`, `executionTime`, `memoryUsed`, `errorMessage`, `isEligible`.
  - `Match` already has `nextSubmissionSeq`, `finalizingAt`, `startedAt`, `endsAt`, `finishedAt`, `winnerId`, `endReason`.
  - `MatchPlayer` already has `bestPassed`, `bestTotal`.
  - **No new database migration is needed for M3.**
- **Match engine (`apps/api/src/services/match-engine/matchEngine.ts`):**
  - Reuses `FOR UPDATE` locking on `Match` and existing `emitMatchProgress` / `emitMatchEnd`.
  - Extends `finalizeExpiredMatchIfDue` to respect the post-`endsAt` drain window (`finalizingAt` + `FINALIZATION_GRACE_MS = 30_000`) when eligible pre-deadline submissions are still `QUEUED`/`JUDGING`.
- **Auth, security & sockets:** Reuses `requireAuth`, CSRF origin validation, Zod middleware, Pino redaction, `emitters.ts`, and `socketSessions.ts` (for submitter-only socket delivery).

---

## 2. REST API Contracts (Extensions to `/api/matches`)

| Method & Path | Auth & RL | Purpose |
| --- | --- | --- |
| `POST /api/matches/:id/run` | `requireAuth`, member, 2s user cooldown | Validates `language` (`PYTHON3 \| CPP17`) and `code` (UTF-8 ≤ 64 KB). Requires `status === 'LIVE'` and `now <= endsAt`. Executes **public sample cases only** (`isHidden = false`). Does **not** persist a `Submission` row or update `bestPassed` / winner. Returns per-sample pass/fail + sanitized stdout/stderr/CE/TLE/MLE. |
| `POST /api/matches/:id/submit` | `requireAuth`, member, 3s user cooldown, max 20/match | Requires `status === 'LIVE'` and server `receivedAt <= endsAt`. Accepts optional `clientRequestId` (≤ 64 chars) for idempotency. Inside a `FOR UPDATE` transaction on `Match`: checks idempotent duplicate, enforces 20-sub cap, atomically increments `nextSubmissionSeq`, inserts `Submission(verdict='QUEUED')`. After commit, emits `submission:queued` and enqueues into `JudgeQueue`. Returns `202 Accepted`. |
| `GET /api/matches/:id/submissions` | `requireAuth`, member | Returns **only the caller's own** submissions (newest first). Never returns opponent code or hidden test data (`id`, `input`, `expectedOutput`, hidden `stdout`). |

---

## 3. Shared Contracts (`packages/shared`)

- New `packages/shared/src/schemas/submission.schema.ts`:
  - `runCodeSchema`: `{ language: Language, code: string (1..65536 bytes UTF-8) }`
  - `submitCodeSchema`: `{ language: Language, code: string (1..65536 bytes UTF-8), clientRequestId?: string (1..64) }`
- New DTOs in `packages/shared/src/types.ts`:
  - `RunCaseResultDTO` (public sample `orderIndex`, `passed`, `verdict`, `stdout`, `expectedOutput`, `stderr`, `executionTime`, `memoryUsed`)
  - `RunCodeResponse` (`{ verdict, passed, total, cases, executionTime, memoryUsed, errorMessage }`)
  - `SubmissionSummaryDTO` (no hidden test data, no opponent code)
  - `SubmitCodeResponse` (`{ submissionId, sequenceNumber, receivedAt, verdict }`)
- New Socket.IO server→client events in `packages/shared/src/events.ts`:
  - `submission:queued` (full metadata to submitter's sockets only)
  - `submission:result` (full sanitized verdict/metrics to submitter's sockets only; opponent receives `match:progress` only)

---

## 4. Judge Provider Architecture (`apps/api/src/services/judge/`)

```text
apps/api/src/services/judge/
├── judge.interface.ts   # JudgeProvider interface, JudgeCaseInput, JudgeCaseResult, JudgeBatchResult
├── outputCompare.ts     # Normalized CRLF-safe trimmed-lines output comparison
├── mock.provider.ts     # Deterministic local/test provider (no host code exec!)
├── judge0.provider.ts   # Real Judge0 CE HTTP adapter (batch + base64, enable_network=false, strict limits)
├── judge.queue.ts       # Bounded concurrency (JUDGE_CONCURRENCY=4), max 2 attempts w/ 1s jitter, 30s SLA
└── judge.service.ts     # Orchestrates Run (public only) and Submit (all cases + winner trigger)
```

- **`MockJudgeProvider`:** Pure TypeScript simulation supporting deterministic markers in source code (`// __MOCK:AC__`, `WA`, `CE`, `RE`, `TLE`, `MLE`, `OUTAGE`, `DELAY:<ms>`, `PARTIAL:<k>`) — never spawns Python/C++ subprocesses on the API host.
- **`Judge0Provider`:** Native `fetch` + `AbortSignal.timeout`. Uses `POST /submissions/batch?base64_encoded=true&wait=true` (configurable URL/header/token/language IDs via `env.ts`), enforces `enable_network: false`, `cpu_time_limit`, `wall_time_limit`, `memory_limit`, `max_processes_and_or_threads`, `max_file_size`. Strict Zod parsing of responses; malformed/5xx responses fail safely as `JUDGE_ERROR`.

---

## 5. Submission Ordering & Race-Free Winner Determination

1. **Sequence allocation (before judging):** Inside `prisma.$transaction` with `SELECT ... FROM "Match" WHERE id = $1 FOR UPDATE`, atomically read and increment `Match.nextSubmissionSeq` and insert `Submission` with server `receivedAt`.
2. **Idempotency:** If `(matchId, userId, clientRequestId)` already exists, return the existing submission metadata (`200` or `202`) without allocating a new `sequenceNumber` or double-enqueueing.
3. **Bounded `JudgeQueue`:** Executes up to `JUDGE_CONCURRENCY` (default `4`) jobs concurrently. Conditional retry (max `2` attempts total, `1000ms` jittered backoff) only on transient network/502/503/504 errors within `JUDGE_TIMEOUT_MS` (`30_000ms`). Updates `Submission` conditionally (`WHERE verdict IN ('QUEUED', 'JUDGING')`).
4. **Ordered winner resolution (`evaluateMatchWinner(matchId)`):**
   - Lock `Match` row (`FOR UPDATE`). If `status !== 'LIVE'`, exit (idempotent).
   - Fetch eligible submissions (`isEligible = true`, `receivedAt <= endsAt`) ordered by `sequenceNumber ASC`.
   - Scan upward:
     - If `QUEUED`/`JUDGING` and past `JUDGE_TIMEOUT_MS` (or drain grace elapsed) → mark `JUDGE_ERROR` (`judgedAt = NOW()`) and continue scanning (**no indefinite head-of-line blocking**).
     - If `QUEUED`/`JUDGING` and still within SLA → **STOP** (hold later `ACCEPTED` submissions).
     - If `ACCEPTED` → finalize `Match` (`status = 'FINISHED'`, `winnerId = sub.userId`, `endReason = 'ACCEPTED_SOLUTION'`, `finishedAt = NOW()`), commit, then emit `match:end` **once**.
     - Otherwise (`WA`, `TLE`, `MLE`, `CE`, `RE`, `JUDGE_ERROR`) → continue scanning.
5. **Best progress update:** Conditional `UPDATE "MatchPlayer" SET "bestPassed" = $p, "bestTotal" = $t WHERE "matchId" = $m AND "userId" = $u AND "bestPassed" < $p`, then emit `match:progress`.
6. **Timeout drain grace (`FINALIZATION_GRACE_MS = 30_000`):** When `endsAt` passes and eligible pre-deadline submissions are still `QUEUED`/`JUDGING`, set `Match.finalizingAt = now` and allow up to `30s` for them to finish before calling timeout progress/draw finalization.
7. **Startup recovery:** `reconcileMatches` re-enqueues pending `QUEUED`/`JUDGING` rows still within `JUDGE_TIMEOUT_MS` and marks stale ones `JUDGE_ERROR`.

---

## 6. Environment Configuration (`apps/api/src/config/env.ts`)

- `JUDGE_PROVIDER`: `'mock' | 'judge0'` (default `'mock'`; warns/requires explicit opt-in if `'mock'` in production)
- `JUDGE0_BASE_URL`, `JUDGE0_API_KEY`, `JUDGE0_AUTH_HEADER` (default `'X-Auth-Token'`)
- `JUDGE0_PYTHON_LANG_ID` (default `71`), `JUDGE0_CPP_LANG_ID` (default `54`)
- `JUDGE_CONCURRENCY` (default `4`), `JUDGE_TIMEOUT_MS` (default `30000`), `FINALIZATION_GRACE_MS` (default `30000`)
- `MAX_CODE_BYTES` (default `65536`), `MAX_SUBMISSIONS_PER_MATCH` (default `20`)
- `RUN_COOLDOWN_MS` (default `2000`), `SUBMIT_COOLDOWN_MS` (default `3000`)

---

## 7. Security & Rate Limits

- **Zero local code execution** inside Node.js.
- **Hidden test isolation:** Submit DTO & `submission:result` omit all hidden inputs, expected outputs, `stdout`, and test case IDs; compiler/runtime errors are truncated & sanitized.
- **Private submission isolation:** `submission:result` and `submission:queued` target only the submitter's sockets via `socketSessions` helper (never broadcast to the room).
- **Abuse controls:** Per-user Run (2s) & Submit (3s) cooldowns, max 20 submits/player/match, 64 KB source limit, Express `256kb` body limit, strict Zod validation, `clientRequestId` idempotency.
- **Log hygiene:** Never log full untrusted source code or Judge0 API keys.

---

## 8. Planned Test Coverage

- **Unit (`apps/api/src/tests/judge.test.ts`):** `outputCompare`, `MockJudgeProvider` markers, `Judge0Provider` mocked HTTP batch/base64/error/timeout parsing, `JudgeQueue` concurrency & retry cap.
- **Integration & Concurrency (`apps/api/src/tests/submissions.test.ts`, `winnerRace.test.ts`):**
  - Run executes public samples only (no DB row, no winner, no hidden leakage).
  - Submit rejects non-LIVE, post-deadline, oversized (>64 KB), cooldown violations, >20 cap, and non-members.
  - `clientRequestId` deduplication under concurrent retries.
  - **Out-of-order winner race:** Player A (`seq=1`, slow 500ms) vs Player B (`seq=2`, fast) both `ACCEPTED` → **Player A wins**.
  - **Stalled earlier submission unblock:** Player A (`seq=1`, hangs past SLA) vs Player B (`seq=2`, `ACCEPTED`) → Player A becomes `JUDGE_ERROR`, **Player B wins**.
  - **Earlier failure fallback:** Player A (`seq=1`, `WA`) vs Player B (`seq=2`, `ACCEPTED`) → **Player B wins**.
  - **Timeout drain grace:** Pre-deadline `ACCEPTED` finishes during grace window and wins instead of `TIMEOUT_DRAW`.
  - All verdicts (`AC`, `WA`, `CE`, `RE`, `TLE`, `MLE`, `JUDGE_ERROR`) and socket privacy (opponent receives `match:progress` only, never `submission:result`).
- **Regression:** Full Phases 1–3 M2 API, Web, and Playwright E2E suites must continue passing.

---

## 9. Unresolved Risks (Verify Before Public Launch)

- Self-hosted Judge0 Docker VPS must be provisioned & sandbox-audited (`isolate`, no egress, firewall blocking metadata IPs) before public launch; `MockJudgeProvider` is strictly for local dev/CI.
- In-memory `JudgeQueue` and cooldown maps are single-instance V1 designs (Redis/BullMQ documented for horizontal scaling).
- Per-match `clientRequestId` uniqueness allows `null` (PostgreSQL treats multiple `NULL`s as distinct, which is desired when clients omit `clientRequestId`).
