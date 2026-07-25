const { auditUrl } = require('../lib/audit');

describe('auditUrl', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('returns structured insights for a typical static page', async () => {
    global.fetch.mockImplementation((url) => {
      if (url === 'https://example.com' || url === 'https://example.com/') {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: {
            get: (name) => {
              const values = {
                'content-type': 'text/html; charset=utf-8',
                'strict-transport-security': 'max-age=31536000',
                'x-frame-options': 'DENY',
                'x-powered-by': 'Express',
              };
              return values[name.toLowerCase()] || null;
            },
          },
          text: async () => `<!DOCTYPE html>
            <html>
              <head>
                <title>Example Landing Page</title>
                <meta name="description" content="A useful page" />
                <meta property="og:title" content="OG Title" />
              </head>
              <body>
                <h1>Welcome</h1>
                <img src="/photo.jpg" />
                <p>This is a real page with enough text to avoid the shell heuristic and make the audit more meaningful.</p>
              </body>
            </html>`,
        });
      }

      if (url === 'https://example.com/photo.jpg') {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: {
            get: (name) => (name.toLowerCase() === 'content-type' ? 'image/jpeg' : null),
          },
        });
      }

      return Promise.reject(new Error('unexpected fetch'));
    });

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(true);
    expect(result.metrics.title).toBe('Example Landing Page');
    expect(result.metrics.imagesMissingAlt).toBe(1);
    expect(result.metrics.brokenImages).toBe(0);
    expect(result.insights.openGraph.title).toBe('OG Title');
    expect(result.insights.openGraph.missing).toContain('description');
    expect(result.insights.openGraph.missing).toContain('image');
    expect(result.insights.security.present).toContain('strict-transport-security');
    expect(result.insights.techLeaks).toContain('x-powered-by: Express');
  });

  it('flags likely broken image URLs', async () => {
    global.fetch.mockImplementation((url) => {
      if (url === 'https://example.com' || url === 'https://example.com/') {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: {
            get: (name) => (name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null),
          },
          text: async () => `<!DOCTYPE html><html><body><img src="/missing.png" /></body></html>`,
        });
      }

      if (url === 'https://example.com/missing.png') {
        return Promise.resolve({
          ok: false,
          status: 404,
          headers: {
            get: () => null,
          },
        });
      }

      return Promise.reject(new Error('unexpected fetch'));
    });

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(true);
    expect(result.metrics.brokenImages).toBe(1);
    expect(result.metrics.imageDetails.broken).toHaveLength(1);
    expect(result.metrics.imageDetails.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ issue: 'broken image' })]),
    );
  });
});
