import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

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

describe('Authentication & Backend Security Audit', () => {
  const validUser = {
    username: 'audit_user',
    email: 'audit@example.com',
    password: 'Password123',
  };

  beforeEach(async () => {
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  it('rejects expired access tokens on protected routes', async () => {
    const signup = await request(app)
      .post('/api/auth/signup')
      .send(validUser)
      .expect(201);
    const userId = signup.body.data.user.id as string;

    const expiredToken = jwt.sign(
      { sub: userId, typ: 'access' },
      env.JWT_ACCESS_SECRET,
      {
        expiresIn: -10,
        algorithm: 'HS256',
        issuer: 'code-battle-arena-api',
        audience: 'code-battle-arena-web',
      },
    );

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`cba_access=${expiredToken}`]);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALID');
  });

  it('rejects tampered/forged JWT cookies', async () => {
    const forgedToken = jwt.sign(
      { sub: 'fake_admin_id', typ: 'access' },
      'wrong-secret-key-that-is-at-least-32-chars',
      {
        expiresIn: 900,
        algorithm: 'HS256',
        issuer: 'code-battle-arena-api',
        audience: 'code-battle-arena-web',
      },
    );

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`cba_access=${forgedToken}`]);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALID');
  });

  it('handles concurrent refresh requests safely without issuing two active sessions', async () => {
    const signup = await request(app)
      .post('/api/auth/signup')
      .send(validUser)
      .expect(201);
    const refreshToken = getCookieValue(
      signup.headers['set-cookie'],
      'cba_refresh',
    )!;

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`cba_refresh=${refreshToken}`]),
      request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`cba_refresh=${refreshToken}`]),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);
  });

  it('rejects state-changing requests with disallowed Referer header (CSRF)', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Referer', 'https://attacker.example.com/phish.html');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_ORIGIN_DENIED');
  });
});
