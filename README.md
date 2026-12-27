# Code Battle Arena

Real-time 1v1 competitive coding platform built as a TypeScript monorepo (`npm workspaces`).

> **Current status:** Version 1 core product is complete through **Phase 4 M2** (Auth & sessions, private 1v1 rooms, Socket.IO presence, problem bank, match lifecycle & 15-min timer, bounded judge queue with `MockJudgeProvider` & `Judge0Provider`, lazy Monaco battle editor, match results, dashboard, match history, profile, production `Dockerfile`, Compose templates, Judge0 smoke script, and runbooks).

## Tech Stack

- **Monorepo:** npm workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Frontend:** React 18, Vite 5, TypeScript (strict), Tailwind CSS, React Router 7, TanStack Query, Zustand, Monaco Editor (`@monaco-editor/react`), Socket.IO Client, Zod 4, Lucide icons
- **Backend:** Node.js 22 (LTS), Express 4, TypeScript (strict), Socket.IO, Prisma 6, PostgreSQL 15+, Zod 4, bcryptjs, JWT, Pino, Helmet, express-rate-limit
- **Code Execution:** `JudgeProvider` adapter (`MockJudgeProvider` for local/CI, isolated `Judge0Provider` for production)
- **Testing:** Vitest, Supertest, React Testing Library, Playwright (desktop & mobile)

## Quick Start (Local)

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Start PostgreSQL** (local Homebrew Postgres 15 or `docker compose up -d postgres`), then create dev & test databases:
   ```bash
   createdb -h localhost code_battle_arena_dev
   createdb -h localhost code_battle_arena_test
   ```
3. **Configure `.env`:**
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL`, `TEST_DATABASE_URL`, and generate `JWT_ACCESS_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
4. **Apply migrations & seed problems:**
   ```bash
   npm run db:generate
   npm run db:migrate:deploy
   npm run db:seed
   ```
5. **Run dev servers:**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173` (proxies `/api` and `/socket.io` to `:4000`)
   - API health: `http://localhost:4000/api/health`

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Build shared package, then start API and Web dev servers |
| `npm run build` | Build `shared`, `api`, and `web` for production |
| `npm run typecheck` | Run TypeScript strict type checks across all workspaces |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Run API and Web test suites |
| `npx playwright test --config=e2e/playwright.config.ts` | Run Playwright desktop & mobile E2E tests |
| `npm run db:generate` | Regenerate Prisma Client |
| `npm run db:migrate:deploy` | Apply committed Prisma migrations |
| `npm run db:status` | Check Prisma migration status |
| `npm run db:seed` | Idempotently seed the 4 starter problems |
| `npx tsx scripts/judge0-smoke.ts` | Opt-in live Judge0 smoke test (requires `JUDGE0_BASE_URL`) |

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [REST & Socket API Reference](docs/API.md)
- [Database Schema & Migrations](docs/DATABASE.md)
- [Security & Threat Model](docs/SECURITY.md)
- [Deployment & Rollback Runbook](docs/DEPLOYMENT.md)

## Known Limitations (Version 1)

- Email verification, password reset, and account deletion are not implemented.
- Realtime presence, socket revocation, socket rate limits, cooldowns, and `JudgeQueue` are process-local (single API instance for V1; Redis/BullMQ required before horizontal scaling).
- Real code execution requires an external isolated **Judge0** instance (`JUDGE_PROVIDER=mock` is blocked when `NODE_ENV=production`).
- Version 2 features (Quick Match, Elo ratings, leaderboards, tournaments, spectator mode, social features) remain intentionally out of scope.
