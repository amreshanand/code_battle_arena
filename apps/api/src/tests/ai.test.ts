import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import {
  extractJsonObject,
  resetAiProvider,
} from '../services/ai/ai.service.js';

const app = createApp();

describe('AI Agent Suite (Tutor, Code Reviewer, Admin Problem Generator)', () => {
  beforeEach(async () => {
    resetAiProvider();
    await prisma.submission.deleteMany();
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

  it('requires authentication on all AI endpoints', async () => {
    await request(app)
      .post('/api/ai/tutor')
      .send({ message: 'Give me a hint' })
      .expect(401);
    await request(app)
      .post('/api/ai/review-submission')
      .send({ submissionId: 'abc' })
      .expect(401);
    await request(app)
      .post('/api/ai/admin/generate-problem')
      .send({ topic: 'Arrays', difficulty: 'EASY' })
      .expect(401);
  });

  it('allows practice tutor outside LIVE matches and blocks it during LIVE matches', async () => {
    const alice = await signup('ai_alice', 'ai_alice@example.com');
    const problem = await prisma.problem.findFirstOrThrow();

    const okRes = await alice.agent
      .post('/api/ai/tutor')
      .send({ message: 'Explain complexity', problemSlug: problem.slug })
      .expect(200);
    expect(okRes.body.data.reply.length).toBeGreaterThan(10);
    expect(okRes.body.data.provider).toBe('mock');

    // Join a LIVE match -> AI Tutor must be blocked for competitive integrity
    const match = await prisma.match.create({
      data: {
        roomCode: 'AILIVE01',
        hostId: alice.user.id,
        problemId: problem.id,
        status: 'LIVE',
        waitingExpiresAt: new Date(Date.now() + 60_000),
        startedAt: new Date(),
        endsAt: new Date(Date.now() + 600_000),
        players: { create: [{ userId: alice.user.id }] },
      },
    });
    expect(match.id).toBeTruthy();

    const blockedRes = await alice.agent
      .post('/api/ai/tutor')
      .send({ message: 'Help me solve this' })
      .expect(403);
    expect(blockedRes.body.error.code).toBe('AI_DISABLED_DURING_LIVE_MATCH');
  });

  it('enforces owner-only and finished-match rules for AI code review', async () => {
    const owner = await signup('ai_owner', 'ai_owner@example.com');
    const other = await signup('ai_other', 'ai_other@example.com');
    const problem = await prisma.problem.findFirstOrThrow();

    const liveMatch = await prisma.match.create({
      data: {
        roomCode: 'AIREV001',
        hostId: owner.user.id,
        problemId: problem.id,
        status: 'LIVE',
        waitingExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    const sub = await prisma.submission.create({
      data: {
        matchId: liveMatch.id,
        userId: owner.user.id,
        language: 'PYTHON3',
        code: 'print(sum(range(10)))',
        verdict: 'ACCEPTED',
        passed: 2,
        total: 2,
        sequenceNumber: 1,
      },
    });

    // Opponent cannot review owner's code
    await other.agent
      .post('/api/ai/review-submission')
      .send({ submissionId: sub.id })
      .expect(403);

    // Owner cannot review before match finishes
    await owner.agent
      .post('/api/ai/review-submission')
      .send({ submissionId: sub.id })
      .expect(409);

    await prisma.match.update({
      where: { id: liveMatch.id },
      data: { status: 'FINISHED' },
    });

    const reviewRes = await owner.agent
      .post('/api/ai/review-submission')
      .send({ submissionId: sub.id })
      .expect(200);
    expect(reviewRes.body.data.review.timeComplexity).toBeTruthy();
    expect(reviewRes.body.data.review.improvements.length).toBeGreaterThan(0);
  });

  it('restricts AI problem generation to admins and returns a valid draft', async () => {
    const regular = await signup('ai_reg', 'ai_reg@example.com');
    await regular.agent
      .post('/api/ai/admin/generate-problem')
      .send({ topic: 'Two Pointers', difficulty: 'MEDIUM' })
      .expect(403);

    const admin = await signup('ai_admin', 'ai_admin@example.com');
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });

    const genRes = await admin.agent
      .post('/api/ai/admin/generate-problem')
      .send({ topic: 'Two Pointers', difficulty: 'MEDIUM' })
      .expect(200);

    const draft = genRes.body.data.draft;
    expect(draft.title.length).toBeGreaterThan(3);
    expect(draft.difficulty).toBe('MEDIUM');
    expect(draft.examples.length).toBeGreaterThanOrEqual(1);
    expect(draft.testCases.length).toBeGreaterThanOrEqual(2);

    // AI Admin Copilot is strictly admin-only and proposes safe actions
    await regular.agent
      .post('/api/ai/admin/copilot')
      .send({ message: 'Clean up expired tokens' })
      .expect(403);

    const copilotRes = await admin.agent
      .post('/api/ai/admin/copilot')
      .send({ message: 'Clean up expired tokens' })
      .expect(200);
    expect(copilotRes.body.data.reply).toContain('Platform Snapshot');
    expect(copilotRes.body.data.proposedAction?.type).toBe('CLEANUP_TOKENS');
    expect(copilotRes.body.data.proposedActions).toHaveLength(1);

    // Multi-action audit + batch problem generation clamping
    const auditFixRes = await admin.agent
      .post('/api/ai/admin/copilot')
      .send({ message: 'Audit and fix platform health' })
      .expect(200);
    expect(auditFixRes.body.data.proposedActions.length).toBeGreaterThanOrEqual(2);

    const batchGenRes = await admin.agent
      .post('/api/ai/admin/copilot')
      .send({ message: 'Generate 15 easy problems' })
      .expect(200);
    expect(batchGenRes.body.data.proposedAction?.type).toBe('GENERATE_PROBLEM');
    expect(batchGenRes.body.data.proposedAction?.difficulty).toBe('EASY');
    expect(batchGenRes.body.data.proposedAction?.count).toBe(10);
  });

  it('repairs invalid backslash escapes in AI JSON output and fails cleanly with 502', () => {
    const withLatexEscapes =
      '```json\n{\n  "title": "Range Sum",\n  "constraints": "1 \\le n \\le 10^5",\n  "note": "Already escaped \\\\n and newline\\nhere"\n}\n```';
    const parsed = extractJsonObject(withLatexEscapes) as {
      title: string;
      constraints: string;
      note: string;
    };
    expect(parsed.title).toBe('Range Sum');
    expect(parsed.constraints).toBe('1 \\le n \\le 10^5');
    expect(parsed.note).toBe('Already escaped \\n and newline\nhere');

    expect(() => extractJsonObject('not valid json {broken')).toThrowError(
      'AI returned a malformed response. Please try again.',
    );
  });
});
