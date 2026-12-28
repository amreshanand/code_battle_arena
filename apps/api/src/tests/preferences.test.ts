import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

describe('User Preferences & Profile Privacy API (Slice 3)', () => {
  beforeEach(async () => {
    await prisma.userPreference.deleteMany();
    await prisma.adminAuditLog.deleteMany();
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

  it('rejects unauthenticated requests with 401', async () => {
    await request(app).get('/api/users/me/preferences').expect(401);
    await request(app)
      .patch('/api/users/me/preferences')
      .send({ theme: 'LIGHT' })
      .expect(401);
    await request(app).post('/api/users/me/preferences/reset').expect(401);
    await request(app).get('/api/users/someone/profile').expect(401);
  });

  it('returns default preferences when no DB row exists yet', async () => {
    const alice = await signup('pref_alice', 'pref_alice@example.com');
    const res = await alice.agent.get('/api/users/me/preferences').expect(200);
    expect(res.body.data.preferences).toEqual({
      theme: 'DARK',
      editorTheme: 'VS_DARK',
      editorFontSize: 14,
      tabSize: 4,
      preferredLanguage: 'PYTHON3',
      reducedMotion: false,
      soundEnabled: false,
      profilePublic: true,
      updatedAt: null,
    });
  });

  it('validates input strictly and supports partial updates without overwriting unspecified fields', async () => {
    const alice = await signup('pref_val', 'pref_val@example.com');

    await alice.agent.patch('/api/users/me/preferences').send({}).expect(400);
    await alice.agent
      .patch('/api/users/me/preferences')
      .send({ editorFontSize: 99 })
      .expect(400);
    await alice.agent
      .patch('/api/users/me/preferences')
      .send({ tabSize: 3 })
      .expect(400);
    await alice.agent
      .patch('/api/users/me/preferences')
      .send({ theme: 'DARK', unknownField: true })
      .expect(400);

    const first = await alice.agent
      .patch('/api/users/me/preferences')
      .send({ theme: 'LIGHT', editorFontSize: 16 })
      .expect(200);
    expect(first.body.data.preferences.theme).toBe('LIGHT');
    expect(first.body.data.preferences.editorFontSize).toBe(16);
    expect(first.body.data.preferences.tabSize).toBe(4);
    expect(first.body.data.preferences.updatedAt).not.toBeNull();

    // Partial update preserves previous fields
    const second = await alice.agent
      .patch('/api/users/me/preferences')
      .send({ preferredLanguage: 'CPP17', soundEnabled: true })
      .expect(200);
    expect(second.body.data.preferences.theme).toBe('LIGHT');
    expect(second.body.data.preferences.editorFontSize).toBe(16);
    expect(second.body.data.preferences.preferredLanguage).toBe('CPP17');
    expect(second.body.data.preferences.soundEnabled).toBe(true);
  });

  it('handles concurrent initial PATCH upserts and persists reset-to-defaults', async () => {
    const alice = await signup('pref_race', 'pref_race@example.com');

    const [r1, r2] = await Promise.all([
      alice.agent
        .patch('/api/users/me/preferences')
        .send({ theme: 'SYSTEM' }),
      alice.agent
        .patch('/api/users/me/preferences')
        .send({ tabSize: 2, reducedMotion: true }),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const after = await alice.agent.get('/api/users/me/preferences').expect(200);
    expect(after.body.data.preferences.theme).toBe('SYSTEM');
    expect(after.body.data.preferences.tabSize).toBe(2);
    expect(after.body.data.preferences.reducedMotion).toBe(true);

    const reset = await alice.agent
      .post('/api/users/me/preferences/reset')
      .expect(200);
    expect(reset.body.data.preferences.theme).toBe('DARK');
    expect(reset.body.data.preferences.tabSize).toBe(4);
    expect(reset.body.data.preferences.reducedMotion).toBe(false);
    expect(reset.body.data.preferences.updatedAt).not.toBeNull();
  });

  it('enforces owner isolation and backend profilePublic privacy on public profile endpoint', async () => {
    const alice = await signup('pref_priv_a', 'pref_priv_a@example.com');
    const bob = await signup('pref_priv_b', 'pref_priv_b@example.com');

    // Public by default; email is never exposed
    const pubRes = await bob.agent
      .get('/api/users/pref_priv_a/profile')
      .expect(200);
    expect(pubRes.body.data.profile.username).toBe('pref_priv_a');
    expect(JSON.stringify(pubRes.body)).not.toContain('pref_priv_a@example.com');

    // Alice sets profile private
    await alice.agent
      .patch('/api/users/me/preferences')
      .send({ profilePublic: false })
      .expect(200);

    // Bob's preferences remain untouched (owner isolation)
    const bobPrefs = await bob.agent.get('/api/users/me/preferences').expect(200);
    expect(bobPrefs.body.data.preferences.profilePublic).toBe(true);

    // Bob is denied access to Alice's private profile (403)
    const denied = await bob.agent
      .get('/api/users/pref_priv_a/profile')
      .expect(403);
    expect(denied.body.error.code).toBe('PROFILE_PRIVATE');

    // Alice can still view her own profile
    await alice.agent.get('/api/users/pref_priv_a/profile').expect(200);
  });
});
