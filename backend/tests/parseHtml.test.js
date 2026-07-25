const { parseHtml } = require('../lib/parseHtml');

describe('parseHtml', () => {
  it('returns the expected metrics for a realistic document', () => {
    const html = `<!DOCTYPE html>
<html>
  <head>
    <title>Accessible Audit Page for SEO and Accessibility Review</title>
    <meta name="description" content="A helpful page for testing the auditor." />
  </head>
  <body>
    <nav>Primary navigation</nav>
    <h1>Welcome to the audit tool</h1>
    <p>Sample page for auditing.</p>
    <p>It should parse well.</p>
    <img src="/one.png" alt="Example one" />
    <img src="/two.png" />
    <footer>Footer content</footer>
  </body>
</html>`;

    const report = parseHtml(html);

    expect(report.title).toBe('Accessible Audit Page for SEO and Accessibility Review');
    expect(report.metaDescription).toBe('A helpful page for testing the auditor.');
    expect(report.h1Count).toBe(1);
    expect(report.imagesMissingAlt).toBe(1);
    expect(report.wordCount).toBe(13);
    expect(report.renderMode).toBe('static');
    expect(report.warning).toBeNull();
    expect(report.insights.multipleH1).toBe(false);
    expect(report.insights.titleLengthFlag).toBe(false);
  });

  it('returns safe defaults for empty or malformed markup', () => {
    const report = parseHtml('<div>Just a fragment</div>');

    expect(report.title).toBeNull();
    expect(report.metaDescription).toBeNull();
    expect(report.h1Count).toBe(0);
    expect(report.imagesMissingAlt).toBe(0);
    expect(report.wordCount).toBe(3);
    expect(report.renderMode).toBe('static');
    expect(report.warning).toBeNull();
  });

  it('flags spartan shell markup as a likely client-rendered page', () => {
    const report = parseHtml('<html><body><div id="root"></div><script src="/app.js"></script></body></html>');

    expect(report.renderMode).toBe('shell');
    expect(report.warning).toContain('JavaScript-rendered application');
    expect(report.wordCount).toBe(0);
  });
});
