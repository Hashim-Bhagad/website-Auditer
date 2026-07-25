/**
 * Unit tests for the audit logic.
 *
 * Strategy: test the pure `auditUrl` function by mocking `global.fetch`.
 * The server and Express layer are intentionally thin — these tests cover
 * the parsing, heuristics, and error categorization, which is where the
 * real logic lives.
 */

import { jest } from '@jest/globals';
import { auditUrl } from '../lib/audit.js';

// Helpers to build mock fetch responses
function makeResponse(options = {}) {
  const {
    status = 200,
    ok = true,
    contentType = 'text/html; charset=utf-8',
    body = '<html></html>',
    headers = {},
  } = options;

  return {
    ok,
    status,
    headers: {
      get: (name) => {
        const values = {
          'content-type': contentType,
          ...headers,
        };
        return values[name.toLowerCase()] || null;
      },
    },
    text: async () => body,
  };
}

// Build HTML strings for tests
function makeHtml(overrides = {}) {
  const {
    title = '',
    metaDesc = '',
    h1s = [],
    images = [],
    bodyText = '',
    extraBody = '',
    extraHead = '',
  } = overrides;

  const h1Tags = h1s.map((t) => `<h1>${t}</h1>`).join('');
  const imgTags = images.map((a) => {
    const alt = a.alt !== undefined ? ` alt="${a.alt}"` : '';
    return `<img src="${a.src}"${alt}>`;
  }).join('');
  const meta = metaDesc
    ? `<meta name="description" content="${metaDesc}">`
    : '';

  return `<!DOCTYPE html>
<html>
<head><title>${title}</title>${meta}${extraHead}</head>
<body>${h1Tags}${imgTags}${bodyText}${extraBody}</body>
</html>`;
}

describe('auditUrl', () => {
  let fetchSpy;

  beforeEach(() => {
    fetchSpy = jest.fn();
    global.fetch = fetchSpy;
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  // -------------------------------------------------------------------------
  // Happy path
  // -------------------------------------------------------------------------

  it('returns a full report for a typical static page', async () => {
    const html = makeHtml({
      title: 'My Great Landing Page for Things',
      metaDesc: 'A page about things.',
      h1s: ['Welcome'],
      images: [{ src: 'a.jpg', alt: 'photo' }, { src: 'b.jpg' }],
      bodyText:
        '<article><p>This is a full paragraph with enough content to ' +
        'make it past the shell detector. The quick brown fox jumps over the lazy dog. ' +
        'Several sentences follow each other in sequence. This creates a substantial ' +
        'body of text that any real web page would naturally contain. ' +
        'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor ' +
        'incididunt ut labore et dolore magna aliqua.</p></article>',
      extraHead: '<meta property="og:title" content="OG Title">',
    });

    fetchSpy.mockResolvedValueOnce(
      makeResponse({
        body: html,
        headers: {
          'strict-transport-security': 'max-age=31536000',
          'x-frame-options': 'DENY',
          'x-powered-by': 'Express',
        },
      })
    );

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.renderMode).toBe('static');
    expect(result.warning).toBeNull();

    expect(result.metrics.httpStatus).toBe(200);
    expect(result.metrics.title).toBe('My Great Landing Page for Things');
    expect(result.metrics.metaDescription).toBe('A page about things.');
    expect(result.metrics.h1Count).toBe(1);
    expect(result.metrics.imagesMissingAlt).toBe(1);
    expect(result.metrics.wordCount).toBeGreaterThan(20);
    expect(result.metrics.wordCount).toBeLessThan(80); // rough sanity

    expect(result.insights.multipleH1s).toBe(false);
    expect(result.insights.openGraph.title).toBe('OG Title');
    expect(result.insights.openGraph.missing).toContain('description');
    expect(result.insights.openGraph.missing).toContain('image');
    expect(result.insights.titleLengthOk).toBe(true);

    expect(result.insights.security.present).toContain('strict-transport-security');
    expect(result.insights.security.present).toContain('x-frame-options');
    expect(result.insights.security.missing).toContain('content-security-policy');

    expect(result.insights.techLeaks.length).toBeGreaterThan(0);
    expect(result.insights.techLeaks.some((l) => l.includes('Express'))).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Error cases
  // -------------------------------------------------------------------------

  it('categorizes a non-2xx upstream response as UPSTREAM_ERROR', async () => {
    fetchSpy.mockResolvedValueOnce(makeResponse({ status: 503, ok: false }));

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(502);
    expect(result.code).toBe('UPSTREAM_ERROR');
    expect(result.message).toContain('503');
    expect(result.upstreamStatus).toBe(503);
  });

  it('rejects non-HTML content with NOT_HTML', async () => {
    fetchSpy.mockResolvedValueOnce(
      makeResponse({ contentType: 'application/json', body: '{"nope":1}', ok: true })
    );

    const result = await auditUrl('https://example.com/api');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(422);
    expect(result.code).toBe('NOT_HTML');
    expect(result.message).toContain('application/json');
  });

  it('handles fetch timeouts with TIMEOUT', async () => {
    fetchSpy.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          setTimeout(() => reject(err), 10);
        })
    );

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(504);
    expect(result.code).toBe('TIMEOUT');
  });

  it('handles DNS/connection failures with FETCH_FAILED', async () => {
    const err = new Error('fetch failed');
    err.cause = { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' };
    fetchSpy.mockRejectedValueOnce(err);

    const result = await auditUrl('https://nonexistent.bad.domain');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(502);
    expect(result.code).toBe('FETCH_FAILED');
    expect(result.message).toContain('resolve');
  });

  it('handles generic connection failures gracefully', async () => {
    fetchSpy.mockRejectedValueOnce(new Error('Connection reset by peer'));

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(502);
    expect(result.code).toBe('FETCH_FAILED');
    expect(result.message).toContain('Connection failed');
  });

  // -------------------------------------------------------------------------
  // Heuristics & edge cases
  // -------------------------------------------------------------------------

  it('flags a near-empty SPA shell correctly', async () => {
    const html = `
      <!DOCTYPE html>
      <html><head><title>React App</title></head>
      <body>
        <div id="root"></div>
        <script src="/bundle.js"></script>
        <script src="/vendor.js"></script>
        <script>console.log('ok')</script>
      </body></html>`;

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://spa-example.com');

    expect(result.ok).toBe(true);
    expect(result.renderMode).toBe('shell');
    expect(result.warning).toContain('JavaScript-rendered');
    expect(result.metrics.h1Count).toBe(0);
    expect(result.metrics.wordCount).toBe(0);
  });

  it('does not flag a real blog post as a shell', async () => {
    const html = makeHtml({
      title: 'How to Build a Thing',
      h1s: ['How to Build a Thing', 'Wait, two H1s!'], // deliberately 2 h1s
      bodyText:
        '<article><p>' +
        'First you need to plan. Then you execute. Then you iterate. '.repeat(10) +
        '</p></article>',
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://blog.example.com/post-1');

    expect(result.renderMode).toBe('static');
    expect(result.warning).toBeNull();
    expect(result.metrics.h1Count).toBe(2);
    expect(result.insights.multipleH1s).toBe(true);
    expect(result.metrics.wordCount).toBeGreaterThan(20);
  });

  it('counts images without alt correctly, including empty-string alt', async () => {
    const html = makeHtml({
      images: [
        { src: 'a.jpg', alt: 'a photo' },
        { src: 'b.jpg' },          // no alt attr at all
        { src: 'c.jpg', alt: '' }, // empty alt attr — still missing for our purposes
      ],
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');
    expect(result.metrics.imagesMissingAlt).toBe(2);
  });

  it('reports title length warning when outside 30-70 range', async () => {
    const html = makeHtml({ title: 'Hi' });
    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const short = await auditUrl('https://example.com');
    expect(short.insights.titleLengthOk).toBe(false);
    expect(short.raw.titleLength).toBe(2);

    const longHtml = makeHtml({
      title: 'This is an extremely long title that goes way past the recommended limit and is definitely over seventy characters long for sure',
    });
    fetchSpy.mockResolvedValueOnce(makeResponse({ body: longHtml }));

    const long = await auditUrl('https://example.com');
    expect(long.insights.titleLengthOk).toBe(false);
    expect(long.raw.titleLength).toBeGreaterThan(70);
  });

  it('returns zero word count for a minimal valid HTML page', async () => {
    fetchSpy.mockResolvedValueOnce(makeResponse({ body: '<html><body></body></html>' }));
    const result = await auditUrl('https://example.com');
    expect(result.metrics.wordCount).toBe(0);
  });

  it('flags broken image URLs correctly', async () => {
    const html = makeHtml({
      images: [{ src: '/missing.png' }],
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));
    // Mock image fetch to return 404
    fetchSpy.mockResolvedValueOnce(
      makeResponse({ status: 404, ok: false, contentType: 'text/plain' })
    );

    const result = await auditUrl('https://example.com');

    expect(result.ok).toBe(true);
    expect(result.metrics.brokenImages).toBe(1);
    expect(result.metrics.imageDetails.broken).toHaveLength(1);
    expect(result.metrics.imageDetails.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ issue: 'broken image' })])
    );
  });

  it('detects missing security headers', async () => {
    const html = makeHtml({ title: 'Test' });
    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');

    expect(result.insights.security.present).toHaveLength(0);
    expect(result.insights.security.missing).toContain('content-security-policy');
    expect(result.insights.security.missing).toContain('strict-transport-security');
    expect(result.insights.security.missing).toContain('x-frame-options');
    expect(result.insights.security.missing).toContain('x-content-type-options');
    expect(result.insights.security.missing).toContain('referrer-policy');
  });

  it('detects tech stack leaks from headers', async () => {
    const html = makeHtml({ title: 'Test' });
    fetchSpy.mockResolvedValueOnce(
      makeResponse({
        body: html,
        headers: {
          'x-powered-by': 'PHP/8.1',
          'server': 'Apache',
        },
      })
    );

    const result = await auditUrl('https://example.com');

    expect(result.insights.techLeaks.some((l) => l.includes('PHP'))).toBe(true);
    expect(result.insights.techLeaks.some((l) => l.includes('x-powered-by'))).toBe(true);
  });

  it('handles pages with no h1 correctly', async () => {
    const html = makeHtml({
      title: 'No H1 Page',
      bodyText: '<p>Some content but no headings</p>',
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');

    expect(result.metrics.h1Count).toBe(0);
    expect(result.insights.headingHierarchy.missingH1).toBe(true);
  });

  it('handles pages with proper heading hierarchy', async () => {
    const html = makeHtml({
      title: 'Structured Page',
      h1s: ['Main Title'],
      bodyText: '<h2>Section One</h2><h3>Subsection</h3>',
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');

    expect(result.insights.headingHierarchy.counts.h1).toBe(1);
    expect(result.insights.headingHierarchy.counts.h2).toBe(1);
    expect(result.insights.headingHierarchy.counts.h3).toBe(1);
    expect(result.insights.headingHierarchy.missingH1).toBe(false);
    expect(result.insights.headingHierarchy.missingH2).toBe(false);
  });

  it('detects noindex/nofollow robots directives', async () => {
    const html = makeHtml({
      title: 'Private Page',
      extraHead: '<meta name="robots" content="noindex, nofollow">',
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');

    expect(result.insights.noIndex).toBe(true);
    expect(result.insights.noFollow).toBe(true);
    expect(result.insights.robots).toBe('noindex, nofollow');
  });

  it('detects canonical URL', async () => {
    const html = makeHtml({
      title: 'Test',
      extraHead: '<link rel="canonical" href="https://example.com/canonical-page">',
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');

    expect(result.insights.canonical).toBe('https://example.com/canonical-page');
  });

  it('detects schema.org JSON-LD markup', async () => {
    const schemaMarkup = `<script type="application/ld+json">{"@type":"Article"}</script>`;
    const html = makeHtml({
      title: 'Article',
      extraHead: schemaMarkup,
    });

    fetchSpy.mockResolvedValueOnce(makeResponse({ body: html }));

    const result = await auditUrl('https://example.com');

    expect(result.insights.schema).toBe(1);
  });
});