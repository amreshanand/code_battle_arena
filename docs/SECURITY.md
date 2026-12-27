# Security & Threat Model — Code Battle Arena (Version 1)

## Implemented Controls
- **Authentication:** `bcryptjs` (default 12 rounds, `>=10` enforced in prod), short-lived JWT access cookies (`cba_access`), opaque SHA-256 hashed rotating refresh tokens (`cba_refresh`) with reuse-detection family revocation.
- **Transport & Cookies:** `HttpOnly`, `SameSite=Lax`, `Secure` (enforced in prod), CSRF Origin/Referer validation, strict CORS allowlist (no wildcards), Helmet security headers, `256kb` JSON body limit.
- **Authorization:** Every room, battle, submission, history, stats, and results endpoint derives the acting user exclusively from the verified session cookie. Join-by-ID requires matching `roomCode`.
- **Socket.IO:** Cookie-JWT handshake auth, token-expiry tracking, immediate socket revocation on logout, membership checks, and per-socket rate limiting.
- **Code Execution:** User code never runs inside Node.js. `JUDGE_PROVIDER=mock` is rejected when `NODE_ENV=production`. `Judge0Provider` enforces `enable_network: false`, CPU/wall/memory/process/file limits, output truncation, and `64 KB` source caps.
- **Hidden Test Privacy:** Hidden test IDs, inputs, expected outputs, and raw source code are never returned by REST, Socket.IO, or logs.
- **Rate Limiting:** Separate limiters for auth (`authRateLimiter`, `refreshRateLimiter`), rooms (`roomRateLimiter`), and per-user code execution (`judgeRateLimiter` keyed by `req.user.id` so shared NAT IPs never collide).
- **Logging:** Pino redacts `authorization`, `cookie`, `set-cookie`, passwords, JWTs, refresh tokens, and Judge0 API keys.

## Known Residual Risks (V1)
- Email verification, password reset, and account deletion are deferred.
- `deepmerge-ts <8.0.0` high advisory exists in `prisma@6.19.3` CLI config tooling (`@prisma/config`), not reachable from runtime Express handlers. Upgrade scheduled with Prisma 8+.
- Dev/test advisories in `vitest@2.x` and `jsdom@25.x` are not deployed to production.
- `dompurify` (`3.5.2`) and `effect` (`3.22.6`) are patched via non-breaking `overrides`.
