# API Reference — Code Battle Arena (Version 1)

All endpoints return the standard envelope:
- Success: `{ "ok": true, "data": ... }`
- Failure: `{ "ok": false, "error": { "code": "...", "message": "...", "details?": ... } }`

Cookie auth uses `HttpOnly` `cba_access` (short-lived JWT) and `cba_refresh` (opaque rotating token hashed with SHA-256 in PostgreSQL).

## Health
- `GET /api/health` — Checks PostgreSQL connectivity (`SELECT 1`) and returns `{ status, database, judgeProvider, timestamp }` (`200` healthy, `503` degraded). Exposes no secrets or URLs.

## Authentication (`/api/auth`)
- `POST /api/auth/signup` — Register user (rate-limited).
- `POST /api/auth/login` — Authenticate and issue cookies (rate-limited).
- `POST /api/auth/refresh` — Rotate refresh token (reuse triggers family revocation).
- `POST /api/auth/logout` — Revoke refresh session, clear cookies, disconnect live sockets.
- `GET /api/auth/me` — Return current authenticated user.

## Problems (`/api/problems`)
- `GET /api/problems` — List problems (metadata only).
- `GET /api/problems/:slug` — Problem details + public examples & sample test cases (never hidden tests).

## Users (`/api/users`, auth required)
- `GET /api/users/me/stats` — Real aggregated stats from PostgreSQL (`totalMatches`, `finishedMatches`, `activeMatches`, `wins`, `losses`, `draws`, `winRate`, `totalSubmissions`, `acceptedSubmissions`).

## Matches & Rooms (`/api/matches`, auth required)
- `GET /api/matches` — Paginated match history for caller (`?page=&limit=&status=&outcome=`).
- `POST /api/matches` — Create private 1v1 room (CSPRNG 8-char `roomCode`).
- `GET /api/matches/code/:roomCode` — Preview room by invite code.
- `POST /api/matches/join` — Join by invite code (`{ roomCode }`).
- `GET /api/matches/:id` — Authoritative room/match state (members only).
- `POST /api/matches/:id/join` — Join by ID (requires matching `roomCode`).
- `POST /api/matches/:id/leave` — Leave room (handles host promotion, cancel, countdown revert, expiry).
- `POST /api/matches/:id/ready` — Toggle ready (both ready selects problem & starts `COUNTDOWN`).
- `POST /api/matches/:id/run` — Execute against public sample tests only (per-user `judgeRateLimiter` + cooldown).
- `POST /api/matches/:id/run-custom` — Execute against custom stdin via `JudgeProvider` without creating a `Submission` record or exposing hidden tests (requires `requireAuth`, match membership, `LIVE` match, per-user `judgeRateLimiter` + shared run cooldown).
  - Request (`.strict()`): `{ language: "PYTHON3" | "CPP17", code: string (≤64 KB), stdin?: string (≤16 KB, default "") }`.
  - Response: `{ status: "EXECUTED" | "COMPILATION_ERROR" | "RUNTIME_ERROR" | "TIME_LIMIT_EXCEEDED" | "MEMORY_LIMIT_EXCEEDED" | "JUDGE_ERROR", stdout, stderr, compileOutput, executionTime, memoryUsed, errorMessage }` (outputs truncated at 2000 chars).
  - Errors: `401` unauthenticated, `403 NOT_ROOM_MEMBER` non-member or suspended user, `400` invalid payload / unsupported language, `404 ROOM_NOT_FOUND`, `409 MATCH_NOT_LIVE`, `429 RUN_COOLDOWN` / rate limit.
  - Restrictions: isolated `JudgeProvider` only (network disabled, CPU/wall/memory/process/file caps on Judge0; never executed in the Node.js API process; does not affect match winner determination).
- `POST /api/matches/:id/submit` — Create idempotent submission (`clientRequestId`), enqueue against all tests (per-user `judgeRateLimiter` + cooldown + 20/match cap).
- `GET /api/matches/:id/submissions` — Caller's own submissions for the match (no raw code or hidden tests).
- `GET /api/matches/:id/results` — Finished match results (members only; `403` outsider, `404` missing, `409` unfinished; no raw code or hidden tests).

## Users, Preferences & Profiles (`/api/users`, requires `requireAuth`)
- `GET /api/users/me/stats` — Caller's real match and submission statistics.
- `GET /api/users/me/insights` — Caller's real 12-week activity heatmap, UTC streaks, solved problems count, language/difficulty breakdown, and earned milestones.
- `GET /api/users/me/preferences` — Caller's saved preferences (returns defaults if no row exists).
- `PATCH /api/users/me/preferences` — Owner-only partial Zod-validated update (concurrent-safe upsert).
- `POST /api/users/me/preferences/reset` — Owner-only persisted reset to default preferences.
- `GET /api/users/:username/profile` — Public profile stats (enforces `profilePublic`; returns `403 PROFILE_PRIVATE` when hidden from other users; never exposes email).

## Admin (`/api/admin`, requires `requireAuth` + `requireAdmin`)
- `GET /api/admin/overview` — Platform counts (users, admins, suspended, problems, test cases, matches by status, submissions).
- `GET /api/admin/users` — Search/filter/paginate users (`?page=&limit=&search=&role=&suspended=`).
- `PATCH /api/admin/users/:id/role` — Promote/demote `USER` ↔ `ADMIN` (blocks self-demotion and last active admin with `409 LAST_ADMIN_PROTECTED`).
- `PATCH /api/admin/users/:id/suspension` — Suspend/unsuspend user (blocks self-suspension and last active admin with `409 LAST_ADMIN_PROTECTED`; immediately revokes refresh sessions & disconnects live sockets).
- `GET /api/admin/problems`, `GET /api/admin/problems/:id`, `POST /api/admin/problems`, `PATCH /api/admin/problems/:id`, `DELETE /api/admin/problems/:id` — Problem CRUD (delete returns `409` if referenced by matches).
- `POST /api/admin/problems/:id/test-cases`, `PATCH /api/admin/test-cases/:id`, `DELETE /api/admin/test-cases/:id` — Public & hidden test-case CRUD.
- `GET /api/admin/matches` — List matches by status.
- `GET /api/admin/matches/:id` — Full match inspection including submitted source code (admin-only).
- `POST /api/admin/matches/:id/cancel` — Atomic conditional force-cancel (`WAITING`/`COUNTDOWN`/`LIVE` only) + emits `match:end`.
- `GET /api/admin/audit-logs` — Paginated `AdminAuditLog` entries.

## Socket.IO Events
- **Client → Server:** `room:subscribe`, `room:unsubscribe`, `match:reconnect`
- **Server → Client:** `room:state`, `room:player-joined`, `room:player-left`, `room:ready-state`, `room:presence`, `room:expired`, `match:countdown`, `match:start`, `match:timer`, `match:progress`, `match:end`, `submission:queued` (submitter only), `submission:result` (submitter only), `match:error`.
