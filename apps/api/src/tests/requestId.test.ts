import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

const app = createApp();

describe('Request correlation ID middleware', () => {
  it('generates X-Request-Id when absent and echoes safe inbound IDs', async () => {
    const generated = await request(app).get('/api/health');
    expect(generated.headers['x-request-id']).toMatch(
      /^[0-9a-f-]{36}$/i,
    );

    const echoed = await request(app)
      .get('/api/health')
      .set('X-Request-Id', 'req_trace-123.abc');
    expect(echoed.headers['x-request-id']).toBe('req_trace-123.abc');

    // Unsafe inbound header is replaced cleanly
    const replaced = await request(app)
      .get('/api/health')
      .set('X-Request-Id', 'bad<script>header');
    expect(replaced.headers['x-request-id']).not.toContain('script');
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
  });
});
