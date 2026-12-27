# Architecture — Code Battle Arena (Version 1)

## Monorepo Layout

- `packages/shared` — Shared Zod schemas, enums (`MatchStatus`, `EndReason`, `Verdict`, `Language`, `Difficulty`), DTO types, and typed Socket.IO event maps. Zero Node or DOM dependencies.
- `apps/api` — Express 4 REST API + Socket.IO server + Prisma ORM + match engine + judge queue/providers.
- `apps/web` — React 18 + Vite 5 + Tailwind CSS SPA with lazy-loaded battle workspace (`@monaco-editor/react`) and results page.
- `prisma/` — Schema, additive migrations, and idempotent `seed.ts`.
- `e2e/` — Playwright desktop (`1280×800`) and mobile (`390×844`) end-to-end specs.

## Core Design Principles

1. **Single authoritative command path:** All state mutations go through authenticated REST endpoints (`apps/api`). Socket.IO handles authenticated real-time push broadcasts, presence tracking, and reconnect state sync.
2. **Server-authoritative match lifecycle:** `WAITING → COUNTDOWN → LIVE → FINISHED` (plus `EXPIRED` / `CANCELLED`), protected by PostgreSQL row locks (`SELECT ... FOR UPDATE`) and conditional updates.
3. **Race-free winner resolution:** Submissions receive an atomic `sequenceNumber` and immutable `receivedAt` inside a DB transaction **before** enqueueing judging. Winners resolve strictly in `sequenceNumber` order — never by Judge0 callback arrival order.
4. **Isolated code execution:** User code is never executed inside the Node.js API process. Execution flows through `JudgeProvider` (`MockJudgeProvider` for local/CI, `Judge0Provider` for isolated production execution).
5. **Startup reconciliation:** On boot, `server.ts` calls `reconcileMatches()` to recover overdue countdowns, live timeouts, disconnect forfeits, and stale waiting rooms.

## Single-Instance V1 Boundary

Process-local in-memory structures (`PresenceRegistry`, `socketSessions`, `socketRateLimit`, `JudgeQueue`, and pruned cooldown maps) are safe for a **single always-on API instance**. Before scaling horizontally (`>1` replica), introduce Redis (`@socket.io/redis-adapter`, shared rate limiting/revocation, and BullMQ).
