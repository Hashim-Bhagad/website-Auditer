// auditCore.js, this file contains the core logic for auditing a URL, 
// including fetching the page, parsing the HTML, 
// and extracting metrics and insights. 
// It is used by the audit.js module to perform the actual audit.

// import the cheerio library for parsing HTML
import * as cheerio from 'cheerio';
import {
  FetchFailedError,
  TimeoutError,
  NotHtmlError,
  UpstreamError,
} from './errors.js';

// maximum time to wait for a fetch request before timing out (in milliseconds)
const FETCH_TIMEOUT_MS = 15_000; 
// list of security-related HTTP headers to check for in the response
const SECURITY_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
];

async function auditUrl(url) {
  let response; // variable to store the HTTP response from the fetch request
  const start = Date.now(); // record the start time to measure response time

  try {
    // create an AbortController to allow aborting the fetch request if it takes too long
    const controller = new AbortController();
    // timeout function to abort the fetch request after FETCH_TIMEOUT_MS milliseconds
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    response = await fetch(url, {
      signal: controller.signal, // attach the abort signal to the fetch request
      method: 'GET', // use the GET method to fetch the page
      // send a custom User-Agent header to identify the request
      headers: {
        'User-Agent': 'URLAuditer/1.0 (research tool; +https://github.com)',
      },
      // automatically follow redirects if the server responds with a redirect status
      redirect: 'follow',
    });

    clearTimeout(timeout); // clear the timeout if the fetch request completes successfully before the timeout
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new TimeoutError(`Request timed out after ${FETCH_TIMEOUT_MS / 1000}s`);
    }

    const isDns = err.cause && err.cause.code === 'ENOTFOUND';
    const message = isDns
      ? 'Could not resolve the domain name'
      : `Connection failed: ${err.message || err.cause?.message || 'unknown error'}`;
    throw new FetchFailedError(message);
  }
// calculate the total response time for the fetch request
  const responseTimeMs = Date.now() - start;

  if (!response.ok) {
    throw new UpstreamError(`Target site returned HTTP ${response.status}`, response.status);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    throw new NotHtmlError(`Expected HTML, got "${contentType}"`);
  }
// read the response body as text and load it into cheerio for parsing
  const html = await response.text();
  // load the HTML into cheerio for parsing and extracting metrics
  const $ = cheerio.load(html, { decodeEntities: true });

// extract the page title from the <title> tag, or null if not found
  const title = $('title').text().trim() || null; 

// extract the meta description from the <meta name="description"> tag, or null if not found
  const metaDescription = $('meta[name="description"]').attr('content')?.trim() || null; 

// count the number of <h1> tags on the page
  const h1Count = $('h1').length; 

// inspect the images on the page to check for missing alt text and broken images
  const imageDetails = await inspectImages($, url); 
  const imagesMissingAlt = imageDetails.missingAlt.length; 
  const brokenImages = imageDetails.broken.length; 

  // count the number of words in the visible content of the page, excluding scripts, styles, and navigation elements
  const wordCount = countContentWords($); 

// check if the page appears to be a JavaScript-rendered application (a "shell") and return a warning if so
  const shellInfo = looksLikeEmptyShell($); 

  // check for Open Graph tags and return any missing tags
  const openGraph = checkOpenGraph($); 
  // extract other SEO-related information from the page, such as canonical URL, robots meta tag, and heading hierarchy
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
    warning: shellInfo.isShell // flag a warning if the page appears to be a JavaScript-rendered application (a "shell")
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
// helper function to extract headers from the fetch response
function extractHeaders(fetchHeaders) {
  const out = {}; // object to store the extracted headers
  if (!fetchHeaders) return out;

  // standard way to iterate over headers if the Headers object supports the entries() method
  if (typeof fetchHeaders.entries === 'function') {
    for (const [key, val] of fetchHeaders.entries()) {
      out[key] = val;
    }
    return out;
  }
  // fallback for environments where the Headers object does not support entries()
  if (typeof fetchHeaders.get === 'function') {
    const names = ['content-type', 'content-security-policy', 'strict-transport-security', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'x-powered-by', 'server', 'x-nextjs-page', 'x-generator'];
    names.forEach((name) => {
      const value = fetchHeaders.get(name);
      if (value) out[name] = value;
    });
    return out;
  }
// fallback for environments where the Headers object is a plain object
  return { ...fetchHeaders };
}
// helper function to inspect images on the page for missing alt text and broken images
async function inspectImages($, baseUrl) {
  const issues = []; // array to store information about images with issues (missing alt text, missing src, data URL images, broken images)
  const imageElements = $('img').toArray(); // array of <img> elements on the page

  for (const el of imageElements) { // iterate over each <img> element on the page
    const img = $(el); // wrap the <img> element in a cheerio object for easier manipulation
    const src = img.attr('src')?.trim() || null; // get the src attribute value, or null if not present//
    const alt = img.attr('alt');
    // get the alt attribute value, or an empty string if not present
    const altValue = typeof alt === 'string' ? alt.trim() : ''; 
    // check for missing src attribute, missing alt text, data URL images, and broken images
    if (!src) {
      issues.push({ src: null, alt: altValue, issue: 'missing src' });
      continue;
    }

    if (!altValue) {
      issues.push({ src, alt: altValue, issue: 'missing alt text' });
    }

    if (src.startsWith('data:')) { // check if the src attribute is a data URL (base64-encoded image)
      issues.push({ src, alt: altValue, issue: 'data URL image' });
      continue;
    }
    // resolve the image URL relative to the base URL of the page and check if the image is broken
    const resolvedUrl = resolveImageUrl(src, baseUrl);
    if (!resolvedUrl) {
      issues.push({ src, alt: altValue, issue: 'broken image' });
      continue;
    }
    // check if the resolved image URL is broken (returns a non-2xx status code or is not an image)
    const isBroken = await isBrokenImageUrl(resolvedUrl);
    if (isBroken) {
      issues.push({ src, alt: altValue, issue: 'broken image' });
    }
  }

  return { // return an object containing the total number of images, arrays of images with specific issues, and the full list of issues
    total: imageElements.length,
    missingAlt: issues.filter((item) => item.issue === 'missing alt text'),
    missingSrc: issues.filter((item) => item.issue === 'missing src'),
    dataUrlImages: issues.filter((item) => item.issue === 'data URL image'),
    broken: issues.filter((item) => item.issue === 'broken image'),
    issues,
  };
}
// helper function to resolve a relative image URL to an absolute URL based on the base URL of the page
function resolveImageUrl(src, baseUrl) {
  if (!src) return null;

  try {
    return new URL(src, baseUrl).toString(); // new URL() automatically resolves relative URLs against the base URL
  } catch {
    return null; // return null if the URL is invalid or cannot be resolved
  }
}
// helper function to check if a given image URL is broken (returns a non-2xx status code or is not an image)
async function isBrokenImageUrl(url) {
  try {
    // fetch the image URL with a GET request and a custom User-Agent header
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'URLAuditer/1.0 (research tool; +https://github.com)',
      },
    });

    if (!response.ok) return true;

    const contentType = response.headers?.get?.('content-type') || ''; // get the content-type header from the response, or an empty string if not present
    return !contentType.toLowerCase().startsWith('image/'); // return true if the content-type does not start with "image/", indicating that the URL is not an image
  } catch {
    return true; // return true if the fetch request fails (e.g., network error, DNS resolution error, etc.), indicating that the image URL is broken
  }
}
// helper function to check for Open Graph tags in the HTML and return any missing tags
function checkOpenGraph($) {
  const get = (prop) => $(`meta[property="og:${prop}"]`).attr('content')?.trim() || null;
  return {
    title: get('title'),
    description: get('description'),
    image: get('image'),
    missing: ['title', 'description', 'image'].filter((k) => !get(k)),
  };
}

// helper function to check the heading hierarchy of the page and return information about missing headings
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
// helper function to check for the presence of security-related HTTP headers in the response
function checkSecurityHeaders(headers) {
  const present = SECURITY_HEADERS.filter((name) => headers[name] !== undefined);
  const missing = SECURITY_HEADERS.filter((name) => headers[name] === undefined);
  return { present, missing };
}
// helper function to detect the technology stack used by the website based on HTTP headers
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
  const $clone = $('body').clone(); // create a clone of the <body> element to avoid modifying the original DOM
  if (!$clone.length) return 0;

  ['script', 'style', 'nav', 'header', 'footer', 'aside', 'noscript'].forEach((tag) => $clone.find(tag).remove()); // remove non-visible elements from the cloned <body> to focus on visible content
  const text = $clone.text() || ''; // extract the text content from the cleaned-up cloned <body>
  const clean = text.replace(/\s+/g, ' ').trim(); // normalize whitespace and trim leading/trailing spaces to prepare for word counting
  return clean.length === 0 ? 0 : clean.split(' ').length; // count the number of words in the cleaned-up text by splitting on spaces and returning the length of the resulting array
}
// helper function to check if the page appears to be a JavaScript-rendered application (a "shell") based on the content of the <body> element
function looksLikeEmptyShell($) {
  let score = 0; // initialize a score to determine if the page is likely a shell
  const bodyText = $('body').text().trim(); // get the text content of the <body> element and trim whitespace
  const bodyLen = bodyText.length; // get the length of the text content to assess how much visible content is present
  if (bodyLen < 200) { //   if the length of the visible content is less than 200 characters, increase the score by 2
    score += 2;
  } else if (bodyLen < 500) { // if the length of the visible content is between 200 and 500 characters, increase the score by 1
    score += 1;
  }
// check for the presence of a root application element (e.g., <div id="root"> or <div id="app">) and increase the score if found
  const rootApp = $('#root, #app');
  if (rootApp.length === 1) {
    score += 1;
  }

  if ($('h1').length === 0 && $('h2, h3').length === 0 && bodyLen > 0) { // if there are no <h1> or <h2>/<h3> headings and there is some visible content, increase the score by 1
    score += 1;
  }

  const scripts = $('script[src]').length + $('script:not([src])').length; // count the number of <script> elements on the page, both with and without a src attribute
  if (scripts >= 3) { // if there are 3 or more <script> elements, increase the score by 1, as this may indicate a JavaScript-heavy page
    score += 1;
  }

  return { // return an object indicating whether the page is likely a shell and the calculated score
    isShell: score >= 2,
    score,
  };
}

export { auditUrl }; // export the auditUrl function for use in other modules
