import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

const app = createApp();

describe('Health endpoint', () => {
  it('returns database status and judgeProvider mode without exposing secrets or URLs', async () => {
    const res = await request(app).get('/api/health').expect(200);

    expect(res.body.ok).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
    expect(['mock', 'judge0']).toContain(res.body.data.judgeProvider);
    expect(typeof res.body.data.timestamp).toBe('string');

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('DATABASE_URL');
    expect(serialized).not.toContain('JUDGE0_API_KEY');
    expect(serialized).not.toContain('JUDGE0_BASE_URL');
    expect(serialized).not.toContain('postgresql://');
  });
});
