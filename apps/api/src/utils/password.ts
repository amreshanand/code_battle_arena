import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

// Precomputed dummy hash to equalize timing when a login identifier is not found.
const DUMMY_PASSWORD_HASH =
  '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string | null,
): Promise<boolean> {
  const hashToCompare = passwordHash ?? DUMMY_PASSWORD_HASH;
  const matches = await bcrypt.compare(plainPassword, hashToCompare);
  return passwordHash !== null && matches;
}
