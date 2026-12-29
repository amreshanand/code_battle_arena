# Observability Baseline — Code Battle Arena

> Status: Local correlation IDs and structured JSON logging are active in code. **External error tracking / uptime monitoring (Sentry, BetterStack, etc.) is NOT active until configured in production.**

## 1. Request Correlation IDs
- Implemented in `apps/api/src/middleware/requestId.ts` and mounted before `pinoHttp` in `apps/api/src/app.ts`.
- Echoes `X-Request-Id` on every HTTP response.
- Accepts a client-supplied `X-Request-Id` only when it matches `/^[a-zA-Z0-9._-]{1,64}$/`; otherwise generates a UUID via `crypto.randomUUID()`.
- Included in unhandled `500` error logs and error JSON (`error.requestId`) without leaking stack traces in production.

## 2. Logging Safety Rules
- Structured JSON via `pino` / `pino-http` (`LOG_LEVEL` env var).
- Never log passwords, cookies, JWTs, refresh tokens, API keys, or full untrusted source code.
- `/api/health` is excluded from noisy access logging (`autoLogging.ignore`).

## 3. Health & Uptime Monitoring (Manual Setup)
Configure an external uptime monitor (BetterStack / UptimeRobot / Pingdom) against:
- **URL:** `https://<api-host>/api/health`
- **Interval:** 60 seconds
- **Expected:** HTTP `200` with `"status": "ok"`, `"database": "connected"`, `"judgeProvider": "judge0"`.
- **Alert rule:** Notify on 2 consecutive non-`200` responses or latency `> 2000ms`.

## 4. Optional Error Tracking (Sentry)
No Sentry SDK is installed by default to avoid unused dependencies until a DSN is provisioned. When deploying publicly:
1. Install `@sentry/node` in `apps/api` and `@sentry/react` in `apps/web`.
2. Initialize only when `SENTRY_DSN` is explicitly configured in production.
3. Scrub `cookie`, `authorization`, and request bodies containing `password` or `code` before sending events.
