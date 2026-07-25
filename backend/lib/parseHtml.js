const cheerio = require('cheerio');

function looksLikeEmptyShell(html) {
  const normalized = String(html || '').replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  const text = normalized.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const baseShellPattern = /<(div|main|section)[^>]+id=["'](?:root|app|__next)["']/i;
  const hasShellMarkup = baseShellPattern.test(normalized);
  return hasShellMarkup && text.length < 80;
}

function parseHtml(html, { headers = {} } = {}) {
  const $ = cheerio.load(html || '');
  const title = $('title').first().text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr('content')?.trim() || null;
  const h1Count = $('h1').length;
  const imagesMissingAlt = $('img').filter((_, el) => !$(el).attr('alt') || $(el).attr('alt').trim() === '').length;

  const $body = $('body').clone();
  $body.find('nav, footer, script, style').remove();
  const bodyText = $body.text().replace(/\s+/g, ' ').trim();
  const words = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  const hasShell = looksLikeEmptyShell(html || '');
  const warning = hasShell
    ? 'This page appears to be a JavaScript-rendered application. Reported metrics may be incomplete — a static fetch cannot see content injected by client-side JavaScript.'
    : null;

  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() || null;
  const ogDescription = $('meta[property="og:description"]').attr('content')?.trim() || null;
  const ogImage = $('meta[property="og:image"]').attr('content')?.trim() || null;
  const titleLength = title ? title.length : 0;
  const titleLengthOk = titleLength >= 30 && titleLength <= 70;

  const headerMap = new Map();
  if (headers && typeof headers.get === 'function') {
    ['content-security-policy', 'strict-transport-security', 'x-frame-options', 'x-content-type-options', 'x-powered-by'].forEach((name) => {
      const value = headers.get(name);
      if (value) headerMap.set(name, value);
    });
  }

  const securityPresent = Array.from(headerMap.keys()).filter((name) => name !== 'x-powered-by');
  const securityMissing = ['content-security-policy', 'strict-transport-security', 'x-frame-options'].filter((name) => !headerMap.has(name));
  const techLeaks = [];
  if (headerMap.has('x-powered-by')) {
    techLeaks.push(`x-powered-by: ${headerMap.get('x-powered-by')}`);
  }

  const insights = {
    ogTags: {
      title: Boolean(ogTitle),
      description: Boolean(ogDescription),
      image: Boolean(ogImage),
    },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      image: ogImage,
      missing: ['description', 'image'].filter((name) => {
        if (name === 'description') return !ogDescription;
        return !ogImage;
      }),
    },
    titleLengthFlag: !titleLengthOk,
    titleLengthOk,
    multipleH1: h1Count > 1,
    multipleH1s: h1Count > 1,
    security: {
      present: securityPresent,
      missing: securityMissing,
    },
    techLeaks,
  };

  return {
    title,
    metaDescription,
    h1Count,
    imagesMissingAlt,
    wordCount: words,
    renderMode: hasShell ? 'shell' : 'static',
    warning,
    insights,
    raw: {
      titleLength,
    },
  };
}

module.exports = {
  parseHtml,
  looksLikeEmptyShell,
};
