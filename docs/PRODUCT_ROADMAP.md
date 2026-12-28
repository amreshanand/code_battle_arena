# Code Battle Arena — Product Roadmap

> Dependency-aware evolution from the verified V1 platform toward a full competitive programming ecosystem.
> Work proceeds strictly one verified vertical slice at a time. Nothing is advertised as live until backend, authorization, and tests pass.

## Priority Legend
- **P0:** Core reliability, security, and production launch blockers.
- **P1:** Essential competitive experience and core discovery UX.
- **P2:** Social, learning retention, and progression features.
- **P3:** Advanced ecosystem, scale-out, and tournament features.

---

## Phase 0 — Audit & Foundation *(Current)*
- Full repository, schema, security, Admin Panel, and UX audit.
- Documentation suite: `PRODUCT_VISION.md`, `PRODUCT_ROADMAP.md`, `UX_DESIGN_SYSTEM.md`, `FEATURE_MATRIX.md`, `ARCHITECTURE_EVOLUTION.md`.
- Pre-launch hardening: last-active-admin advisory lock (`pg_advisory_xact_lock`), atomic `forceCancelAdminMatch`, CI workflow (`.github/workflows/ci.yml`).
- **Exit Gate:** All checks green (`typecheck`, `lint`, `build`, API 15/15 files, Web 6/6 files).

## Phase 1 — Premium Core Experience *(P0 / P1)*
- **Vertical Slice 1 (implemented in this session):** **Practice Problem Explorer (`/problems`)** wired to real `GET /api/problems` & `GET /api/problems/:slug` endpoints — search, difficulty filter, language display, and clean problem statement/example preview drawer with zero hidden-test leakage.
- **Vertical Slice 2:** Dashboard & Navigation refinement (quick actions, active-room resume banner, consistent mobile nav).
- **Vertical Slice 3:** **User Preferences & Settings (`/settings`)** — persisted theme (dark/light/system), editor theme/font-size/tab width, sound/reduced-motion controls, privacy visibility.
- **Vertical Slice 4:** **Admin Panel UI Parity** — inline Edit Test Case form (backend `PATCH /api/admin/test-cases/:id` already exists), accessible confirmation modal replacing `window.confirm()`.
- **Vertical Slice 5:** **Battle Workspace Enhancements** — custom input runner, fullscreen mode, one-click Rematch on `MatchResultPage`, view-own-submitted-code modal.

## Phase 2 — Competitive Ecosystem *(P1)*
- **Elo Rating & Divisions:** Transactional Elo updates inside match finalization (activating dormant `User.rating` and `MatchPlayer.ratingChange`), protected against duplicate processing; rating history table.
- **Quick Match / Ranked / Unranked Queue:** Redis-backed (or DB-backed single-instance) matchmaking queue by mode, difficulty, and rating band.
- **Seasonal Leaderboards:** Real paginated global & division leaderboards derived from persisted ratings/seasons.
- **Advanced Match Formats:** Blitz (5-min), Custom Arena rules, Best of 3 / Best of 5 series.

## Phase 3 — Learning & Progression *(P2)*
- **Problem Taxonomy:** `Topic` / `ProblemTopic` tags, `Bookmark`, `ProblemAttempt` derived from real submissions, solved/unsolved filters.
- **Daily Challenge & Code Streak:** Server-UTC streak calculation with fair streak-freeze/recovery rules.
- **Structured Roadmaps & Editorials:** Beginner DSA, Interview Prep paths, hints, and post-solve editorials.
- **XP, Levels, Quests & Achievements:** Server-verified event ledger (`XpEvent`, `Achievement`, `UserAchievement`) — zero client-trusted XP claims.
- **Personal Coach (Optional):** Weak-topic recommendations from real verdict/topic history; rate-limited AI hints with strict prompt guardrails (never exposes hidden tests or opponent code).

## Phase 4 — Social Ecosystem *(P2)*
- **Public Profiles & Player Passport:** Shareable `/u/:username` page (never exposes email/private data).
- **Friends & Direct Challenges:** Requests, follow/unfollow, online status, direct invite challenges.
- **Activity Feed, Notifications & Moderation:** In-app notification center, user reporting, blocking, and Admin moderation queue.
- **Clubs, Teams & Campus Wars:** College communities, club leaderboards, and team competitions.

## Phase 5 — Advanced Competition & Signature Experiences *(P3)*
- **Tournaments:** Registration, seeded brackets, live standings, and Admin tournament console.
- **Battle Replay:** Timeline & submission milestones of completed battles (only own code or explicitly opted-in post-match public solutions).
- **Battle Spectator:** Read-only live match room broadcasting progress/timer/verdicts (never live opponent source code).
- **Rival System & Boss Challenges:** Head-to-head stats against recurring opponents and multi-problem challenges.

## Phase 6 — Production Maturity *(P0 Infrastructure)*
- Live isolated Judge0 CE VPS verification (`scripts/judge0-smoke.ts` for Python 3 & C++17).
- Redis + BullMQ + `@socket.io/redis-adapter` before scaling API beyond 1 replica.
- Automated backups + tested restore drill, Sentry/OpenTelemetry observability, load testing, and formal pen-test/security review.
- Account lifecycle: email verification, password reset, and GDPR-friendly account deletion.
