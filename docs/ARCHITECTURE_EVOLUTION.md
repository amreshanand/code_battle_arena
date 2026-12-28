# Code Battle Arena — Architecture Evolution

## 1. Current Verified Architecture (V1)
- **Monorepo:** npm workspaces (`packages/shared`, `apps/api`, `apps/web`).
- **Shared Contracts (`packages/shared`):** Zod v4 schemas, enums, DTO types, and Socket.IO event names — single source of truth.
- **API (`apps/api`):** Express + TypeScript strict mode + Prisma 6 + PostgreSQL.
  - Modules: `auth`, `users`, `problems`, `matches`, `admin`, `health`.
  - Authoritative REST mutations; Socket.IO for authenticated push broadcasts, presence, and reconnect sync.
  - Judging via `JudgeProvider` (`MockJudgeProvider` in dev/CI, `Judge0Provider` in prod; `mock` blocked when `NODE_ENV=production`).
  - Bounded in-process `JudgeQueue` and rate limiters.
- **Web (`apps/web`):** React 18, Vite 5, React Router 7, TanStack Query, Tailwind CSS, lazy-loaded Monaco Editor.
- **Database (`prisma/schema.prisma`):** 4 additive migrations (`init`, `nullable_match_problem`, `phase3_battle_engine`, `phase5_admin_panel`).

## 2. Scaling & Reliability Path

```mermaid
flowchart LR
  Web["apps/web (Cloudflare Pages / Static)"] -->|"HTTPS + WSS"| API1["apps/api Replica 1"]
  Web -->|"HTTPS + WSS"| API2["apps/api Replica N (Phase 6)"]
  API1 --> PG[("PostgreSQL (Primary)")]
  API2 --> PG
  API1 --> Redis[("Redis (Phase 2/6: Presence, Adapter, Rate Limit, Queue)")]
  API2 --> Redis
  API1 --> Worker["Judge Worker (BullMQ)"]
  API2 --> Worker
  Worker --> Judge0["Isolated Judge0 CE VPS"]
```

## 3. Targeted Technical Debt & Safe Upgrade Plan
1. **In-memory state → Redis (before `>1` API replica):**
   - `PresenceRegistry`, `socketSessions`, `socketRateLimit`, cooldown maps, and `JudgeQueue` are currently process-local.
   - Introduce `@socket.io/redis-adapter`, Redis-backed rate limits, and BullMQ durable judge jobs when horizontal scaling is required.
2. **Prisma CLI advisory (`deepmerge-ts <8.0.0`):**
   - Currently the only `npm audit --omit=dev` finding (CLI/config-time only, zero browser runtime exposure). Schedule a controlled Prisma major upgrade in a dedicated branch.
3. **Database Schema Additions (Additive Only):**
   - Never modify existing applied migrations.
   - Phase 1 (Settings): `UserPreference`.
   - Phase 2 (Competitive): activate dormant `User.rating` & `MatchPlayer.ratingChange`, add `RatingHistory`, `Season`, `MatchQueueEntry`.
   - Phase 3 (Learning/Progression): `Topic`, `ProblemTopic`, `Bookmark`, `DailyChallenge`, `XpEvent`, `Achievement`, `UserAchievement`.
   - Phase 4 (Social): `Friendship`, `Message`, `Club`, `ClubMember`, `UserReport`, `Notification`.
   - Phase 5 (Tournaments): `Tournament`, `TournamentEntry`, `TournamentMatch`.
4. **Admin & Operational Hardening:**
   - Every new feature's administrative controls extend `apps/api/src/modules/admin/*` behind `requireAuth` + `requireAdmin` and record `AdminAuditLog` entries.
   - Maintain `pg_advisory_xact_lock` for last-active-admin safety and conditional `updateMany` for terminal state immutability.

## 4. Security Invariants (Never Violated Across Any Phase)
- Untrusted user code is **never** executed inside the Node.js API process.
- Hidden test cases, hidden outputs, emails, tokens, and live opponent source code are **never** leaked to unauthorized clients.
- Winner selection, timers, ratings, XP, and achievements are **always** computed server-side inside transactions.
- Destructive or privileged actions always require server-side RBAC verification and produce audit records.
