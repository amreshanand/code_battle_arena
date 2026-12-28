# Code Battle Arena — Product Vision

> **Identity:** Original real-time competitive coding platform combining structured practice, trustworthy 1v1 duels, progression, communities, and live events — without proprietary branding or copied layouts.
> **Baseline:** Repository audited at `e3a5442` (plus uncommitted Admin hardening, CI workflow, and docs). All existing V1 capabilities, including the Admin Panel, are preserved as the foundation.

## 1. Mission & Positioning
Code Battle Arena bridges the gap between **solo algorithmic practice** and **head-to-head competitive play**. Where typical practice sites feel solitary and typical contest judges feel intimidating, Code Battle Arena makes every problem immediately playable solo or in a live, server-authoritative duel.

## 2. Audiences Served
| Audience | Core Need | Primary Loop |
| --- | --- | --- |
| Beginners learning DSA | Clear statements, curated difficulty progression, hints, low-stress feedback | Practice Hub → Sample Run → Accepted → Learning Path |
| Intermediate competitors | Fast 1v1 duels, fair judging, topic performance insights | Private/Ranked Match → Post-Match Review → Weak-Topic Practice |
| Advanced competitors | Accurate Elo/divisions, Blitz/Bo3 formats, strict judge determinism | Ranked Queue → Seasonal Leaderboard → Tournaments |
| Friends & rivals | Frictionless invite links, head-to-head tracking | Create Room → Share 8-char Code → Rematch / Rival Record |
| College communities | Inter-college Campus Wars, club leaderboards, moderated spaces | Club → Scrims → Campus Events |
| Tournament organizers | Brackets, live standings, anti-cheat audit logs | Admin/Organizer Console → Live Standings → Verified Results |
| Platform admins | Safe RBAC, content CRUD, moderation, source inspection, audit trail | Existing Admin Console (`AdminPage.tsx`) |

## 3. Product Pillars
1. **Competitive Arena:** Trustworthy duels powered by server-authoritative timers, atomic submission sequence numbers, isolated Judge0 execution, and race-free winner resolution.
2. **Practice & Learning Ecosystem:** Discoverable problem bank, topic/difficulty taxonomy, bookmarks, daily challenges, structured roadmaps, editorials, and real progress tracking.
3. **Player Identity & Progression:** Real, server-verified stats, ratings/divisions (activating dormant `User.rating` and `MatchPlayer.ratingChange` only in Phase 2+), XP, levels, streaks, achievements, and shareable Player Passport.
4. **Social & Community:** Friends, presence, clubs, college teams, direct challenges, reporting/blocking, and moderated discussions.
5. **Signature Differentiators:** Battle Replay, Rival System, Personal Coach, Boss Challenges, Campus Wars, Code Streak, Battle Spectator, Post-Match Review, Custom Arena, and Player Passport.

## 4. Non-Negotiable Product Principles
- **No fake data:** Every metric, rank, streak, and match state comes from persisted PostgreSQL records and server-verified events.
- **Security by construction:** Never execute untrusted user code in the Node.js API; never expose hidden test cases, emails, tokens, or opponent source code.
- **Restrained, developer-first UX:** Dark charcoal/navy palette, subtle borders, electric blue accent, high contrast, zero clutter, and full keyboard/mobile accessibility.
- **Incremental delivery:** Preserve and extend the existing monorepo (`packages/shared`, `apps/api`, `apps/web`, Prisma/PostgreSQL, Socket.IO, Monaco, Admin Panel) one verified vertical slice at a time.
