# Deployment & Rollback Runbook — Code Battle Arena (Version 1)

## Recommended Topology
- **Frontend SPA:** Cloudflare Pages (build `npm run build -w @code-battle-arena/web`, output `apps/web/dist`; `public/_redirects` handles SPA routing).
- **Backend API + Socket.IO:** Always-on container (Render Starter or Railway Hobby) built from root `Dockerfile`. Never deploy live WebSockets to sleep-on-idle free tiers.
- **Database:** Managed PostgreSQL 15+ (Neon or equivalent).
- **Code Execution:** Dedicated isolated Linux VPS running `docker-compose.judge0.yml`.
- **Custom Domain (Required for first-party cookies):** Serve frontend on `app.yourdomain.com` and API on `api.yourdomain.com` with `COOKIE_DOMAIN=.yourdomain.com`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax`.

## Production Deployment Steps
1. **Provision Judge0 VPS:**
   - Copy `docker-compose.judge0.yml` and create a private `judge0.conf` with strong random passwords and `JUDGE0_API_KEY`.
   - Apply host firewall rules blocking RFC1918 and cloud metadata endpoints (`169.254.169.254`) from sandboxed containers.
   - Start Judge0 bound to `127.0.0.1:2358` behind private VPC / TLS reverse proxy restricted to the API host IP.
   - Run the live smoke suite:
     ```bash
     JUDGE0_BASE_URL="https://judge.internal.example.com" \
     JUDGE0_API_KEY="***" \
     npx tsx scripts/judge0-smoke.ts
     ```
2. **Apply database migrations & seed:**
   ```bash
   DATABASE_URL="***" npx prisma migrate deploy
   DATABASE_URL="***" npm run db:seed
   ```
3. **Deploy API (`Dockerfile`):**
   - Set all required env vars from `.env.example` with `NODE_ENV=production` and `JUDGE_PROVIDER=judge0`.
   - Verify `GET https://api.yourdomain.com/api/health` returns `200` with `"database": "connected"` and `"judgeProvider": "judge0"`.
4. **Deploy Frontend (Cloudflare Pages):**
   - Set `VITE_API_BASE_URL=https://api.yourdomain.com/api` (public value only).
   - Verify signup, room creation, battle run/submit, and results flow.

## Rollback Runbook
1. **Application rollback:** Redeploy the previous known-good container image (API) and previous Cloudflare Pages deployment (web). Because all V1 migrations are additive, code rollback works cleanly without reverting schema.
2. **Database issue:** Restore from managed PostgreSQL point-in-time recovery (Neon branch/restore). Never run `prisma migrate reset` on production.
3. **Judge0 outage:** Take Judge0 out of service; submissions fail gracefully with `JUDGE_ERROR` without corrupting match state or awarding false wins. Never switch production to `JUDGE_PROVIDER=mock`.
