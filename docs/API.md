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
- `POST /api/matches/:id/submit` — Create idempotent submission (`clientRequestId`), enqueue against all tests (per-user `judgeRateLimiter` + cooldown + 20/match cap).
- `GET /api/matches/:id/submissions` — Caller's own submissions for the match (no raw code or hidden tests).
- `GET /api/matches/:id/results` — Finished match results (members only; `403` outsider, `404` missing, `409` unfinished; no raw code or hidden tests).

## Socket.IO Events
- **Client → Server:** `room:subscribe`, `room:unsubscribe`, `match:reconnect`
- **Server → Client:** `room:state`, `room:player-joined`, `room:player-left`, `room:ready-state`, `room:presence`, `room:expired`, `match:countdown`, `match:start`, `match:timer`, `match:progress`, `match:end`, `submission:queued` (submitter only), `submission:result` (submitter only), `match:error`.
