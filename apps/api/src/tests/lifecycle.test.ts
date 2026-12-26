import type { RoomStateDTO } from '@code-battle-arena/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

async function signupAndGetAgent(username: string, email: string) {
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

describe('Match Lifecycle: WAITING <-> COUNTDOWN (Phase 3 M1)', () => {
  beforeEach(async () => {
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  it('transitions WAITING -> COUNTDOWN atomically with a seeded problem when both players become ready', async () => {
    const alice = await signupAndGetAgent('life_a', 'life_a@example.com');
    const bob = await signupAndGetAgent('life_b', 'life_b@example.com');

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;
    expect(room.status).toBe('WAITING');
    expect(room.problemId).toBeNull();
    expect(room.countdownEndsAt).toBeNull();

    await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(200);

    // Concurrent ready calls must yield exactly one COUNTDOWN transition with a valid problem
    const beforeMs = Date.now();
    const [resA, resB] = await Promise.all([
      alice.agent.post(`/api/matches/${room.id}/ready`).send({ isReady: true }),
      bob.agent.post(`/api/matches/${room.id}/ready`).send({ isReady: true }),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(dbMatch.status).toBe('COUNTDOWN');
    expect(dbMatch.problemId).toBeTruthy();
    expect(dbMatch.countdownEndsAt).not.toBeNull();

    const deltaMs = dbMatch.countdownEndsAt!.getTime() - beforeMs;
    expect(deltaMs).toBeGreaterThanOrEqual(
      (env.MATCH_COUNTDOWN_SECONDS - 1) * 1000,
    );
    expect(deltaMs).toBeLessThanOrEqual(
      (env.MATCH_COUNTDOWN_SECONDS + 3) * 1000,
    );
  });

  it('reverts COUNTDOWN -> WAITING and clears problemId/countdownEndsAt when a player unreadies', async () => {
    const alice = await signupAndGetAgent('unready_a', 'unready_a@example.com');
    const bob = await signupAndGetAgent('unready_b', 'unready_b@example.com');

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;
    await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(200);

    await alice.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);
    const startRes = await bob.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);
    expect(startRes.body.data.room.status).toBe('COUNTDOWN');

    const revertRes = await bob.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: false })
      .expect(200);

    const reverted = revertRes.body.data.room as RoomStateDTO;
    expect(reverted.status).toBe('WAITING');
    expect(reverted.bothReady).toBe(false);
    expect(reverted.problemId).toBeNull();
    expect(reverted.countdownEndsAt).toBeNull();
  });

  it('rejects ready/unready and leave once countdownEndsAt has passed', async () => {
    const alice = await signupAndGetAgent('past_a', 'past_a@example.com');
    const bob = await signupAndGetAgent('past_b', 'past_b@example.com');

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;
    await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(200);

    await alice.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);
    await bob.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);

    await prisma.match.update({
      where: { id: room.id },
      data: { countdownEndsAt: new Date(Date.now() - 1000) },
    });

    const readyRes = await alice.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: false });
    expect(readyRes.status).toBe(409);
    expect(readyRes.body.error.code).toBe('ROOM_INVALID_STATE');

    const leaveRes = await alice.agent.post(`/api/matches/${room.id}/leave`);
    expect(leaveRes.status).toBe(409);
    expect(leaveRes.body.error.code).toBe('ROOM_NOT_LEAVABLE');
  });
});
