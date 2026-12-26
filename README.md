# Code Battle Arena

Real-time 1v1 competitive coding platform built as a TypeScript monorepo (`npm workspaces`).

> **Current status:** Phase 1 (foundation & authentication), Phase 1.5 (baseline security audit), Phase 2 (private 1v1 rooms, invite codes, ready state, Socket.IO presence), and Phase 2.5 (adversarial security & hardening audit) are implemented and verified. Problems, Monaco battle editor, Judge0 execution, and match history are scheduled in subsequent phases — see [docs/MASTER_IMPLEMENTATION_PLAN.md](./docs/MASTER_IMPLEMENTATION_PLAN.md) and [docs/PHASE_2_5_FINAL_REPORT.md](./docs/PHASE_2_5_FINAL_REPORT.md).

## Tech Stack

- **Monorepo:** npm workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Frontend:** React 18, Vite, TypeScript (strict), Tailwind CSS, React Router, TanStack Query, Zustand, Zod, Lucide icons
- **Backend:** Node.js 22 (LTS), Express, TypeScript (strict), Prisma ORM, PostgreSQL, Zod, bcryptjs, JWT, Pino, Helmet, express-rate-limit
- **Testing:** Vitest, Supertest, React Testing Library

## Repository Layout

```text
code_battle_arena/
├── apps/
│   ├── api/            # Express API server & auth module
│   └── web/            # React + Vite SPA
├── packages/
│   └── shared/         # Shared Zod schemas, enums, and DTO types
├── prisma/             # Prisma schema & migrations
├── docs/               # Architecture & master implementation plan
├── .env.example        # Environment variable template
└── AGENTS.md           # Permanent engineering conventions
```

## Prerequisites

- **Node.js** `>= 20` (tested on `v22.23.4`)
- **npm** `>= 10` (tested on `10.9.9`)
- **PostgreSQL** `>= 15` running locally on `localhost:5432`

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create local databases** (adjust username/host if needed):
   ```bash
   createdb -h localhost code_battle_arena_dev
   createdb -h localhost code_battle_arena_test
   ```

3. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL` and `TEST_DATABASE_URL` with your PostgreSQL user, and generate a strong `JWT_ACCESS_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

4. **Generate Prisma Client & apply migrations:**
   ```bash
   npm run db:generate
   npm run db:migrate
   DATABASE_URL="postgresql://YOUR_DB_USER@localhost:5432/code_battle_arena_test?schema=public" npx prisma migrate deploy
   ```

5. **Build shared package & run dev servers:**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173` (proxies `/api` to the backend)
   - Backend API: `http://localhost:4000/api/health`

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Build shared package, then start API and Web dev servers |
| `npm run build` | Build `shared`, `api`, and `web` for production |
| `npm run typecheck` | Run TypeScript strict type checks across all workspaces |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Build shared package, then run API and Web test suites |
| `npx playwright test --config=e2e/playwright.config.ts` | Run Playwright browser tests (desktop & mobile) |
| `npm run db:generate` | Regenerate Prisma Client |
| `npm run db:migrate` | Run Prisma development migrations |
| `npm run db:migrate:deploy` | Apply committed Prisma migrations |

## Phase 1 Security Highlights

- Passwords hashed with `bcryptjs` (configurable rounds, default 12; `>= 10` enforced in production).
- Short-lived JWT access tokens (`cba_access`) and opaque rotating refresh tokens (`cba_refresh`, SHA-256 hashed in PostgreSQL `RefreshSession`).
- Refresh token reuse detection revokes the entire token family immediately.
- Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
- CSRF origin/referer validation middleware rejects disallowed cross-site state-changing requests.
- Strict CORS allowlist (wildcards rejected by startup env validation).
- Helmet security headers, `256kb` JSON body limit, auth rate limiting, and Pino secret redaction.
- Zod startup environment validation fails fast on missing or weak secrets.

## Known Limitations (Phases 1–2)

- **Authentication:** Email verification and password reset flows are not implemented.
- **Single-instance realtime:** Socket presence and socket rate limiting use process-local memory; horizontal scaling requires a shared adapter.
- **Upcoming Phases:** Problems, synchronized battle countdown, Monaco battle editor, Judge0 code execution, and match history are scheduled in subsequent phases and are not yet available.

## Documentation

- [docs/MASTER_IMPLEMENTATION_PLAN.md](./docs/MASTER_IMPLEMENTATION_PLAN.md)
- [AGENTS.md](./AGENTS.md)
