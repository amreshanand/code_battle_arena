import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

async function signupAndGetAgent(username: string, email: string) {
  const agent = request.agent(app);
  await agent
    .post('/api/auth/signup')
    .send({ username, email, password: 'Password123' })
    .expect(201);
  return agent;
}

describe('Problems API & Hidden Test Isolation (Phase 3 M1)', () => {
  beforeEach(async () => {
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  it('rejects unauthenticated access to problem endpoints', async () => {
    await request(app).get('/api/problems').expect(401);
    await request(app).get('/api/problems/sum-of-even-squares').expect(401);
  });

  it('lists seeded problems without exposing test cases', async () => {
    const agent = await signupAndGetAgent('prob_list_user', 'prob_list@example.com');
    const res = await agent.get('/api/problems').expect(200);

    expect(res.body.ok).toBe(true);
    const problems = res.body.data.problems as Array<Record<string, unknown>>;
    expect(problems.length).toBeGreaterThanOrEqual(4);

    for (const p of problems) {
      expect(p.slug).toBeDefined();
      expect(p.title).toBeDefined();
      expect(p.difficulty).toMatch(/^(EASY|MEDIUM|HARD)$/);
      expect(p.testCases).toBeUndefined();
      expect(p.sampleTestCases).toBeUndefined();
    }
  });

  it('returns public samples only and never leaks hidden test cases, outputs, or IDs', async () => {
    const agent = await signupAndGetAgent('prob_detail_user', 'prob_detail@example.com');
    const slug = 'sum-of-even-squares';

    const dbHidden = await prisma.testCase.findMany({
      where: { problem: { slug }, isHidden: true },
      select: { id: true, orderIndex: true, input: true, expectedOutput: true },
    });
    const dbPublic = await prisma.testCase.findMany({
      where: { problem: { slug }, isHidden: false },
      select: { orderIndex: true, input: true, expectedOutput: true },
    });
    expect(dbHidden.length).toBeGreaterThanOrEqual(5);

    const res = await agent.get(`/api/problems/${slug}`).expect(200);
    const serialized = JSON.stringify(res.body);
    const problem = res.body.data.problem as {
      starterCode: { PYTHON3: string; CPP17: string };
      sampleTestCases: Array<{
        id?: string;
        isHidden?: boolean;
        orderIndex: number;
        input: string;
        expectedOutput: string;
      }>;
    };

    expect(problem.starterCode.PYTHON3.length).toBeGreaterThan(0);
    expect(problem.starterCode.CPP17.length).toBeGreaterThan(0);
    expect(problem.sampleTestCases.length).toBe(dbPublic.length);

    const hiddenOrderIndexes = new Set(dbHidden.map((h) => h.orderIndex));
    for (const sample of problem.sampleTestCases) {
      expect(sample.id).toBeUndefined();
      expect(sample.isHidden).toBeUndefined();
      expect(hiddenOrderIndexes.has(sample.orderIndex)).toBe(false);
      expect(typeof sample.input).toBe('string');
      expect(typeof sample.expectedOutput).toBe('string');
    }

    const samplesSerialized = JSON.stringify(problem.sampleTestCases);
    for (const hidden of dbHidden) {
      expect(serialized).not.toContain(hidden.id);
      expect(serialized).not.toContain(hidden.input);
      expect(samplesSerialized).not.toContain(hidden.id);
    }
    expect(serialized).not.toContain('200000000');
    expect(samplesSerialized).not.toContain('"expectedOutput":"56"');
    expect(samplesSerialized).not.toContain('"expectedOutput":"24"');
  });

  it('returns 404 for unknown slug and 400 for malformed slug', async () => {
    const agent = await signupAndGetAgent('prob_err_user', 'prob_err@example.com');
    await agent.get('/api/problems/does-not-exist-xyz').expect(404);
    await agent.get('/api/problems/INVALID_SLUG!').expect(400);
  });
});
