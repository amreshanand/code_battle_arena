# Phase 4 — Pre-Production Security Stabilization Report

> **Date:** 2026-12-27  
> **Repository:** `/Users/amresh/Desktop/code_battle_arena`  
> **Branch / Baseline HEAD:** `main` @ `d0b91eb4e47070146d059c20cbbba3538e1e45f5` (2 commits ahead of `origin/main` `2e5f315`)  
> **Git status:** Uncommitted changes only; nothing committed or pushed.

---

## 1. Changes Made

### A. Non-Breaking Security Overrides (`package.json`, `package-lock.json`)
Added two same-major `overrides` (no `--force`, no major version bumps):
- `"dompurify": "^3.5.2"` — resolves `dompurify@3.4.17` → **`3.5.2`** inside `monaco-editor@0.58.0` (eliminates both high `SAFE_FOR_TEMPLATES` XSS advisories in the browser runtime).
- `"effect": "^3.22.6"` — resolves `effect@3.21.0` → **`3.22.6`** inside `@prisma/config@6.19.3` (eliminates the high ReDoS advisory).
- **`deepmerge-ts` intentionally NOT overridden:** `prisma@6.19.3` → `@prisma/config@6.19.3` pins `7.1.5`, and the fix requires `>=8.0.0` (a **major** bump) or upgrading Prisma from `6.x` to `8.x`. Deferred to a planned major upgrade.

Prisma compatibility verified: `prisma@6.19.3`, `@prisma/client@6.19.3`, `npx prisma --version` clean, `npx prisma migrate status` up to date (3 migrations).

### B. Production Environment Validation (`apps/api/src/config/env.ts`)
- Exported `envSchema` for direct unit testing.
- Rejected `JUDGE_PROVIDER=mock` when `NODE_ENV=production` (prevents silent production boot with the mock judge).
- Required `JUDGE0_BASE_URL` whenever `JUDGE_PROVIDER=judge0` (in all environments, failing fast at startup).
- Added `RATE_LIMIT_JUDGE_WINDOW_MS` (default `60_000`) and `RATE_LIMIT_JUDGE_MAX` (default `30`).

### C. Per-User Judge Rate Limiting (`apps/api/src/middleware/rateLimit.ts`, `apps/api/src/modules/matches/matches.routes.ts`)
- Added `judgeRateLimiter` keyed by authenticated `req.user.id` (falling back to `req.ip` only if unauthenticated).
- Moved `POST /api/matches/:id/run` and `POST /api/matches/:id/submit` off the IP-keyed `roomRateLimiter` onto `judgeRateLimiter` so players sharing a NAT/office IP cannot exhaust each other's execution quota or room-creation limits.

### D. In-Memory Cooldown Map Pruning (`apps/api/src/services/judge/judge.service.ts`)
- Added `pruneExpiredCooldowns()` triggered when `runCooldowns` or `submitCooldowns` reaches `250` entries, preventing unbounded memory growth on long-running processes.

### E. Regression Tests (`apps/api/src/tests/stabilization.test.ts`)
- Added 5 unit tests verifying `envSchema` rejects `mock` in production, rejects `judge0` without `JUDGE0_BASE_URL`, accepts valid prod Judge0 config, rejects insecure cookies / weak bcrypt rounds in production, and exports `judgeRateLimiter`.

---

## 2. Judge0 Execution Isolation & Resource Limits Review

Reviewed [judge0.provider.ts](file:///Users/amresh/Desktop/code_battle_arena/apps/api/src/services/judge/judge0.provider.ts):
- Base64-encoded batch submissions (`POST /submissions/batch?base64_encoded=true&wait=true`).
- Strict per-case sandbox parameters enforced server-side:
  - `enable_network: false`
  - `cpu_time_limit`: `max(0.5, timeLimitMs / 1000)`
  - `wall_time_limit`: `max(2, cpuLimitSec * 2 + 1)`
  - `memory_limit`: `max(16_384, memoryLimitMb * 1024)` KB
  - `max_processes_and_or_threads: 32`
  - `max_file_size: 1024` KB
- Server-side output comparison (`outputsMatch`) & truncation (`truncateOutput`).
- HTTP timeout via `AbortSignal.timeout(request.timeoutMs)`.
- **Recommendations before live launch:**
  - Verify `JUDGE0_PYTHON_LANG_ID` (`71`) and `JUDGE0_CPP_LANG_ID` (`54`) against `GET /languages` on the target Judge0 VPS.
  - Deploy Judge0 on an isolated Linux host/VPS with firewall rules blocking internal & cloud metadata IPs (`169.254.169.254`).
  - Consider async polling fallback if `wait=true` batches approach gateway timeouts under heavy C++ compilation load.

---

## 3. In-Memory & Single-Instance Limitations

| Structure | Location | Current Status | Multi-Instance Requirement |
| --- | --- | --- | --- |
| `runCooldowns` / `submitCooldowns` | `judge.service.ts` | Pruned at `>= 250` entries (bounded) | Redis TTL keys |
| `PresenceRegistry` | `sockets/presence.ts` | Process-local | `@socket.io/redis-adapter` + shared store |
| `socketSessions` | `sockets/socketSessions.ts` | Process-local | Redis pub/sub revocation broadcast |
| `socketRateLimit` | `sockets/socketRateLimit.ts` | Process-local | Redis rate limiter |
| `JudgeQueue` | `services/judge/judge.queue.ts` | Bounded (`JUDGE_MAX_QUEUE_SIZE=100`), process-local | BullMQ / Redis worker queue |

**Verdict:** Safe for **single-instance V1 launch** (always-on Render Starter or Railway Hobby). Redis/BullMQ becomes mandatory only before scaling to `>1` API replica.

---

## 4. Remaining Vulnerabilities (`npm audit`)

- **Before stabilization:** Full `14` (`4 moderate, 7 high, 3 critical`) | Prod `--omit=dev`: `6` (`1 moderate, 5 high`)
- **After stabilization:** Full **`11`** (`3 moderate, 5 high, 3 critical`) | Prod `--omit=dev`: **`3`** (`3 high`)

| Remaining Package | Severity | Exposure | Action |
| --- | --- | --- | --- |
| `deepmerge-ts <8.0.0` (via `prisma@6.19.3` → `@prisma/config`) | High (3 reported chain entries) | **CLI/config-time only** — not used in Express runtime | Requires major bump (`deepmerge-ts@8+` or `prisma@8+`). Deferred. |
| `vitest` / `@vitest/mocker` / `tinypool` / `vite` / `esbuild` | 3 Critical, 3 Moderate, 2 High | **Dev/test only** — not shipped to prod | Requires breaking upgrade to `vitest@5.x`. Deferred. |
| `jsdom` / `parse5` | High | **Test only** — not shipped to prod | Requires breaking upgrade to `jsdom@31.x`. Deferred. |

**Zero browser-runtime advisories remain** (`dompurify` patched to `3.5.2`).

---

## 5. Verification Results (All Exit `0`)

| Command | Exit Code | Result |
| --- | --- | --- |
| `npm run typecheck` | `0` | Clean across `shared`, `api`, `web` |
| `npm run lint` | `0` | Clean (`eslint .`) |
| `npm run build` | `0` | `index`: `396.96 kB` (`120.99 kB` gzip), lazy `BattlePage`: `23.60 kB`, lazy `MatchResultPage`: `11.79 kB`, lazy Monaco wrapper: `15.14 kB` |
| `npm run test:api` | `0` | **12/12 files, 66/66 tests passed** (includes new `stabilization.test.ts`) |
| `npm run test:web` | `0` | **4/4 files, 13/13 tests passed** |
| `npx playwright test --config=e2e/playwright.config.ts` | `0` | **10/10 passed (`28.4s`)** across desktop & mobile |
| `npx prisma migrate status` | `0` | `3 migrations found` — `Database schema is up to date!` |
| `npm audit --omit=dev` | `1` | `3 high` (CLI-only `deepmerge-ts` chain in `prisma@6.19.3`) |
| `npm audit` | `1` | `11` total (`3 moderate, 5 high, 3 critical`) |

---

## 6. Remaining Production Blockers
1. Provision & smoke-test a real isolated **Judge0** Linux VPS (`enable_network: false`, verified Python 3 / C++17 language IDs, firewall blocking metadata IPs).
2. Complete V1 **Dashboard stats, Match History, Match Detail, and Profile** (`DashboardPage` currently shows a pre-Phase-3 notice).
3. Update `.env.example`, `README.md`, and add API `Dockerfile` / `docker-compose.yml` deployment docs.
4. Configure first-party custom subdomains (`app.yourdomain.com` + `api.yourdomain.com`) for `SameSite=Lax; Secure; HttpOnly` cookies.
5. Plan future major upgrades (`prisma@8+`, `vitest@5+`, `jsdom@31+`) in a dedicated maintenance PR.
