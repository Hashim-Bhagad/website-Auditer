# Website Auditor

Website Auditor is a lightweight web app that audits a page for SEO, accessibility, and security signals. Enter any URL and get a structured report covering titles, meta descriptions, headings, images, Open Graph tags, security headers, tech stack leaks, and shell-page detection.

Built as a **Node.js/Express** API with a **React/Vite** frontend, designed for easy deployment on Render and Vercel.

---

## How It Was Built

### Architecture Overview

The app follows a clean separation between the API layer and the audit logic:

- **Backend API** — Express server (`backend/server.js`) exposes `POST /api/audit` and `GET /health`. CORS is configured for cross-origin requests from the frontend.
- **Core audit engine** — `backend/lib/auditCore.js` fetches the page via `fetch()`, parses HTML with [cheerio](https://github.com/cheeriojs/cheerio), and extracts metrics using pure functions for each diagnostic dimension.
- **Error handling layer** — `backend/lib/audit.js` wraps the core engine with error mapping. Custom error classes (`TimeoutError`, `NotHtmlError`, `UpstreamError`, etc.) carry structured metadata and are mapped to appropriate HTTP status codes.
- **URL validation** — `backend/lib/validate.js` normalizes and validates URLs before any fetch is attempted.
- **Frontend** — `frontend/src/` is a Vite + React app that calls the API and renders the report in a card-based layout.

### Key Technical Decisions

| Decision | Why |
|----------|-----|
| **Static fetch (no headless browser)** | Keeps the bundle small (~50MB vs 250MB+ with Chromium) and cold starts fast on Render. SPA pages get a `renderMode: "shell"` warning instead of incomplete metrics. |
| **Cheerio for HTML parsing** | jQuery-like API for extracting titles, meta tags, headings, images — no DOM or browser runtime needed. |
| **15-second fetch timeout** | Uses `AbortController` to prevent slow upstream servers from hanging the event loop. |
| **Typed error classes** | Each error carries `name`, `statusCode`, and `code` fields so the API and clients can route errors predictably. |
| **Functional helper pattern** | Each diagnostic (heading hierarchy, OG tags, shell detection, word count) is a standalone function operating on a cheerio `$` object — easy to test independently. |

---

## What It Checks

- **Page title** — extracted from `<title>`, flagged if under 30 or over 70 characters
- **Meta description** — from `<meta name="description">`
- **Heading structure** — h1/h2/h3/h4 counts, missing h1 detection
- **Images** — missing `alt` text, missing `src`, data URIs, broken image URLs
- **Open Graph tags** — `og:title`, `og:description`, `og:image`
- **Canonical URL** — from `<link rel="canonical">`
- **Robots directives** — `noindex`, `nofollow` from `<meta name="robots">`
- **Schema.org markup** — detects `application/ld+json` scripts
- **Security headers** — checks for CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy
- **Tech stack leaks** — detects `X-Powered-By`, `Server`, `X-NextJS-Page`, `X-Generator` headers
- **SPA shell detection** — scores pages that look like client-rendered apps (empty body, `#root`/`#app` div, many scripts)
- **Word count** — visible content only (excludes `<script>`, `<style>`, `<nav>`, `<footer>`, `<aside>`)

---

## Testing Strategy

The project uses **Jest** with mocked `fetch` calls to test the audit logic without real network requests. All tests live in `backend/tests/`.

### Test Pattern

We use two test helpers to simulate real HTTP responses:

```javascript
// makeResponse — builds fake fetch responses
function makeResponse({ status, contentType, body, headers }) { ... }

// makeHtml — builds realistic HTML strings
function makeHtml({ title, metaDesc, h1s, images, bodyText, extraHead }) { ... }
```

This means every test is a **small piece of HTML plus a mock response** — no external URLs, no flaky network, and every edge case is reproducible.

### 44 Tests Covering Real-World Scenarios

#### Happy Path — A Complete, Well-Structured Page

Verifies the full report shape when a page has all expected SEO elements: a meaningful title, meta description, proper h1, images (some with alt text), security headers, OG tags, canonical URL, and enough content to pass shell detection.

#### Failure & Error Cases

| Test Scenario | What It Simulates | Expected Outcome |
|---------------|-------------------|------------------|
| **Upstream error** | Server returns HTTP 503 | `UPSTREAM_ERROR` with 502 status |
| **Non-HTML response** | API endpoint returns JSON | `NOT_HTML` with 422 status |
| **Request timeout** | Fetch hangs past 15s | `TIMEOUT` with 504 status |
| **DNS failure** | Domain doesn't resolve | `FETCH_FAILED` with "Could not resolve" message |
| **Connection error** | Network reset by peer | `FETCH_FAILED` with "Connection failed" message |

#### Heuristics & Edge Cases

| Test Scenario | What It Simulates | What It Verifies |
|---------------|-------------------|------------------|
| **SPA shell** | React app with `#root`, empty body, multiple scripts | `renderMode: "shell"`, warning message, zero word count |
| **Real blog post** | Rich content, multiple h1s | Not flagged as shell, `multipleH1s: true` |
| **Missing alt text** | Images with no alt, empty alt, and proper alt | Counts only the two missing ones |
| **Title length** | 2-char title and 80+ char title | `titleLengthOk: false` in both cases |
| **Minimal page** | Empty `<body>` | Word count is 0 |
| **Broken images** | 404 on image URL | `brokenImages: 1`, issue detail in `imageDetails` |
| **Security headers** | No security headers in response | All 5 security headers listed as missing |
| **Tech leaks** | `X-Powered-By: PHP/8.1`, `Server: Apache` | Detected in `techLeaks` array |
| **No h1** | Page with no headings at all | `missingH1: true` |
| **Proper heading hierarchy** | h1 → h2 → h3 structure | All counts correct, no missing headings |
| **Robots directives** | `noindex, nofollow` meta tag | `noIndex: true`, `noFollow: true` |
| **Canonical URL** | `<link rel="canonical">` present | URL extracted correctly |
| **JSON-LD schema** | `<script type="application/ld+json">` | `schema: 1` |

---

## Local Development

### Backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev     # starts on http://localhost:3000
npm test        # runs all 44 tests
```

### Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev     # starts Vite dev server
```

The frontend expects the backend at `VITE_API_URL` (default: `http://localhost:3000`).

---

## API

### POST /api/audit

**Request:**

```json
{
  "url": "https://example.com"
}
```

**Success response (200):**

```json
{
  "ok": true,
  "url": "https://example.com",
  "responseTimeMs": 234,
  "renderMode": "static",
  "warning": null,
  "title": "Example Domain",
  "metaDescription": "A description of the page.",
  "h1Count": 1,
  "imagesMissingAlt": 0,
  "brokenImages": 0,
  "wordCount": 120,
  "insights": {
    "multipleH1s": false,
    "openGraph": {
      "title": "OG Title",
      "description": null,
      "image": null,
      "missing": ["description", "image"]
    },
    "canonical": "https://example.com/",
    "robots": null,
    "noIndex": false,
    "noFollow": false,
    "headingHierarchy": {
      "counts": { "h1": 1, "h2": 3, "h3": 0, "h4": 0 },
      "ok": true,
      "missingH1": false,
      "missingH2": false
    },
    "schema": 0,
    "titleLengthOk": true,
    "security": {
      "present": ["x-content-type-options"],
      "missing": ["content-security-policy", "strict-transport-security", "x-frame-options", "referrer-policy"]
    },
    "techLeaks": []
  }
}
```

**Error responses:**

| Status | Error | Meaning |
|--------|-------|---------|
| 400 | `INVALID_URL` | URL missing, malformed, or unsupported protocol |
| 422 | `NOT_HTML` | Target doesn't return HTML content |
| 502 | `FETCH_FAILED` | DNS/connection error |
| 502 | `UPSTREAM_ERROR` | Target returned non-2xx status |
| 504 | `TIMEOUT` | Request exceeded 15-second limit |

```json
{
  "error": "TIMEOUT",
  "message": "Request timed out after 15s"
}
```

### GET /health

```json
{ "status": "ok" }
```

---

## Design Decisions

### 1. Static Fetching Over Headless Rendering

The tool fetches pages using plain `fetch()` without Puppeteer or Playwright. This keeps the deployment small (~50MB vs 250MB+) and avoids cold-start delays on serverless platforms. Pages built entirely with client-side JavaScript are flagged with `renderMode: "shell"` and a warning, rather than reporting misleadingly empty metrics.

### 2. Pure Parsing Logic Separated from the Server Layer

Every diagnostic function (`checkHeadingHierarchy`, `checkOpenGraph`, `looksLikeEmptyShell`, `countContentWords`, etc.) operates on a cheerio object — no HTTP, no Express, no side effects. This makes them independently testable and keeps the HTTP layer a thin wrapper.

### 3. Typed Error Classes Mapped to HTTP Status Codes

Custom error classes (`InvalidUrlError`, `TimeoutError`, `NotHtmlError`, `FetchFailedError`, `UpstreamError`) carry structured metadata. The server maps error names to HTTP responses using a lookup table, which makes error handling predictable for API consumers and keeps the core audit code free of HTTP concerns.

### 4. Mocked-Network Testing Strategy

Instead of hitting real URLs in tests, the suite mocks `global.fetch` with helper functions that simulate HTTP responses. This means every edge case (timeout, DNS failure, broken images, SPA shell) is reproducible on every test run without network flakiness or external dependencies.

---

## Project Structure

```
backend/
├── lib/
│   ├── audit.js         # API wrapper with error mapping
│   ├── auditCore.js     # Core fetch + HTML parsing + metric extraction
│   ├── errors.js        # Custom error classes
│   ├── errorMap.js      # Error-name-to-HTTP-status mapping
│   └── validate.js      # URL validation
├── tests/
│   ├── auditUrl.test.js # 44 integration tests (mocked fetch)
│   ├── validate.test.js # URL validation tests
│   ├── errors.test.js   # Error class tests
│   └── server.test.js   # HTTP endpoint tests with supertest
├── server.js            # Express app
└── package.json
frontend/
├── src/
│   ├── App.jsx          # Main app with form + report display
│   ├── api.js           # API client
│   └── components/
│       ├── UrlForm.jsx      # URL input form
│       ├── ReportCard.jsx   # Audit result display
│       └── ErrorMessage.jsx # Error display
└── package.json
```

---

## Deployment

### Backend on Render

1. Create a new Web Service in Render.
2. Set root directory to `backend`.
3. Build: `npm install`, Start: `npm start`.
4. Add `FRONTEND_URL` environment variable pointing to your frontend.

### Frontend on Vercel

1. Create a new Vercel project with root directory `frontend`.
2. Build: `npm run build`, Output: `dist`.
3. Add `VITE_API_URL` environment variable pointing to your Render backend.
