# Code Battle Arena — Master Implementation Plan (Version 1)

> **Status:** Phases 1, 1.5, 2, and 2.5 implemented and verified (green); Phase 3 pending explicit approval (see `docs/PHASE_2_5_FINAL_REPORT.md`)  
> **Scope:** Version 1 Core Product Only (Version 2 strictly deferred)  
> **Repository:** `/Users/amresh/Desktop/code_battle_arena` (`origin`: `https://github.com/amreshanand/code_battle_arena.git`)

---

## 1. Repository & Environment Audit

Inspected on `2026-12-25`:

| Component | Status | Details / Notes |
| --- | --- | --- |
| Directory state | Empty | Only `.git/` exists. No existing source files to overwrite. |
| Git | Ready (config missing) | `git 2.54.0`, branch `main`, 0 commits. `user.name` and `user.email` are **not configured** — configure before first commit. |
| Node.js | Ready | `v22.23.4` (LTS) via nvm. |
| Package manager | `npm` only | `npm 10.9.9` installed. `pnpm` is **not** installed. **Decision:** use **npm workspaces** to avoid extra global tooling dependencies. |
| PostgreSQL | Running locally | `PostgreSQL 15.19` (Homebrew), accepting connections on `localhost:5432` (`/tmp:5432`). |
| Docker | **Not installed** | `docker` and `docker compose` are unavailable locally. **Impact:** Cannot run self-hosted Judge0 locally on this Mac. We will still ship `docker-compose.yml` for developers/Linux deployment, and use a deterministic `MockJudgeProvider` for local dev/CI/tests plus an optional Judge0 API adapter for real sandboxed execution. |
| OS / Hardware | Ready | macOS 27.3.1 (arm64), 16 GB RAM, 329 Gi free disk. |
| Local runtimes | Present (unused by server) | Python 3.9.6 and Apple clang 21.0.0 exist on the machine. **Per security policy, the API server will NEVER execute user code directly via these.** |
| Homebrew | Ready | `Homebrew 7.0.21`. |

### Missing Prerequisites to Resolve Before/During Early Phases
1. Set Git identity (`git config user.name` / `git config user.email`) before first commit.
2. Decide which **local DB name/credentials** to use in PostgreSQL 15 (e.g., `code_battle_arena_dev` and `code_battle_arena_test`).
3. Decide Judge0 setup for live execution testing (Phase 6): either a RapidAPI Judge0 CE key (limited free quota for manual verification) or a dedicated Linux VPS running self-hosted Judge0 Docker (`isolate` sandbox). Automated tests will always use `MockJudgeProvider`.
4. Decide whether Docker Desktop will be installed later (optional; not required for V1 local development since native Postgres 15 is already running).

---

## 2. Hosting & Infrastructure Investigation

Verified constraints and trade-offs (avoiding free-tier assumptions for production):

| Layer | Provider Option | Free Tier Limits & Behavior | Production Suitability | Recommendation |
| --- | --- | --- | --- | --- |
| **PostgreSQL** | **Neon** | 1 GB storage/project (20 GB account cap), 100 CU-hours/mo, autoscales up to 2 CU, 5 GB egress, **sleeps after 5 min idle** (~few sec cold start), 10 branches, 1-day metrics. | Good for V1 dev, staging, and low-traffic MVP if cold-start retry is handled. Paid plan needed for zero-sleep SLA & longer metrics/backups. | **Neon Free** for initial staging/beta; upgrade when traffic grows or keep warm carefully. |
| **Backend API + Socket.IO** | **Render** | Free web service **spins down after 15 min inbound inactivity**, ~50–60s cold start, **drops active WebSockets**. Free Postgres expires after 30 days. | **Free tier is NOT suitable for live multiplayer WebSockets.** Paid Starter is **$7/mo** (512 MB RAM, always-on). | **Render Starter ($7/mo)** minimum for production; never deploy live battles on Render Free. |
| **Backend API + Socket.IO** | **Railway** | $5/mo usage credit on Free tier; billed per-second ($10/GB-mo RAM, $20/vCPU-mo, $0.05/GB egress). Sleeps after **5–10 min without outbound traffic** (WS pings can prevent sleep but burn credit continuously). | Viable alternative to Render Starter (~$7–$10/mo continuous for 512 MB container) with fast deploys and internal private networking. | Either **Render Starter ($7/mo)** or **Railway Hobby ($5+/mo metered)** — pick based on preference/region. |
| **Frontend SPA** | **Vercel** | Hobby tier: 100 GB Fast Data Transfer/mo, paused if exceeded, **strictly non-commercial use**. Pro is $20/user/mo. | Fine for personal portfolio/non-commercial demo; **violates ToS** for any commercial/SaaS launch. | **Cloudflare Pages Free** (commercial use allowed, unlimited static bandwidth, 500 builds/mo, 25 MiB/file) or Vercel Pro if commercial. |
| **Frontend SPA** | **Cloudflare Pages** | Commercial use allowed, **unlimited static bandwidth/requests**, 500 builds/mo, 25 MiB max file, 20,000 files/deploy. | **Excellent for static Vite SPA** (requires `_redirects` rule `/* /index.html 200`). | **Recommended default** for V1 frontend hosting. |
| **Code Execution** | **Judge0 RapidAPI (CE)** | Basic free tier heavily rate-limited (~50 req/day on typical free configs → HTTP `429`). Paid tiers Pro/Ultra/Mega ~$45–$169+/mo. | Unusable on free tier for real battles; expensive on RapidAPI at scale; still verify vendor sandbox guarantees. | Use RapidAPI only for quick smoke checks or low-volume beta; plan **self-hosted Judge0 on a dedicated Linux VPS** for public launch. |
| **Code Execution** | **Judge0 Self-Hosted (Docker CE)** | Free GPL-3.0 software; pay only for Linux VPS (needs cgroups/namespaces for `isolate` sandbox). | Strong isolation *when hardened* (no network access, strict CPU/mem/pid/fsize caps, firewall blocking internal metadata IPs, private API auth token). | **Recommended for production V1 launch** on a separate VPS from the API server. |

### Critical Cross-Domain Cookie Discovery
If frontend is hosted on `*.pages.dev` (or `*.vercel.app`) and API on `*.onrender.com` (or `*.up.railway.app`), they are **cross-site** domains. Modern browsers (Safari ITP, Chrome restrictions) restrict third-party `HttpOnly` cookies.
- **Production solution (required):** Put both behind a shared custom domain: `app.yourdomain.com` (frontend) and `api.yourdomain.com` (backend), so `SameSite=Lax; Secure; HttpOnly` cookies work first-party (or proxy `/api` & `/socket.io` from the same origin).
- **Local dev solution:** Vite dev server proxies `/api` and `/socket.io` to `http://localhost:4000`, keeping everything same-origin (`http://localhost:5173`).

---

## 3. Product Requirements Review — Gaps, Contradictions & Risks

Acting as Staff Architect, these subtle issues were identified in the specification and resolved below:

| # | Area | Issue / Contradiction | Proposed Resolution |
| --- | --- | --- | --- |
| 1 | **REST vs Socket.IO duplication** | Spec lists both `POST /api/matches/:id/{join,ready,run,submit}` AND Socket.IO `room:join`, `room:ready`, `code:run`, `code:submit`, while also warning "Do not implement duplicate conflicting workflows." | **Single authoritative command path:** **REST** owns all state-mutating commands (better HTTP status codes, CSRF checks, rate limiting, Zod validation, idempotency keys, TanStack Query integration). After committing to DB, the API broadcasts updates via Socket.IO. Socket.IO client→server events are limited to presence/sync (`match:reconnect`, `room:subscribe`, `room:leave`), *or* thin validated adapters that call the exact same service functions (default recommendation: REST for mutations, Socket.IO for push + reconnect + presence). |
| 2 | **State machine vs room exit/expiry** | Spec defines `WAITING → COUNTDOWN → LIVE → FINISHED` and also requires "Expired room" test, leaving before start, and forfeit on disconnect. | Keep the 4 primary match states and add **`CANCELLED`** and **`EXPIRED`** (for rooms never entering `LIVE`) plus an explicit **`endReason`** enum on `Match` (`ACCEPTED_SOLUTION`, `TIMEOUT_PROGRESS`, `TIMEOUT_DRAW`, `DISCONNECT_FORFEIT`, `ROOM_EXPIRED`, `CANCELLED`). Reject invalid transitions via a centralized transition table. |
| 3 | **Race-free `sequenceNumber` allocation** | Under concurrent requests, `MAX(sequenceNumber) + 1` causes collisions. | Add `nextSubmissionSeq Int @default(1)` on `Match`. Atomically increment via `UPDATE "Match" SET "nextSubmissionSeq" = "nextSubmissionSeq" + 1 WHERE id = $1 RETURNING "nextSubmissionSeq"` (or row lock `SELECT ... FOR UPDATE`) inside the submission-creation transaction, plus `@@unique([matchId, sequenceNumber])`. |
| 4 | **Head-of-line blocking in ordered winner resolution** | Waiting for an earlier submission to finish judging is essential, but a stalled Judge0 request could freeze the match forever. | Enforce a hard per-submission judging SLA (`JUDGE_TIMEOUT_MS`, e.g., 30s). On timeout/outage, mark submission `JUDGE_ERROR` (or `INTERNAL_ERROR`), emit error feedback, and unblock the next `sequenceNumber`. |
| 5 | **Submissions right before timeout (`endsAt`)** | Player submits at `14:59.5`; judging takes 3s; timer fires at `15:00.0`. Should the valid pre-deadline submission count? | Yes. Only accept submissions with server `receivedAt <= endsAt`. When `endsAt` passes, block new submissions and enter a short internal finalization drain (`finalizing` flag / up to 30s grace window) to finish judging already-received submissions before comparing `bestPassed` on timeout. |
| 6 | **Judge0 API quota burn & batching** | Evaluating 10 test cases individually = 10 API calls per submit. RapidAPI free tier (50/day) breaks after ~2 matches. | Use Judge0 **batch submission endpoint** (`POST /submissions/batch`) with **base64 encoding** to avoid JSON/UTF-8 issues. Cap hidden test cases thoughtfully (e.g., 6–10 per problem) and enforce per-user cooldown (e.g., 2s Run, 3s Submit) + max submissions per match (e.g., 20). |
| 7 | **Judge0 Language IDs vary by instance** | Hardcoding `71` / `54` breaks across CE versions (`71`, `92`, `100`, `109` for Python; `54`, `105` for C++). | Configure via env vars (`JUDGE0_PYTHON_LANG_ID`, `JUDGE0_CPP_LANG_ID`) and verify against `GET /languages` at startup/health check. Note C++17 compilation compatibility. |
| 8 | **Multi-tab disconnect false positives** | User opens match in two tabs and closes one — naive socket disconnect starts the 60s forfeit timer incorrectly. | Track active socket IDs in a per-`(matchId, userId)` `Set<string>`. Start the 60s disconnect timer only when the **last** socket closes; cancel it immediately on any reconnect. |
| 9 | **Match state after server restart** | In-memory timers (`setTimeout` for countdown, match end, disconnect forfeit) and in-memory queue vanish on restart/deploy. | On API startup, run a **reconciliation routine**: (1) resume `COUNTDOWN`→`LIVE` or `LIVE`→`FINISHED` timers from DB timestamps, (2) expire stale `WAITING` rooms, (3) re-enqueue pending `QUEUED`/`JUDGING` submissions (with idempotent DB updates). Document Redis/BullMQ migration path for multi-instance scaling. |
| 10 | **Problem starter templates & output checking** | Spec mentions Python 3 and C++17 editors, input/output format, examples, and test cases, but doesn't specify starter code, output normalization, or stdin/stdout contract. | V1 problems use standard **stdin/stdout** competitive programming format (exact match with Judge0). Add `starterCode` (JSON map `{ python, cpp }`), `inputFormat`, `outputFormat`, and `outputComparison` (`TRIM_LINES` default) on `Problem`. |
| 11 | **Refresh token hashing** | Spec says secure hashing for passwords and `tokenHash` for `RefreshSession`. | Use **bcryptjs** (cost 12) for passwords; use **SHA-256** (with CSPRNG 32-byte opaque token) for `RefreshSession.tokenHash` so lookups are O(1) indexed and secure. Implement **token rotation + reuse detection** (revoking all sessions in the family if an already-rotated token is replayed). |
| 12 | **Hidden test leakage via `total` or errors** | Even without sending inputs/outputs, verbose Judge0 diffs or `expected_output` could leak hidden cases. | For `isHidden = true` cases, return **only** aggregate `passed`, `total`, overall `verdict`, and per-case non-sensitive status (`PASSED`/`FAILED`/`TLE`/`MLE`/`RE`/`CE`) without inputs, expected outputs, actual stdout, or test case DB IDs. Return full I/O diff **only** for public sample cases during Run. |
| 13 | **Local code persistence & language switching** | Refreshing the page mid-battle shouldn't wipe the user's unsent code. | Persist drafts in `localStorage` keyed by `cba:draft:${userId}:${matchId}:${language}` with debounced writes, clearing drafts after match end/cleanup. Also allow restoring last submitted code from server history. |
| 14 | **Timeout tie-breaker & disconnect forfeit** | Spec says equal progress → draw on timeout, and forfeit if disconnected >60s. What if *both* players disconnect simultaneously >60s? | If both players remain disconnected past their grace window (or match hits `endsAt`), compare `bestPassed` (equal → `TIMEOUT_DRAW`). If only one player exceeds 60s disconnected while the other is connected, the connected player wins with `endReason = DISCONNECT_FORFEIT`. |
| 15 | **Unaddressed V1 operational items** | No password reset / email verification flow specified; no privacy/ToS banner; no account deletion. | Document honestly in `docs/SECURITY.md` as known V1 limitations (pre-public-launch follow-ups). Do not bloat V1 with SMTP dependencies unless requested. |

---

## 4. Refined Monorepo Architecture

```text
code_battle_arena/
├── apps/
│   ├── web/                          # React + Vite + TS strict + Tailwind SPA
│   │   ├── public/_redirects         # Cloudflare Pages SPA fallback
│   │   ├── index.html
│   │   └── src/
│   │       ├── app/                  # Router, QueryClient, Auth/Socket providers
│   │       ├── pages/                # 14 required pages (Landing, Auth, Dashboard, Rooms, Battle, Result, History, Detail, Profile, 404, Error)
│   │       ├── components/           # Design system primitives (Button, Card, Modal, Skeleton, Badge, Toast, ErrorBoundary)
│   │       ├── features/
│   │       │   ├── auth/
│   │       │   ├── dashboard/
│   │       │   ├── rooms/
│   │       │   ├── battle/           # Monaco wrapper, Problem panel, Output panel, Synced timer
│   │       │   └── history/
│   │       ├── hooks/                # useServerTimer, useSocket, useCodeDraft, useConfirm
│   │       ├── services/             # Typed fetch/API client (with automatic refresh retry)
│   │       ├── stores/               # Zustand (active room/socket UI state, draft prefs)
│   │       ├── styles/               # Tailwind config & design tokens
│   │       └── test/                 # Vitest + React Testing Library specs
│   │
│   └── api/                          # Node.js 22 + Express + TS strict + Socket.IO
│       └── src/
│           ├── config/               # Zod-validated env config, logger (Pino), prisma client
│           ├── middleware/           # auth, csrfOrigin, rateLimit, validate, errorHandler, securityHeaders
│           ├── modules/
│           │   ├── auth/             # signup, login, logout, refresh, me
│           │   ├── users/            # profile read/update, real aggregated stats
│           │   ├── problems/         # list/detail (public test cases only)
│           │   ├── matches/          # create, join, leave, ready, list/detail, submissions, run, submit
│           │   └── health/           # /health (DB + judge config readiness)
│           ├── services/
│           │   ├── match-engine/     # State machine, timers, ordered winner resolver, recovery
│           │   └── judge/
│           │       ├── judge.interface.ts
│           │       ├── judge0.provider.ts
│           │       ├── mock.provider.ts
│           │       ├── judge.service.ts
│           │       └── judge.queue.ts
│           ├── sockets/              # Authenticated Socket.IO setup, presence map, emitters
│           ├── utils/                # roomCode, tokens, password, errors, outputCompare
│           ├── tests/                # Vitest unit/integration specs
│           ├── app.ts                # Express app factory (testable without listen)
│           └── server.ts             # HTTP + Socket.IO boot, reconciliation, graceful shutdown
│
├── packages/
│   └── shared/                       # Shared TS contracts (zero Node/DOM deps)
│       └── src/
│           ├── enums.ts              # MatchStatus, EndReason, Verdict, Language, Difficulty, ConnectionStatus
│           ├── schemas/              # Zod schemas for auth, users, problems, matches, sockets
│           ├── events.ts             # Typed Socket.IO ServerToClient / ClientToServer event maps
│           └── types.ts              # API envelope & DTO types
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                       # Curated starter problems (Easy/Medium) w/ public + hidden tests
│
├── e2e/                              # Playwright end-to-end test suite
│   ├── tests/
│   └── playwright.config.ts
│
├── docs/
│   ├── MASTER_IMPLEMENTATION_PLAN.md # This document
│   ├── ARCHITECTURE.md               # Finalized as-built architecture (updated as phases land)
│   ├── API.md                        # REST endpoint & error reference
│   ├── DATABASE.md                   # Schema, indexes, migration guide
│   ├── SECURITY.md                   # Threat model, sandbox assumptions, residual risks
│   └── DEPLOYMENT.md                 # Cloudflare Pages + Render/Railway + Neon + Judge0 VPS
│
├── docker-compose.yml                # Optional local Postgres + dev stack docs (Judge0 template commented/separate)
├── .env.example
├── .gitignore
├── package.json                      # npm workspaces root
├── tsconfig.base.json
├── eslint.config.js
├── README.md
└── AGENTS.md
```

**Why this refinement?**
- Putting `packages/shared` as a pure workspace package built with `tsc` (or imported via TS exports) ensures both Vite (`apps/web`) and Node (`apps/api`) share exact Zod schemas, DTOs, and Socket.IO event types with zero drift.
- Separating `app.ts` from `server.ts` makes Express integration tests (`supertest`) clean and fast.
- Adding `mock.provider.ts` alongside `judge0.provider.ts` enables deterministic tests for CE, RE, TLE, MLE, WA, AC, outages, and race conditions without burning Judge0 quota or requiring Docker locally.

---

## 5. Initial Database Architecture (Prisma / PostgreSQL)

### Enums
- `Difficulty`: `EASY`, `MEDIUM`, `HARD`
- `Language`: `PYTHON3`, `CPP17`
- `MatchStatus`: `WAITING`, `COUNTDOWN`, `LIVE`, `FINISHED`, `CANCELLED`, `EXPIRED`
- `EndReason`: `ACCEPTED_SOLUTION`, `TIMEOUT_PROGRESS`, `TIMEOUT_DRAW`, `DISCONNECT_FORFEIT`, `ROOM_EXPIRED`, `CANCELLED`
- `ConnectionStatus`: `CONNECTED`, `DISCONNECTED`
- `Verdict`: `QUEUED`, `JUDGING`, `ACCEPTED`, `WRONG_ANSWER`, `TIME_LIMIT_EXCEEDED`, `MEMORY_LIMIT_EXCEEDED`, `COMPILATION_ERROR`, `RUNTIME_ERROR`, `JUDGE_ERROR`

### Core Models & Integrity Rules

```prisma
model User {
  id           String   @id @default(cuid())
  username     String   @unique @db.VarChar(24)
  email        String   @unique @db.VarChar(255)
  passwordHash String
  rating       Int      @default(1200) // Reserved for Version 2
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  refreshSessions RefreshSession[]
  hostedMatches   Match[]          @relation("MatchHost")
  wonMatches      Match[]          @relation("MatchWinner")
  matchPlayers    MatchPlayer[]
  submissions     Submission[]

  // Store normalized lowercase email/username on write (or citext extension)
}

model Problem {
  id                 String     @id @default(cuid())
  title              String     @db.VarChar(120)
  slug               String     @unique @db.VarChar(120)
  statement          String     @db.Text
  inputFormat        String     @db.Text
  outputFormat       String     @db.Text
  constraints        String     @db.Text
  difficulty         Difficulty
  timeLimitMs        Int        @default(2000)
  memoryLimitMb      Int        @default(256)
  supportedLanguages Language[] @default([PYTHON3, CPP17])
  starterCode        Json       // { PYTHON3: string, CPP17: string }
  examples           Json       // Array<{ input, output, explanation? }>
  createdAt          DateTime   @default(now())
  updatedAt          DateTime   @updatedAt

  testCases TestCase[]
  matches   Match[]

  @@index([difficulty])
}

model TestCase {
  id             String   @id @default(cuid())
  problemId      String
  orderIndex     Int
  input          String   @db.Text
  expectedOutput String   @db.Text
  isHidden       Boolean  @default(true)
  points         Int      @default(1)
  createdAt      DateTime @default(now())

  problem Problem @relation(fields: [problemId], references: [id], onDelete: Cascade)

  @@unique([problemId, orderIndex])
  @@index([problemId, isHidden])
}

model Match {
  id                String      @id @default(cuid())
  roomCode          String      @unique @db.VarChar(16)
  hostId            String
  problemId         String
  status            MatchStatus @default(WAITING)
  endReason         EndReason?
  nextSubmissionSeq Int         @default(1) // Atomic sequence allocator
  waitingExpiresAt  DateTime    // e.g., createdAt + 30 min
  countdownEndsAt   DateTime?
  startedAt         DateTime?
  endsAt            DateTime?   // startedAt + 15 min
  finishedAt        DateTime?
  winnerId          String?
  createdAt         DateTime    @default(now())
  updatedAt         DateTime    @updatedAt

  host        User          @relation("MatchHost", fields: [hostId], references: [id])
  winner      User?         @relation("MatchWinner", fields: [winnerId], references: [id])
  problem     Problem       @relation(fields: [problemId], references: [id])
  players     MatchPlayer[]
  submissions Submission[]

  @@index([status, endsAt])
  @@index([status, waitingExpiresAt])
  @@index([createdAt])
}

model MatchPlayer {
  id               String           @id @default(cuid())
  matchId          String
  userId           String
  isReady          Boolean          @default(false)
  bestPassed       Int              @default(0)
  bestTotal        Int              @default(0)
  ratingChange     Int              @default(0) // Reserved for Version 2
  connectionStatus ConnectionStatus @default(CONNECTED)
  disconnectedAt   DateTime?
  joinedAt         DateTime         @default(now())
  updatedAt        DateTime         @updatedAt

  match Match @relation(fields: [matchId], references: [id], onDelete: Cascade)
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([matchId, userId])
  @@index([userId, joinedAt])
}

model Submission {
  id             String    @id @default(cuid())
  matchId        String
  userId         String
  language       Language
  code           String    @db.Text
  verdict        Verdict   @default(QUEUED)
  passed         Int       @default(0)
  total          Int       @default(0)
  sequenceNumber Int
  receivedAt     DateTime  @default(now())
  judgedAt       DateTime?
  executionTime  Int?      // max or sum ms reported by judge
  memoryUsed     Int?      // peak KB reported by judge
  errorMessage   String?   @db.Text // sanitized CE/RE summary (no hidden test data)
  isEligible     Boolean   @default(true) // false if invalidated/post-deadline

  match Match @relation(fields: [matchId], references: [id], onDelete: Cascade)
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([matchId, sequenceNumber])
  @@index([matchId, verdict, sequenceNumber])
  @@index([matchId, userId, receivedAt])
}

model RefreshSession {
  id        String    @id @default(cuid())
  userId    String
  familyId  String    // Detects token reuse across rotation chain
  tokenHash String    @unique @db.VarChar(64) // SHA-256 hex
  expiresAt DateTime
  revokedAt DateTime?
  userAgent String?   @db.VarChar(255)
  ipAddress String?   @db.VarChar(64)
  createdAt DateTime  @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, revokedAt])
  @@index([familyId])
  @@index([expiresAt])
}
```

### Key Database Guarantees
1. **Unique room codes:** Cryptographically random uppercase Base32/alphanumeric code (`crypto.randomBytes`, 8 chars from unambiguous alphabet, ~1 trillion combinations), `UNIQUE` constraint + collision retry loop.
2. **At most 2 players per match:** Enforced inside a DB transaction using `SELECT ... FOR UPDATE` on `Match` row before inserting `MatchPlayer`.
3. **One winner per match:** Finalization executes `UPDATE "Match" SET status='FINISHED', "winnerId"=..., "endReason"=..., "finishedAt"=NOW() WHERE id=$1 AND status='LIVE'` and checks `affectedRows === 1`.
4. **Ordered submissions:** `nextSubmissionSeq` incremented atomically inside `Match` row lock + `UNIQUE (matchId, sequenceNumber)`.
5. **Migrations:** Always `prisma migrate dev` locally and `prisma migrate deploy` in production. Never `db push` in prod.

---

## 6. Frontend / Backend Contracts

### REST API Envelope
Consistent response shape for all endpoints:
```ts
// Success
{ ok: true, data: T, meta?: { page: number, pageSize: number, total: number, totalPages: number } }
// Error
{ ok: false, error: { code: string, message: string, details?: unknown } }
```

### REST Endpoints

| Group | Method & Path | Auth | Purpose |
| --- | --- | --- | --- |
| Health | `GET /api/health` | Public | Liveness/readiness (DB ping, judge provider mode/config) |
| Auth | `POST /api/auth/signup` | Public (RL) | Register, hash password, issue access + refresh cookies |
| Auth | `POST /api/auth/login` | Public (RL) | Verify creds, rotate/issue cookies |
| Auth | `POST /api/auth/logout` | Auth | Revoke refresh session family, clear cookies |
| Auth | `POST /api/auth/refresh` | Cookie (RL) | Rotate refresh token (reuse detection), issue new access JWT |
| Auth | `GET /api/auth/me` | Auth | Current authenticated user |
| Users | `GET /api/users/me` | Auth | Profile + real computed stats (`played`, `wins`, `losses`, `draws`, `winRate`, `languages`) |
| Users | `PATCH /api/users/me` | Auth | Update allowed fields (e.g., `username` with uniqueness check) |
| Problems | `GET /api/problems` | Auth | List problems (metadata only) |
| Problems | `GET /api/problems/:slug` | Auth | Problem detail + **public** sample test cases only |
| Matches | `GET /api/matches` | Auth | Paginated match history (`?outcome=win|loss|draw&page=1&pageSize=10`) |
| Matches | `POST /api/matches` | Auth (RL) | Create private room (`WAITING`), pick random or chosen problem |
| Matches | `GET /api/matches/:id` | Member | Room/match state (server timestamps, players, problem if authorized, no hidden tests) |
| Matches | `GET /api/matches/code/:roomCode` | Auth | Preview room metadata to join via invite link (no problem leak before join) |
| Matches | `POST /api/matches/:id/join` | Auth (RL) | Join by match ID or invite flow (enforces max 2 players, valid status, not expired) |
| Matches | `POST /api/matches/:id/leave` | Member | Leave `WAITING`/`COUNTDOWN` room cleanly (if host leaves, promote other player or cancel) |
| Matches | `POST /api/matches/:id/ready` | Member | Toggle ready state; if both ready, transition `WAITING → COUNTDOWN → LIVE` |
| Matches | `GET /api/matches/:id/submissions` | Member | User's own submissions for the match (never opponent's code before match end; sanitized summaries) |
| Matches | `POST /api/matches/:id/run` | Member (RL) | Execute code against **public** sample cases only (no DB submission / no winner) |
| Matches | `POST /api/matches/:id/submit` | Member (RL) | Persist `Submission` w/ atomic `sequenceNumber` & `receivedAt`, enqueue judging |

*(RL = endpoint-specific rate limiting. Note: `roomCode` join can also accept `POST /api/matches/join` with `{ roomCode }` to simplify the Join Room form cleanly.)*

### Socket.IO Events (Authenticated Handshake via HttpOnly Access Cookie)

**Design principle:** REST performs all durable state mutations; Socket.IO authenticates membership, tracks multi-tab presence, syncs state on reconnect, and broadcasts real-time updates.

**Client → Server:**
- `room:subscribe` `{ matchId }` → verifies membership, joins socket room, returns ack with latest `RoomStateDTO`
- `room:leave` `{ matchId }` → unsubscribes socket (does *not* forfeit unless REST leave or grace window expires)
- `match:reconnect` `{ matchId }` → verifies membership, cancels disconnect timer, returns authoritative `RoomStateDTO` + `serverNow`

*(If a client also emits `room:create`, `room:join`, `room:ready`, `code:run`, `code:submit` in future integrations, they are intentionally kept out of V1 duplicate paths so REST stays the single source of truth. **Wait — confirm with user during review** if you strongly prefer Socket.IO command emits instead of REST; REST + WS push is cleaner, easier to test, and avoids dual workflows.)*

**Server → Client:**
- `room:state` — full authoritative snapshot (sanitized per recipient)
- `room:player-joined` — opponent joined
- `room:player-left` — player left or room cancelled/expired
- `room:ready-state` — updated ready flags
- `match:countdown` — `{ matchId, countdownEndsAt, serverNow }`
- `match:start` — `{ matchId, startedAt, endsAt, serverNow, problem }`
- `match:timer` — periodic drift-correction heartbeat `{ matchId, serverNow, endsAt }` (every 10–15s, not 1/s!)
- `match:progress` — `{ matchId, userId, bestPassed, bestTotal, status }` (no code or hidden info)
- `submission:queued` — `{ matchId, submissionId, userId, sequenceNumber, receivedAt }` (to submitter only, or minimal indicator to opponent)
- `submission:result` — full sanitized verdict/metrics to submitter; aggregate progress only to opponent
- `match:end` — `{ matchId, status, endReason, winnerId, finishedAt, players }`
- `match:error` — structured non-sensitive error event

---

## 7. Match Engine & Ordered Winner Resolution Algorithm

1. **State transitions (strict table):**
   - `WAITING` → `COUNTDOWN` (2 players connected and both `isReady = true`)
   - `WAITING` → `EXPIRED` (`now > waitingExpiresAt`)
   - `WAITING` → `CANCELLED` (last player leaves)
   - `COUNTDOWN` → `LIVE` (`now >= countdownEndsAt`, set `startedAt = now`, `endsAt = now + 15 min`)
   - `COUNTDOWN` → `WAITING` (a player un-readies or leaves; resets countdown)
   - `LIVE` → `FINISHED` (ordered winner resolved, timeout drain complete, or 60s disconnect forfeit)
2. **Ordered Winner Resolution (per match):**
   - Submissions are stored in DB with `(matchId, sequenceNumber, receivedAt)` *before* judging starts.
   - `JudgeQueue` executes submissions concurrently up to `JUDGE_CONCURRENCY` (e.g., 4), updating each `Submission` row with `verdict`, `passed`, `total`, `judgedAt`, `executionTime`, `memoryUsed`, `errorMessage`.
   - Whenever a submission finishes (or hits `JUDGE_TIMEOUT_MS`), call `evaluateMatchWinner(matchId)` inside a **serialized per-match lock / DB transaction**:
     1. Lock `Match` row (`FOR UPDATE`). If `status !== 'LIVE'`, return (idempotent no-op).
     2. Fetch all `isEligible = true` submissions ordered by `sequenceNumber ASC`.
     3. Scan from lowest `sequenceNumber` upward:
        - If `verdict` is `QUEUED` or `JUDGING` → **STOP** (wait for this earlier submission before letting any later submission win!).
        - If `verdict === 'ACCEPTED'` → **Finalize match** with `winnerId = sub.userId`, `endReason = ACCEPTED_SOLUTION`, `finishedAt = NOW()`. Break.
        - Otherwise (`WRONG_ANSWER`, `TLE`, `MLE`, `CE`, `RE`, `JUDGE_ERROR`) → continue scanning next `sequenceNumber`.
     4. If `now >= endsAt` and no remaining `QUEUED`/`JUDGING` eligible submissions exist (or grace deadline elapsed):
        - Compare `MatchPlayer.bestPassed`. Higher wins (`TIMEOUT_PROGRESS`); equal → `winnerId = null` (`TIMEOUT_DRAW`).
3. **Update `MatchPlayer.bestPassed` atomically** only if `newPassed > current bestPassed` (so a later worse submission never reduces progress).
4. **Broadcast `match:end`** *only after* the DB transaction commits.

---

## 8. Security Strategy & Threat Model

| Control | Implementation |
| --- | --- |
| Password hashing | `bcryptjs` (salt rounds 12); never return `passwordHash`. |
| Auth & sessions | Short-lived JWT access token (15 min) + rotating opaque refresh token (7 days, SHA-256 hashed in `RefreshSession`). Reuse detection revokes whole `familyId`. |
| Cookies & CSRF | `HttpOnly`, `Secure` (prod), `SameSite=Lax`, plus strict `Origin` header allowlist middleware on state-changing requests. |
| Socket auth | Verify JWT from HttpOnly cookie during `io.use()` handshake; re-verify membership on every subscribe/event. |
| Untrusted code | Strictly delegated to `JudgeProvider`. Zero local execution in Node.js. `enable_network: false`, strict CPU/wall/memory/process/output limits, max source size **64 KB**. |
| Hidden test protection | Dedicated DTO projections exclude `isHidden = true` rows entirely from public APIs; judge errors sanitized before returning. |
| Abuse & DoS | `helmet`, `cors` strict allowlist, Express JSON body limit (`256kb`), `express-rate-limit` (stricter on auth, create/join, run, submit), per-match submission cap (20/match), per-user Run/Submit cooldown. |
| Data access | All match routes verify `MatchPlayer` membership (403/404 otherwise). Parameterized Prisma queries prevent SQL injection. React escapes JSX (avoid `dangerouslySetInnerHTML`; sanitize markdown if problem statements use markdown via safe renderer like `react-markdown` without raw HTML). |
| Secrets & logging | Zod-validated env at startup (fail fast). Pino redacts `authorization`, `cookie`, `password`, `token`, `x-rapidapi-key`. Never return stack traces when `NODE_ENV=production`. |
| Honest risk disclosures | Self-hosted Judge0 requires Linux kernel sandbox verification (`isolate` + no outbound network + host firewall). Password reset & email verification are deferred beyond V1 and must be considered before open marketing launch. |

---

## 9. Testing Strategy

1. **Unit tests (Vitest — `apps/api` & `apps/web`):**
   - State machine valid/invalid transitions
   - Output comparison normalization
   - Ordered winner resolver (out-of-order Judge0 completion, earlier failure → later wins, stalled submission timeout)
   - Room code entropy & uniqueness retry
   - `useServerTimer` drift calculations & form Zod schemas
2. **Integration tests (Vitest + Supertest + real local test PostgreSQL + `MockJudgeProvider`):**
   - Auth lifecycle (signup duplicate email/username, login, refresh rotation, reuse attack detection, logout)
   - Authorization (non-member reading match/submissions, unauthorized socket handshake)
   - Room capacity (3rd player rejected under concurrent `join` requests)
   - Expired room rejection
   - Run executes public cases only; Submit evaluates hidden cases without leaking them
   - Verdict handling: `AC`, `WA`, `CE`, `RE`, `TLE` (infinite loop), `MLE`, `JUDGE_ERROR` (Judge0 outage)
   - Simultaneous submission race condition test (Player A seq 1 resolves slower than Player B seq 2 → Player A wins!)
   - Duplicate submission / double-click idempotency
   - Match timeout (`TIMEOUT_PROGRESS` and `TIMEOUT_DRAW`)
   - Disconnect 60s forfeit & multi-tab reconnect cancellation
   - Pagination & filtering on match history
3. **End-to-End tests (Playwright — `e2e/`):**
   - Full 2-browser-context battle flow: register A & B → login → A creates room → B joins via link/code → both ready → countdown & LIVE → same problem & synced timer → A runs sample tests → B submits wrong answer → A submits correct answer → match finishes → both see identical result → appears in history.
   - Negative flows: 3rd player rejected, reconnect after page refresh preserves timer & code draft, timeout/draw flow, unauthorized redirect to login.

---

## 10. Design System & UI Pages (V1)

- **Theme:** Dark charcoal/navy (`#0B0F17` canvas, `#111827` surface, `#1E293B` border), Electric Blue accent (`#3B82F6`), restrained Green (`#10B981`), restrained Red (`#EF4444`), Amber (`#F59E0B`) for countdown/pending.
- **Fonts:** `Inter` (UI) + `JetBrains Mono` (code/timers/room codes).
- **Pages (all 14 required):**
  1. Landing (`/`) — hero, how it works, feature & tech highlights, CTAs, footer (zero fake stats/testimonials)
  2. Sign Up (`/signup`)
  3. Login (`/login`)
  4. Dashboard (`/dashboard`) — welcome, real stats, recent matches, languages, quick actions & guide
  5. Create Room (`/rooms/create`)
  6. Join Room (`/rooms/join` and invite `/join/:roomCode`)
  7. Waiting Room (`/rooms/:matchId`) — invite copy/share, opponent slot, ready toggle, leave confirm
  8. Battle Screen (`/battle/:matchId`) — split pane problem/Monaco editor, language selector, Run/Submit, live opponent progress, server countdown
  9. Match Result (`/matches/:matchId/result`)
  10. Match History (`/history`) — paginated + win/loss/draw filter
  11. Match Detail (`/history/:matchId`)
  12. Profile (`/profile`)
  13. Not Found (`*`)
  14. Error Boundary / Maintenance State

---

## 11. Phased Development Roadmap & Complexity Estimates

| Phase | Scope | Key Dependencies | Complexity | Main Risks |
| --- | --- | --- | --- | --- |
| **Phase 1** | Monorepo scaffold, `packages/shared`, Prisma initial schema & migration, Auth API (cookie JWT + refresh rotation), Auth UI (Landing, Login, Signup, protected routes), security middleware & baseline tests | Local Postgres 15 | Medium | Cookie/CORS proxy config, TS workspace build wiring |
| **Phase 2** | User dashboard & profile APIs (real stats), design system components, Dashboard & Profile UI, layout shell | Phase 1 | Low–Medium | Avoiding placeholder stats |
| **Phase 3** | Problem & TestCase schema finalization, seed script (5–8 curated problems w/ Python 3 & C++17 starters + public/hidden tests), Problems API | Phase 1 | Low–Medium | Ensuring all problem test cases are verified accurate |
| **Phase 4** | Private rooms API (create/join/leave/ready/code lookup), Socket.IO auth & presence, Create/Join/Waiting Room UI, 3rd-player & expiry tests | Phases 1–3 | High | Race conditions on concurrent join, multi-tab socket presence |
| **Phase 5** | Battle Screen UI, Monaco Editor (Python 3 & C++17), `localStorage` draft persistence, synchronized server countdown timer, responsive layout | Phase 4 | Medium–High | Monaco bundle size/workers in Vite, mobile usability |
| **Phase 6** | `JudgeProvider` interface, `MockJudgeProvider`, `Judge0Provider` (batch + base64 + limits), `JudgeQueue`, Run & Submit APIs, hidden-test protection, error handling | Phases 3–5 | High | Judge0 rate limits/timeouts/base64 quirks, sanitization |
| **Phase 7** | Full Match Engine state machine, atomic `sequenceNumber`, ordered winner resolver, timeout grace drain, disconnect 60s forfeit, startup recovery, Match Result UI, race-condition tests | Phase 6 | Very High | Concurrency bugs, head-of-line blocking, restart recovery |
| **Phase 8** | Reconnection UX & edge cases, Match History (paginated + filters), Match Detail page, Playwright E2E suite (full 2-player battle + negative cases) | Phase 7 | High | Flaky E2E timing around countdown/reconnect |
| **Phase 9** | UI polish, loading skeletons, empty/error states, confirmation modals, keyboard shortcuts, WCAG accessibility pass, mobile responsive pass | Phase 8 | Medium | Battle screen split-pane ergonomics on small screens |
| **Phase 10** | Full security audit, dependency audit (`npm audit`), load/smoke checks, complete `docs/` (`ARCHITECTURE`, `API`, `DATABASE`, `SECURITY`, `DEPLOYMENT`), `README.md`, `docker-compose.yml` | Phase 9 | Medium | Unresolved sandbox/header/cookie gaps |
| **Phase 11** | Production provisioning (Neon, Cloudflare Pages, Render Starter/Railway, custom domain, Judge0 VPS), migrations, seed, live 2-device battle verification | Phase 10 + hosting accounts | High | Cross-domain cookies, cold starts, Judge0 sandbox hardening |

**Execution-phase mapping (approved handoff):** The approved delivery phases map to this roadmap as follows — Phase 1 = roadmap Phase 1; Phase 1.5 = security/baseline hardening; Phase 2 (Private 1v1 Rooms) = roadmap Phase 4 (plus Dashboard UI portion of Phase 2); Phase 2.5 = adversarial audit & hardening of Phases 1–2; **Phase 3 (Competitive Battle Engine)** = roadmap Phases 3, 5, 6, 7 (problems, battle screen/editor, JudgeProvider, match engine state machine), to be planned and approved separately. Roadmap Phases 8–11 follow thereafter.

*(Version 2 roadmap — Quick Match, Elo `K=32`, leaderboard, friends, reactions, tournaments, spectator mode, extra languages, daily challenges, analytics, public profiles — starts ONLY after Phase 11 passes the V1 Definition of Done.)*

---

## 12. V1 Definition of Done Checklist

- [ ] Secure signup, login, logout, refresh rotation, protected REST & Socket.IO
- [ ] Private room create/join/invite link, max 2 players enforced atomically, room expiry
- [ ] Both players see same problem and server-synchronized 15-minute timer
- [ ] Monaco Editor works for Python 3 and C++17 with draft persistence
- [ ] Run executes public sample cases only; Submit executes hidden cases securely without leakage
- [ ] Handles AC, WA, CE, RE, TLE, MLE, and Judge0 outage cleanly
- [ ] Simultaneous submissions resolved strictly by server `sequenceNumber` (never Judge0 arrival order)
- [ ] At most one winner recorded per match (transaction-safe, idempotent)
- [ ] 60s reconnect window, multi-tab safety, timeout progress winner & draw
- [ ] Paginated match history & detail pages backed by PostgreSQL
- [ ] Unit, integration, race-condition, and Playwright E2E tests pass
- [ ] Security audit completed; no critical unresolved issues; honest residual risk documentation
- [ ] Production DB migrated, app deployed, live 2-device battle verified
- [ ] `README.md` and `docs/DEPLOYMENT.md` complete

---

## 13. Decisions Needed Before Phase 1 Approval

Please review and confirm:
1. **Command channel choice:** OK with **REST as the single authoritative command path** (mutations) + **Socket.IO for authenticated push broadcasts, presence, and reconnect sync**?
2. **Package manager:** OK with **npm workspaces** (already installed, no pnpm install needed)?
3. **Local PostgreSQL credentials:** Should Phase 1 create `code_battle_arena_dev` and `code_battle_arena_test` on your running Homebrew PostgreSQL 15?
4. **Judge0 strategy:** OK building `MockJudgeProvider` + `Judge0Provider` in Phase 6 so all automated tests run deterministically without Docker locally, and configuring a real Judge0 endpoint/VPS for live verification?
5. **Frontend hosting preference:** OK targeting **Cloudflare Pages** (allows commercial use, unlimited static bandwidth) alongside **Render Starter ($7/mo)** or **Railway** for the always-on API/WebSocket server, and **Neon** for PostgreSQL?
6. **Approval to proceed to Phase 1** (Project setup, shared contracts, Prisma schema/migration, and authentication).

---

## 14. Approved Decisions & Judge Timeout / Retry Semantics

**Approved on:** `2026-12-25` (Phase 1 approved; later phases require separate approval)

1. **Command channel:** REST is authoritative for all state-changing commands; Socket.IO is used strictly for real-time push broadcasts, presence tracking, and reconnect synchronization.
2. **Package manager:** `npm workspaces`.
3. **Local databases:** `code_battle_arena_dev` and `code_battle_arena_test` created on local PostgreSQL 15.19.
4. **Judge adapters:** `MockJudgeProvider` and `Judge0Provider` as separate adapters under `services/judge/` (implemented in Phase 6). Isolation is never compromised for cost savings.
5. **Hosting baseline:** Cloudflare Pages (frontend), always-on backend host (Render Starter or Railway), Neon PostgreSQL initially — reassessed prior to production deployment (Phase 11).
6. **Match engine & security:** Atomic `nextSubmissionSeq` + ordered winner resolution; `HttpOnly` cookie auth with refresh rotation, CSRF origin validation, strict CORS, and authenticated WebSockets.
7. **Scope:** Version 2 features remain strictly excluded.

### Exact Judge Timeout & Retry Semantics (Normative for Phases 6–7)
To guarantee that **no unresolved or timed-out earlier submission can block winner resolution indefinitely**:

- **Per-submission judging SLA (`JUDGE_TIMEOUT_MS = 30000`):** Every queued submission gets an explicit wall-clock deadline starting when dispatched to the judge adapter.
- **Transient retry policy (safe & idempotent only):**
  - Retryable errors: network reset, HTTP `502`/`503`/`504`, or connection timeout *before* execution completes.
  - Max retries: **2 attempts total** (initial + 1 retry) with jittered backoff (`1000ms` base), bounded strictly inside `JUDGE_TIMEOUT_MS`.
  - Non-retryable errors: HTTP `4xx` (except transient `429` if remaining SLA allows 1 short backoff), compilation error, runtime error, TLE/MLE, wrong answer, malformed response.
  - **Idempotency:** Retries update the existing `Submission` row conditionally (`WHERE id = $1 AND verdict IN ('QUEUED', 'JUDGING')`) and never allocate a new `sequenceNumber`.
- **Deadline exhaustion / stalled submission:**
  - When `JUDGE_TIMEOUT_MS` elapses without a terminal verdict (including after a server restart reconciler finds a `JUDGING` row older than `JUDGE_TIMEOUT_MS`), transition the row to terminal `verdict = 'JUDGE_ERROR'`, set `judgedAt = NOW()`, set sanitized `errorMessage = 'Execution timed out at judge service. Please retry.'`, and immediately invoke `evaluateMatchWinner(matchId)`.
  - Because `JUDGE_ERROR` is terminal and non-`ACCEPTED`, the ordered winner resolver immediately advances to the next `sequenceNumber` so a later eligible `ACCEPTED` submission is **never blocked indefinitely**.
- **Post-`endsAt` drain window (`FINALIZATION_GRACE_MS = 30000`):**
  - Submissions with server `receivedAt <= endsAt` are eligible during timeout drain.
  - If any pre-deadline submission is still `QUEUED`/`JUDGING` when `endsAt` passes, wait at most `FINALIZATION_GRACE_MS`; any still-unresolved submission at the grace deadline is finalized as `JUDGE_ERROR`, then timeout comparison runs deterministically.
