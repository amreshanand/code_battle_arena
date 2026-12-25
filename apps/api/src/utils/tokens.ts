import crypto from 'node:crypto';
import type { CookieOptions, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const ACCESS_COOKIE_NAME = 'cba_access';
export const REFRESH_COOKIE_NAME = 'cba_refresh';

export interface AccessTokenPayload {
  sub: string;
  typ: 'access';
  iat?: number;
  exp?: number;
}

export function signAccessToken(userId: string): string {
  const payload: AccessTokenPayload = {
    sub: userId,
    typ: 'access',
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    algorithm: 'HS256',
    issuer: 'code-battle-arena-api',
    audience: 'code-battle-arena-web',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'],
    issuer: 'code-battle-arena-api',
    audience: 'code-battle-arena-web',
  });

  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    decoded.typ !== 'access'
  ) {
    throw new jwt.JsonWebTokenError('Invalid access token payload');
  }

  return decoded as AccessTokenPayload;
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateTokenFamilyId(): string {
  return crypto.randomUUID();
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.COOKIE_SAME_SITE,
    ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
  };
}

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
): void {
  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...baseCookieOptions(),
    path: '/',
    maxAge: env.JWT_ACCESS_TTL_SECONDS * 1000,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...baseCookieOptions(),
    path: '/api/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE_NAME, {
    ...baseCookieOptions(),
    path: '/',
  });

  res.clearCookie(REFRESH_COOKIE_NAME, {
    ...baseCookieOptions(),
    path: '/api/auth',
  });
}
