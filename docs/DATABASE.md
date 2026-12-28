# Database Schema & Migrations — Code Battle Arena

PostgreSQL 15+ managed with Prisma 6 (`prisma/schema.prisma`).

## Migrations
1. `20261225184132_init` — Core tables (`User`, `RefreshSession`, `Problem`, `TestCase`, `Match`, `MatchPlayer`, `Submission`) and enums.
2. `20261225190810_nullable_match_problem` — Allows `Match.problemId` to be `NULL` while in `WAITING` status.
3. `20261226190918_phase3_battle_engine` — Additive battle lifecycle, sequencing (`nextSubmissionSeq`), idempotency (`clientRequestId`), and submission columns.
4. `20261228181200_phase5_admin_panel` — Additive `UserRole` enum (`USER`/`ADMIN`), `User.role`, `User.isSuspended`, and `AdminAuditLog` table with indexes.
5. `20261229011500_slice3_user_preferences` — Additive `ThemeMode`, `EditorTheme` enums and unique 1:1 `UserPreference` table (`onDelete: Cascade`).

## Seed Data (`prisma/seed.ts`)
Idempotent `upsert`-based seeding of 4 original stdin/stdout problems:
- `balanced-brackets-check` (`EASY`: 3 public, 5 hidden)
- `sum-of-even-squares` (`EASY`: 2 public, 5 hidden)
- `longest-unique-window` (`MEDIUM`: 2 public, 6 hidden)
- `minimum-meeting-rooms` (`MEDIUM`: 2 public, 6 hidden)

## Production Migration Rules
- Always run `npx prisma migrate deploy` (never `prisma db push` or `prisma migrate reset` in production).
- Keep all migrations strictly additive where possible to support zero-downtime rollbacks.
- Dormant V2 columns (`User.rating`, `MatchPlayer.ratingChange`) remain untouched with defaults.
