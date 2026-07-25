const request = require('supertest');
const { app } = require('../server');

global.fetch = jest.fn();
const fetchMock = global.fetch;

describe('POST /api/audit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows the deployed Vercel origin for preflight requests', async () => {
    const res = await request(app)
      .options('/api/audit')
      .set('Origin', 'https://website-auditer.vercel.app')
      .set('Access-Control-Request-Method', 'POST');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://website-auditer.vercel.app');
  });

  it('returns a report for a valid request', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'text/html; charset=utf-8' },
      text: async () => '<html><head><title>Example</title></head><body><h1>Test</h1><p>Example response.</p></body></html>',
    });

    const res = await request(app)
      .post('/api/audit')
      .send({ url: 'https://example.com' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Example');
    expect(res.body.h1Count).toBe(1);
    expect(['static', 'shell']).toContain(res.body.renderMode);
  });

  it('returns a 400 status for an invalid URL', async () => {
    const res = await request(app)
      .post('/api/audit')
      .send({ url: 'not-a-url' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_URL');
  });
});
