# Website Auditor API

A REST API that audits websites for SEO health, accessibility, and image optimization. Given a URL, it fetches the page and returns structured diagnostics including title/meta analysis, heading hierarchy, Open Graph tags, security headers, and image issues.

## Setup

### Prerequisites

- Node.js 18+ (for native `fetch` support)
- npm

### Installation

```bash
cd backend
npm install
```

### Running the Server

```bash
# Development (with hot reload)
npm run dev

# Production
npm start
```

The server starts on port 3000 by default. Set the `PORT` environment variable to change this.

### Running Tests

```bash
npm test
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |
| `FRONTEND_URL` | Allowed frontend origin | — |
| `NODE_ENV` | `development` or `production` | `development` |

## API Contract

### POST `/api/audit`

Audits a URL and returns SEO, accessibility, and image diagnostics.

**Request**

```json
POST /api/audit
Content-Type: application/json

{
  "url": "https://example.com"
}
```

**Success Response (200)**

```json
{
  "ok": true,
  "url": "https://example.com",
  "responseTimeMs": 234,
  "renderMode": "static",
  "warning": null,
  "title": "Example Domain",
  "metaDescription": "A descriptive paragraph about the page.",
  "h1Count": 1,
  "imagesMissingAlt": 2,
  "brokenImages": 0,
  "wordCount": 342,
  "insights": {
    "multipleH1s": false,
    "openGraph": {
      "title": "Example",
      "description": null,
      "image": "https://example.com/og-image.png",
      "missing": ["description"]
    },
    "canonical": "https://example.com/",
    "robots": "index, follow",
    "noIndex": false,
    "noFollow": false,
    "headingHierarchy": {
      "counts": { "h1": 1, "h2": 4, "h3": 2, "h4": 0 },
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

**Error Responses**

| Status | Error | Description |
|--------|-------|-------------|
| 400 | `INVALID_URL` | Missing, malformed, or unsupported URL |
| 422 | `NOT_HTML` | Target doesn't return HTML |
| 502 | `FETCH_FAILED` | Could not connect to target |
| 502 | `UPSTREAM_ERROR` | Target returned non-2xx status |
| 504 | `TIMEOUT` | Request exceeded 15s timeout |

**Example error response:**

```json
{
  "error": "FETCH_FAILED",
  "message": "Could not resolve the domain name"
}
```

### GET `/health`

Health check endpoint.

```json
GET /health

{ "status": "ok" }
```

## Design Decisions

### 1. Static Fetching Only (No JavaScript Rendering)

**Decision:** The auditor uses Node.js `fetch` to retrieve pages without a browser runtime. It does not use Puppeteer or Playwright for client-side rendering.

**Reasoning:** Keeping the dependency footprint minimal was a priority for this MVP. A full browser (Chromium via Puppeteer) adds ~200MB+ to the bundle and significantly increases cold-start time on serverless platforms. For most public-facing websites, server-rendered HTML is sufficient to run meaningful diagnostics.

**Trade-off:** Pages built entirely with client-side JavaScript (React/Vue SPAs rendered to a "shell") will report incomplete metrics and a `renderMode: "shell"` warning. Users are warned about this in the response.

**Future consideration:** A Puppeteer-based audit mode could be added as an optional parameter.

### 2. 15-Second Hard Timeout with AbortController

**Decision:** Every fetch request is capped at 15 seconds. Slow or hanging connections raise a `TimeoutError` rather than consuming server resources indefinitely.

**Reasoning:** Without a timeout, a single slow upstream server could tie up a Node.js event loop thread, degrading service for all other requests. The 15-second threshold balances generosity (pages with high TTFB on purpose) against user experience (not waiting forever).

**Implementation:** Uses `AbortController` with `setTimeout` — a pattern that cleanly integrates with `fetch` and is cancelable without requiring a third-party library.

### 3. Error Classes with Structured Transport Shapes

**Decision:** Custom error classes (`FetchFailedError`, `InvalidUrlError`, `NotHtmlError`, etc.) carry both a human-readable `message` and machine-readable `statusCode` and `code` fields. The API server maps these to HTTP responses.

**Reasoning:** Separating the *source* of an error (domain/DNS, protocol, upstream status) from its *representation* (what the client receives) makes the error handling testable and allows the core audit logic to remain agnostic about HTTP.

**Example:**
```javascript
// Core audit throws domain-specific error
throw new FetchFailedError('Could not resolve the domain name');

// Server maps it to HTTP
const [statusCode, code] = ERROR_STATUS_MAP[error.name]; // → [502, 'FETCH_FAILED']
res.status(statusCode).json({ error: code, message: error.message });
```

This design also ensures that `audit()` can be called directly in tests or non-HTTP contexts without coupling to Express. The same error classes work regardless of transport.

### 4. Word Count Excludes Non-Visible Elements

**Decision:** The word counter strips `<script>`, `<style>`, `<nav>`, `<header>`, `<footer>`, `<aside>`, and `<noscript>` tags before counting.

**Reasoning:** Raw HTML text content includes hidden elements and boilerplate that doesn't represent actual page content. A user auditing "how much content is on this page" almost certainly means visible prose, not navigation links and legal disclaimers.

**Trade-off:** Some legitimate content in `<aside>` tags (e.g., pull quotes or related articles) is excluded. For most use cases this bias toward undercounting is preferable to overcounting.

## Project Structure

```
backend/
├── lib/
│   ├── audit.js         # API wrapper: validates URL, catches errors, returns standardized shape
│   ├── auditCore.js     # Core logic: fetch, HTML parsing (via cheerio), metric extraction
│   ├── errors.js        # Custom error classes
│   ├── errorMap.js      # Maps error class names → HTTP status/code
│   └── validate.js      # URL validation
├── tests/
│   ├── validate.test.js     # URL validation tests
│   ├── parseHtml.test.js    # HTML parsing helper tests
│   ├── errors.test.js       # Error class tests
│   ├── auditUrl.test.js     # Integration tests
│   └── server.test.js       # HTTP endpoint tests
├── server.js            # Express app
└── package.json
```

## Dependencies

- **express** — HTTP server
- **cors** — Cross-origin request handling
- **cheerio** — HTML parsing and DOM traversal