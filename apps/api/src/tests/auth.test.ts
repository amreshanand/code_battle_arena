import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { hashRefreshToken } from '../utils/tokens.js';

const app = createApp();

function getCookieValue(
  setCookieHeaders: string[] | string | undefined,
  name: string,
): string | undefined {
  if (!setCookieHeaders) return undefined;
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : [setCookieHeaders];
  const match = list.find((cookie) => cookie.startsWith(`${name}=`));
  if (!match) return undefined;
  return match.split(';')[0]?.slice(name.length + 1);
}

describe('Health endpoint', () => {
  it('returns ok and connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });
});

describe('Authentication API', () => {
  const validUser = {
    username: 'Alice_Dev',
    email: 'Alice@Example.com',
    password: 'Password123',
  };

  beforeEach(async () => {
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  it('signs up a user, normalizes email/username, sets HttpOnly cookies, and hides passwordHash', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .set('Origin', env.allowedOrigins[0]!)
      .send(validUser);

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.data.user.username).toBe('alice_dev');
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.user.rating).toBeUndefined();

    const setCookie = res.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
    const accessCookie = cookies.find((c) => c.startsWith('cba_access='));
    const refreshCookie = cookies.find((c) => c.startsWith('cba_refresh='));

    expect(accessCookie).toContain('HttpOnly');
    expect(accessCookie).toContain('SameSite=Lax');
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('Path=/api/auth');

    const rawRefresh = getCookieValue(setCookie, 'cba_refresh')!;
    const dbSession = await prisma.refreshSession.findFirst({
      where: { userId: res.body.data.user.id },
    });
    expect(dbSession).not.toBeNull();
    expect(dbSession!.tokenHash).toBe(hashRefreshToken(rawRefresh));
    expect(dbSession!.tokenHash).not.toBe(rawRefresh);
  });

  it('rejects duplicate email and duplicate username', async () => {
    await request(app).post('/api/auth/signup').send(validUser).expect(201);

    const dupEmail = await request(app)
      .post('/api/auth/signup')
      .send({
        username: 'bob_dev',
        email: 'alice@example.com',
        password: 'Password123',
      });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const dupUsername = await request(app)
      .post('/api/auth/signup')
      .send({
        username: 'ALICE_DEV',
        email: 'bob@example.com',
        password: 'Password123',
      });
    expect(dupUsername.status).toBe(409);
    expect(dupUsername.body.error.code).toBe('USERNAME_ALREADY_EXISTS');
  });

  it('rejects weak passwords and invalid usernames/emails', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      username: 'a!',
      email: 'not-an-email',
      password: 'weak',
    });

    expect(res.status).toBe(400);
    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  it('logs in with email or username and rejects wrong password', async () => {
    await request(app).post('/api/auth/signup').send(validUser).expect(201);

    const byEmail = await request(app).post('/api/auth/login').send({
      identifier: 'ALICE@example.com',
      password: 'Password123',
    });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.data.user.username).toBe('alice_dev');

    const byUsername = await request(app).post('/api/auth/login').send({
      identifier: 'Alice_Dev',
      password: 'Password123',
    });
    expect(byUsername.status).toBe(200);
    expect(byUsername.body.data.user.email).toBe('alice@example.com');

    const wrongPwd = await request(app).post('/api/auth/login').send({
      identifier: 'alice@example.com',
      password: 'WrongPassword1',
    });
    expect(wrongPwd.status).toBe(401);
    expect(wrongPwd.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownUser = await request(app).post('/api/auth/login').send({
      identifier: 'nobody@example.com',
      password: 'Password123',
    });
    expect(unknownUser.status).toBe(401);
    expect(unknownUser.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('protects /api/auth/me and accepts valid session cookie', async () => {
    const unauthed = await request(app).get('/api/auth/me');
    expect(unauthed.status).toBe(401);
    expect(unauthed.body.error.code).toBe('UNAUTHORIZED');

    const agent = request.agent(app);
    await agent.post('/api/auth/signup').send(validUser).expect(201);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.username).toBe('alice_dev');
    expect(me.body.data.user.passwordHash).toBeUndefined();
  });

  it('rotates refresh tokens and revokes entire family on reuse detection', async () => {
    const signup = await request(app)
      .post('/api/auth/signup')
      .send(validUser)
      .expect(201);
    const oldRefresh = getCookieValue(
      signup.headers['set-cookie'],
      'cba_refresh',
    )!;

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`cba_refresh=${oldRefresh}`]);
    expect(refreshed.status).toBe(200);
    const newRefresh = getCookieValue(
      refreshed.headers['set-cookie'],
      'cba_refresh',
    )!;
    expect(newRefresh).toBeDefined();
    expect(newRefresh).not.toBe(oldRefresh);

    // Replay the already-rotated old refresh token
    const reused = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`cba_refresh=${oldRefresh}`]);
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // Now even the legitimately rotated token must be revoked!
    const afterReuse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`cba_refresh=${newRefresh}`]);
    expect(afterReuse.status).toBe(401);
  });

  it('logs out, revokes refresh session, and clears auth cookies', async () => {
    const agent = request.agent(app);
    const signup = await agent
      .post('/api/auth/signup')
      .send(validUser)
      .expect(201);
    const rawRefresh = getCookieValue(
      signup.headers['set-cookie'],
      'cba_refresh',
    )!;

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);

    const refreshAfterLogout = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`cba_refresh=${rawRefresh}`]);
    expect(refreshAfterLogout.status).toBe(401);
  });

  it('rejects state-changing requests from disallowed Origin (CSRF protection)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example.com')
      .send({
        identifier: 'alice@example.com',
        password: 'Password123',
      });

    expect(res.status).toBe(403);
    expect(['CORS_ORIGIN_DENIED', 'CSRF_ORIGIN_DENIED']).toContain(
      res.body.error.code,
    );
  });

  it('rejects invalid JSON body cleanly without leaking stack traces', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{broken');

    expect(res.status).toBe(400);
    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe('INVALID_JSON');
    expect(res.body.error.stack).toBeUndefined();
  });
});
