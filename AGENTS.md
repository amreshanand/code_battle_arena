# AGENTS.md — Code Battle Arena Engineering Rules

These rules are permanent project conventions for all contributors and AI agents working in this repository.

## 1. Product Scope Discipline
- **Version 1 only** until every item in the V1 Definition of Done (`docs/MASTER_IMPLEMENTATION_PLAN.md`) passes and live deployment is verified.
- **Never implement Version 2 features** during V1 (no Quick Match, matchmaking queue, Elo calculation, global leaderboard, friends, invites, reactions, tournaments, spectator mode, extra languages, daily challenges, analytics, or public profiles).
- Keep schema fields like `User.rating` and `MatchPlayer.ratingChange` reserved only as dormant columns with defaults; do not build UI or logic around them in V1.

## 2. Phase-Gated Workflow
- Work strictly one phase at a time as defined in `docs/MASTER_IMPLEMENTATION_PLAN.md`.
- **Before starting each phase:**
  1. Inspect existing code and relevant docs.
  2. Identify dependencies and risks.
  3. Present the phase implementation plan, expected file changes, and test cases.
  4. Wait for explicit user approval at major phase boundaries.
- **After completing each phase, report:**
  1. What was implemented
  2. Files created
  3. Files modified
  4. Database changes
  5. API / Socket contract changes
  6. Tests executed and exact results
  7. Known limitations
  8. Security considerations
  9. Suggested Git commit message
- Never mark an incomplete or failing feature as complete. Never hide or skip failing tests.

## 3. Architecture & Contract Rules
- Monorepo layout managed with **npm workspaces**: `apps/web`, `apps/api`, `packages/shared`, plus root `prisma/` and `docs/`.
- **TypeScript strict mode** everywhere (`strict: true`, `noUncheckedIndexedAccess: true` preferred). Avoid `any`.
- **Single source of truth for contracts:** shared Zod schemas, types, enums, and Socket.IO event names live in `packages/shared`.
- **Single command path:** avoid duplicating state-mutating logic across REST and Socket.IO.
  - REST (`apps/api`) is authoritative for authenticated commands (auth, room lifecycle, ready, run, submit, history).
  - Socket.IO is used for authenticated real-time push broadcasts, presence tracking, and reconnect state sync.
- **Server is always the source of truth** for match state, timers (`startedAt`, `endsAt`), submission sequence numbers, receipt timestamps, judging verdicts, and winner determination.

## 4. Critical Match Engine Invariants
- Valid lifecycle transitions are strictly enforced server-side:
  - `WAITING` → `COUNTDOWN` → `LIVE` → `FINISHED`
  - Plus controlled non-battle exits: `WAITING` → `EXPIRED` / `CANCELLED`, and `COUNTDOWN` → `WAITING` / `CANCELLED` (documented in `docs/MASTER_IMPLEMENTATION_PLAN.md`).
- **Never determine a winner by Judge0 callback arrival order.**
  - Assign a monotonic `sequenceNumber` per match atomically inside a DB transaction alongside an immutable server `receivedAt` timestamp **before** enqueueing judging.
  - Resolve winners strictly in `sequenceNumber` order; a later `ACCEPTED` submission must wait for earlier eligible submissions to finish (bounded by judge timeout).
  - Finalize matches inside a DB transaction with conditional updates / row locks so at most one winner can ever be recorded.
- Match duration is **15 minutes** from server `startedAt`. Refreshing or disconnecting never pauses or resets the timer.
- Reconnection grace window is **60 seconds** for dropped sockets during a `LIVE` match, tracking active sockets per `(matchId, userId)` so multiple tabs do not falsely trigger disconnect.

## 5. Security & Code Execution Rules
- **Never execute user-submitted code inside the Node.js API server** or spawn local compilers (`python3`, `g++`, etc.) from request handlers.
- All code execution goes through the `JudgeProvider` adapter (`services/judge/`). Use `MockJudgeProvider` in automated tests and local environments without Judge0; use hardened Judge0 (external or self-hosted isolated Linux VPS) for real execution.
- **Never send hidden test cases**, hidden inputs, hidden expected outputs, or hidden test case IDs to the client in REST responses, Socket.IO payloads, or error messages.
- **Never trust client timestamps, user IDs, roles, or winner claims.** Derive the acting user solely from the verified auth session/JWT.
- Store passwords hashed with bcrypt/bcryptjs. Store refresh tokens hashed (SHA-256) in PostgreSQL with rotation and revocation.
- Use HTTP-only, `Secure` (in production), `SameSite=Lax` cookies with CSRF origin validation. Verify CORS allowlist strictly.
- Validate all HTTP inputs, params, queries, env vars, and Socket.IO payloads with Zod.
- Apply Helmet/security headers, request body size limits, rate limits (especially auth, room creation, run, submit), and code-size limits.
- Never return raw stack traces to clients. Never log passwords, cookies, JWTs, API keys, refresh tokens, or full untrusted source code unnecessarily.
- Always use Prisma migrations (`prisma migrate dev` / `prisma migrate deploy`). Never use `prisma db push` as a production migration strategy.

## 6. UI & Design Rules
- Dark charcoal/navy developer aesthetic, subtle borders, electric blue primary accent, restrained green (success) and red (error).
- Typography: **Inter** (UI) and **JetBrains Mono** (code).
- Avoid excessive gradients, glassmorphism, rainbow palettes, emojis, or fabricated metrics/testimonials.
- Include loading skeletons, empty states, error states, confirmation dialogs for destructive actions, keyboard accessibility, and responsive layouts.

## 7. Git & Environment Rules
- Never commit `.env`, API keys, tokens, credentials, or local build artifacts.
- Keep `main` stable. Use feature branches where appropriate and write clear, conventional commit messages.
- Never force-push. Inspect `git status` before destructive operations.
- **Do not push to GitHub without explicit user permission.**

## 8. Verification Before Finishing Any Task
- Run TypeScript type checks, linting, unit/integration tests, and (when UI is changed) build verification / relevant Playwright tests.
- Report exact command outcomes—never claim checks passed without running them.
