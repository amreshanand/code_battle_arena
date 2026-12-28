import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

describe('Phase 4 M1 — Match History & User Stats APIs', () => {
  beforeEach(async () => {
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  async function signup(username: string, email: string) {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signup')
      .send({ username, email, password: 'Password123' })
      .expect(201);
    return {
      agent,
      user: res.body.data.user as { id: string; username: string },
    };
  }

  async function seedFinishedMatch(opts: {
    roomCode: string;
    hostId: string;
    guestId: string;
    winnerId: string | null;
    endReason: 'ACCEPTED_SOLUTION' | 'TIMEOUT_DRAW';
    problemId: string;
  }) {
    const now = new Date();
    const startedAt = new Date(now.getTime() - 120_000);
    return prisma.match.create({
      data: {
        roomCode: opts.roomCode,
        hostId: opts.hostId,
        problemId: opts.problemId,
        status: 'FINISHED',
        endReason: opts.endReason,
        winnerId: opts.winnerId,
        waitingExpiresAt: now,
        startedAt,
        endsAt: new Date(startedAt.getTime() + 15 * 60_000),
        finishedAt: now,
        players: {
          create: [
            { userId: opts.hostId, isReady: true, bestPassed: 5, bestTotal: 5 },
            { userId: opts.guestId, isReady: true, bestPassed: 2, bestTotal: 5 },
          ],
        },
      },
    });
  }

  it('requires authentication for match history and stats', async () => {
    await request(app).get('/api/matches').expect(401);
    await request(app).get('/api/users/me/stats').expect(401);
  });

  it('returns zeroed stats and empty history for a new user', async () => {
    const alice = await signup('hist_new', 'hist_new@example.com');

    const statsRes = await alice.agent.get('/api/users/me/stats').expect(200);
    expect(statsRes.body.data.stats).toEqual({
      totalMatches: 0,
      finishedMatches: 0,
      activeMatches: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      winRate: 0,
      totalSubmissions: 0,
      acceptedSubmissions: 0,
    });

    const histRes = await alice.agent.get('/api/matches').expect(200);
    expect(histRes.body.data.matches).toEqual([]);
    expect(histRes.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 1,
    });
  });

  it('computes accurate stats, supports pagination & outcome filtering, and isolates outsiders', async () => {
    const alice = await signup('hist_alice', 'hist_alice@example.com');
    const bob = await signup('hist_bob', 'hist_bob@example.com');
    const carol = await signup('hist_carol', 'hist_carol@example.com');

    const problem = await prisma.problem.findFirstOrThrow();

    // Alice wins 1, loses 1, draws 1 against Bob
    await seedFinishedMatch({
      roomCode: 'HIST0001',
      hostId: alice.user.id,
      guestId: bob.user.id,
      winnerId: alice.user.id,
      endReason: 'ACCEPTED_SOLUTION',
      problemId: problem.id,
    });
    await seedFinishedMatch({
      roomCode: 'HIST0002',
      hostId: alice.user.id,
      guestId: bob.user.id,
      winnerId: bob.user.id,
      endReason: 'ACCEPTED_SOLUTION',
      problemId: problem.id,
    });
    await seedFinishedMatch({
      roomCode: 'HIST0003',
      hostId: alice.user.id,
      guestId: bob.user.id,
      winnerId: null,
      endReason: 'TIMEOUT_DRAW',
      problemId: problem.id,
    });

    // Carol creates an active room that Alice must NOT see
    await carol.agent.post('/api/matches').send({}).expect(201);

    // Check Alice's stats
    const statsRes = await alice.agent.get('/api/users/me/stats').expect(200);
    expect(statsRes.body.data.stats).toMatchObject({
      totalMatches: 3,
      finishedMatches: 3,
      activeMatches: 0,
      wins: 1,
      losses: 1,
      draws: 1,
      winRate: 33,
    });

    // Check pagination (limit=2)
    const page1 = await alice.agent
      .get('/api/matches?page=1&limit=2')
      .expect(200);
    expect(page1.body.data.matches).toHaveLength(2);
    expect(page1.body.data.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    const page2 = await alice.agent
      .get('/api/matches?page=2&limit=2')
      .expect(200);
    expect(page2.body.data.matches).toHaveLength(1);

    // Check outcome filter
    const winsOnly = await alice.agent
      .get('/api/matches?outcome=WIN')
      .expect(200);
    expect(winsOnly.body.data.matches).toHaveLength(1);
    expect(winsOnly.body.data.matches[0].roomCode).toBe('HIST0001');
    expect(winsOnly.body.data.matches[0].outcome).toBe('WIN');

    // Carol cannot see Alice's matches
    const carolHist = await carol.agent.get('/api/matches').expect(200);
    expect(carolHist.body.data.matches).toHaveLength(1);
    expect(carolHist.body.data.matches[0].roomCode).not.toMatch(/^HIST/);

    // Invalid query rejected
    await alice.agent.get('/api/matches?limit=999').expect(400);
  });

  it('returns real activity heatmap, language/difficulty breakdown, and earned milestones from /api/users/me/insights', async () => {
    await request(app).get('/api/users/me/insights').expect(401);

    const alice = await signup('ins_alice', 'ins_alice@example.com');
    const bob = await signup('ins_bob', 'ins_bob@example.com');
    const problem = await prisma.problem.findFirstOrThrow();

    const match = await seedFinishedMatch({
      roomCode: 'INS00001',
      hostId: alice.user.id,
      guestId: bob.user.id,
      winnerId: alice.user.id,
      endReason: 'ACCEPTED_SOLUTION',
      problemId: problem.id,
    });

    await prisma.submission.create({
      data: {
        matchId: match.id,
        userId: alice.user.id,
        language: 'PYTHON3',
        code: 'print(1)',
        verdict: 'ACCEPTED',
        passed: 5,
        total: 5,
        sequenceNumber: 1,
      },
    });

    const res = await alice.agent.get('/api/users/me/insights').expect(200);
    const { insights } = res.body.data;
    expect(insights.solvedProblemsCount).toBe(1);
    expect(insights.activeStreakDays).toBeGreaterThanOrEqual(1);
    expect(insights.longestStreakDays).toBeGreaterThanOrEqual(1);
    expect(insights.activityDays).toHaveLength(84);
    expect(
      insights.languageBreakdown.find(
        (l: { language: string }) => l.language === 'PYTHON3',
      ),
    ).toMatchObject({ submissions: 1, accepted: 1 });
    const milestoneIds = insights.milestones.map((m: { id: string }) => m.id);
    expect(milestoneIds).toContain('first-accepted');
    expect(milestoneIds).toContain('first-victory');
    expect(milestoneIds).not.toContain('ten-wins');
  });
});
