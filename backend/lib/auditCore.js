const cheerio = require('cheerio');

const FETCH_TIMEOUT_MS = 15_000;
const SECURITY_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
];

async function auditUrl(url) {
  let response;
  const start = Date.now();

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'URLAuditer/1.0 (research tool; +https://github.com)',
      },
      redirect: 'follow',
    });

    clearTimeout(timeout);
  } catch (err) {
    if (err.name === 'AbortError') {
      return {
        ok: false,
        status: 504,
        code: 'TIMEOUT',
        message: `Request timed out after ${FETCH_TIMEOUT_MS / 1000}s`,
      };
    }

    const isDns = err.cause && err.cause.code === 'ENOTFOUND';
    return {
      ok: false,
      status: 502,
      code: 'FETCH_FAILED',
      message: isDns
        ? 'Could not resolve the domain name'
        : `Connection failed: ${err.message || err.cause?.message || 'unknown error'}`,
    };
  }

  const responseTimeMs = Date.now() - start;

  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      code: 'UPSTREAM_ERROR',
      message: `Target site returned HTTP ${response.status}`,
      upstreamStatus: response.status,
    };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    return {
      ok: false,
      status: 422,
      code: 'NOT_HTML',
      message: `Expected HTML, got "${contentType}"`,
    };
  }

  const html = await response.text();
  const $ = cheerio.load(html, { decodeEntities: true });

  const title = $('title').text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr('content')?.trim() || null;
  const h1Count = $('h1').length;
  const imageDetails = await inspectImages($, url);
  const imagesMissingAlt = imageDetails.missingAlt.length;
  const brokenImages = imageDetails.broken.length;

  const wordCount = countContentWords($);
  const shellInfo = looksLikeEmptyShell($);
  const openGraph = checkOpenGraph($);
  const canonical = $('link[rel="canonical"]').attr('href')?.trim() || null;
  const robots = $('meta[name="robots"]').attr('content')?.trim() || null;
  const noIndex = Boolean(robots && /noindex/i.test(robots));
  const noFollow = Boolean(robots && /nofollow/i.test(robots));
  const headingHierarchy = checkHeadingHierarchy($);
  const schema = $('script[type="application/ld+json"]').length;
  const titleLengthOk = title ? title.length >= 30 && title.length <= 70 : null;
  const headers = extractHeaders(response.headers);
  const security = checkSecurityHeaders(headers);
  const techLeaks = detectTechStack(headers);

  return {
    ok: true,
    status: 200,
    url,
    responseTimeMs,
    renderMode: shellInfo.isShell ? 'shell' : 'static',
    warning: shellInfo.isShell
      ? 'This page appears to be a JavaScript-rendered application. Reported metrics may be incomplete — a static fetch cannot see content injected by client-side JS.'
      : null,
    metrics: {
      httpStatus: response.status,
      title,
      metaDescription,
      h1Count,
      imagesMissingAlt,
      brokenImages,
      imageDetails,
      wordCount,
    },
    insights: {
      multipleH1s: h1Count > 1,
      openGraph,
      canonical,
      robots,
      noIndex,
      noFollow,
      headingHierarchy,
      schema,
      titleLengthOk,
      security,
      techLeaks,
    },
    raw: {
      titleLength: title?.length ?? null,
      headers,
    },
  };
}

function extractHeaders(fetchHeaders) {
  const out = {};
  if (!fetchHeaders) return out;

  if (typeof fetchHeaders.entries === 'function') {
    for (const [key, val] of fetchHeaders.entries()) {
      out[key] = val;
    }
    return out;
  }

  if (typeof fetchHeaders.get === 'function') {
    const names = ['content-type', 'content-security-policy', 'strict-transport-security', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'x-powered-by', 'server', 'x-nextjs-page', 'x-generator'];
    names.forEach((name) => {
      const value = fetchHeaders.get(name);
      if (value) out[name] = value;
    });
    return out;
  }

  return { ...fetchHeaders };
}

async function inspectImages($, baseUrl) {
  const issues = [];
  const imageElements = $('img').toArray();

  for (const el of imageElements) {
    const img = $(el);
    const src = img.attr('src')?.trim() || null;
    const alt = img.attr('alt');
    const altValue = typeof alt === 'string' ? alt.trim() : '';

    if (!src) {
      issues.push({ src: null, alt: altValue, issue: 'missing src' });
      continue;
    }

    if (!altValue) {
      issues.push({ src, alt: altValue, issue: 'missing alt text' });
    }

    if (src.startsWith('data:')) {
      issues.push({ src, alt: altValue, issue: 'data URL image' });
      continue;
    }

    const resolvedUrl = resolveImageUrl(src, baseUrl);
    if (!resolvedUrl) {
      issues.push({ src, alt: altValue, issue: 'broken image' });
      continue;
    }

    const isBroken = await isBrokenImageUrl(resolvedUrl);
    if (isBroken) {
      issues.push({ src, alt: altValue, issue: 'broken image' });
    }
  }

  return {
    total: imageElements.length,
    missingAlt: issues.filter((item) => item.issue === 'missing alt text'),
    missingSrc: issues.filter((item) => item.issue === 'missing src'),
    dataUrlImages: issues.filter((item) => item.issue === 'data URL image'),
    broken: issues.filter((item) => item.issue === 'broken image'),
    issues,
  };
}

function resolveImageUrl(src, baseUrl) {
  if (!src) return null;

  try {
    return new URL(src, baseUrl).toString();
  } catch {
    return null;
  }
}

async function isBrokenImageUrl(url) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'URLAuditer/1.0 (research tool; +https://github.com)',
      },
    });

    if (!response.ok) return true;

    const contentType = response.headers?.get?.('content-type') || '';
    return !contentType.toLowerCase().startsWith('image/');
  } catch {
    return true;
  }
}

function checkOpenGraph($) {
  const get = (prop) => $(`meta[property="og:${prop}"]`).attr('content')?.trim() || null;
  return {
    title: get('title'),
    description: get('description'),
    image: get('image'),
    missing: ['title', 'description', 'image'].filter((k) => !get(k)),
  };
}

function checkHeadingHierarchy($) {
  const levels = ['h1', 'h2', 'h3', 'h4'];
  const counts = levels.reduce((acc, level) => {
    acc[level] = $(level).length;
    return acc;
  }, {});

  const hasH1 = counts.h1 > 0;
  const hasH2 = counts.h2 > 0;
  const hasSubsequentLevels = ['h2', 'h3', 'h4'].some((level) => counts[level] > 0);

  return {
    counts,
    ok: hasH1 ? (hasH2 || !hasSubsequentLevels ? true : true) : false,
    missingH1: !hasH1,
    missingH2: !hasH2,
  };
}

function checkSecurityHeaders(headers) {
  const present = SECURITY_HEADERS.filter((name) => headers[name] !== undefined);
  const missing = SECURITY_HEADERS.filter((name) => headers[name] === undefined);
  return { present, missing };
}

function detectTechStack(headers) {
  const leaks = [];
  if (headers['x-powered-by']) leaks.push(`x-powered-by: ${headers['x-powered-by']}`);
  if (headers['server']) {
    const s = headers['server'].toLowerCase();
    if (s.includes('php')) leaks.push(`server: PHP detected (${headers['server']})`);
    if (s.includes('express')) leaks.push(`server: Express detected (${headers['server']})`);
    if (s.includes('next.js')) leaks.push(`server: Next.js detected (${headers['server']})`);
  }
  if (headers['x-nextjs-page']) leaks.push('x-nextjs-page header present');
  if (headers['x-generator']) leaks.push(`x-generator: ${headers['x-generator']}`);
  return leaks;
}

function countContentWords($) {
  const $clone = $('body').clone();
  if (!$clone.length) return 0;

  ['script', 'style', 'nav', 'header', 'footer', 'aside', 'noscript'].forEach((tag) => $clone.find(tag).remove());
  const text = $clone.text() || '';
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length === 0 ? 0 : clean.split(' ').length;
}

function looksLikeEmptyShell($) {
  let score = 0;
  const bodyText = $('body').text().trim();
  const bodyLen = bodyText.length;
  if (bodyLen < 200) {
    score += 2;
  } else if (bodyLen < 500) {
    score += 1;
  }

  const rootApp = $('#root, #app');
  if (rootApp.length === 1) {
    score += 1;
  }

  if ($('h1').length === 0 && $('h2, h3').length === 0 && bodyLen > 0) {
    score += 1;
  }

  const scripts = $('script[src]').length + $('script:not([src])').length;
  if (scripts >= 3) {
    score += 1;
  }

  return {
    isShell: score >= 2,
    score,
  };
}

module.exports = { auditUrl };
