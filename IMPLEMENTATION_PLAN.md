# Implementation Plan — Website Auditor

Companion to PLANNING.md. That doc covers *what* and *why*; this one covers *build order* — what gets written, tested, and committed at each step, so progress is incremental and every commit leaves a working tool.

Assumptions locked in to keep this actionable (flagged as "Open Items" in PLANNING.md — revisit if you disagree):
- Word count = visible `<body>` text, whitespace-split, **excluding** `<script>`/`<style>`/`<nav>`/`<footer>` content. Reasoning to put in README: raw body text without stripping nav/footer inflates word count on template-heavy sites and misrepresents actual page content.
- Headless rendering (Playwright) = **not implemented in Task A**, only detection + honest warning. Framing this as the deliberate stretch-goal, discussed live in the Loom self-critique — do not attempt it under time pressure right before submission.
- Deploy target: **Render** (free web service tier — simpler auto-deploy from GitHub than Railway, and you've already hit Railway DNS issues once; no reason to fight that again here).

---

## Phase 0 — Repo setup (25 min)

Monorepo, two independent Node apps side by side:

```bash
mkdir website-auditor && cd website-auditor
git init

mkdir backend && cd backend
npm init -y
npm install express cheerio cors
npm install --save-dev jest supertest nodemon
cd ..

npm create vite@latest frontend -- --template react
cd frontend
npm install
cd ..
```

Root `.gitignore`:
```
node_modules/
.env
dist/
```

`backend/package.json` scripts:
```json
"scripts": {
  "start": "node server.js",
  "dev": "nodemon server.js",
  "test": "jest"
}
```

`frontend/.env` (dev) and `frontend/.env.production` — single variable each:
```
VITE_API_URL=http://localhost:3000
```
(production version points at the live Render URL once Phase 6 happens)

Commit: `chore: monorepo scaffold — express backend + vite react frontend`

---

## Phase 1 — Core parsing logic first, before any server (45 min)

This order is deliberate: `backend/lib/audit.js` is a pure function with no Express dependency, so it can be built and unit-tested in isolation before anything about HTTP routing — or the frontend — exists. This also directly seeds Task B's test suite. All paths below are inside `backend/`.

**`lib/validate.js`**
- `isValidUrl(input)` — use Node's built-in `URL` constructor wrapped in try/catch; reject anything that isn't `http:`/`https:` protocol. Reasoning to note in README: rolling a custom regex for URL validation is a common source of bugs; the platform's own parser is more correct and simpler.

**`lib/fetchPage.js`**
- Wraps `fetch()` with:
  - `AbortController` for a hard timeout (8s default, configurable).
  - Captures elapsed time via `Date.now()` before/after.
  - Checks `content-type` response header — if it doesn't start with `text/html`, throw a typed `NotHtmlError` before attempting to read/parse the body.
  - Catches network-level failures (DNS, connection refused) separately from HTTP-level failures (non-2xx status) — these map to different error codes later.

**`lib/parseHtml.js`**
- Pure function: `(html) => report object`. Takes HTML string, returns the metrics object. No network code in here at all — this is what gets exercised directly and repeatedly in tests, using fixture strings.
- Extract in this order: title → meta description → H1 count → images missing alt → word count → extra insights (OG tags, title length flag, multiple-H1 flag).
- Also runs `looksLikeEmptyShell(html)` here and sets `renderMode`/`warning` fields.

**`lib/audit.js`**
- Composes the above: `validate → fetchPage → parseHtml → attach status/timing → return report`.
- This is the single function the Express route calls, and the single function Task B's tests target for the "happy path."

**Checkpoint:** at this point, you should be able to write a throwaway script (`node -e "..."`) that calls `audit('https://example.com')` and logs a real JSON report, with zero Express code written yet.

Commit: `feat: core audit logic (fetch, parse, validate)`

---

## Phase 2 — Error handling as first-class code, not afterthought (30 min)

Define custom error classes up front rather than throwing raw strings — this is what makes error handling testable and gives clean status-code mapping later:

```js
class InvalidUrlError extends Error {}
class FetchFailedError extends Error {}
class TimeoutError extends Error {}
class NotHtmlError extends Error {}
class UpstreamError extends Error {
  constructor(message, upstreamStatus) { super(message); this.upstreamStatus = upstreamStatus; }
}
```

Each thrown at the appropriate point in `lib/fetchPage.js` / `lib/validate.js`. This is also where the status-code table from PLANNING.md gets implemented as a lookup, e.g. `lib/errorMap.js`:

```js
const ERROR_STATUS_MAP = {
  InvalidUrlError: [400, 'INVALID_URL'],
  FetchFailedError: [502, 'FETCH_FAILED'],
  TimeoutError: [504, 'TIMEOUT'],
  NotHtmlError: [422, 'NOT_HTML'],
  UpstreamError: [502, 'UPSTREAM_ERROR'],
};
```

Commit: `feat: typed errors + status code mapping`

---

## Phase 3 — Express server + single endpoint (35 min)

**`backend/server.js`**
- `POST /api/audit` — validates body has a `url` string, calls `audit(url)`, returns JSON.
- `try/catch` around the call; on error, look up the error's constructor name in `ERROR_STATUS_MAP`, respond with the right status + `{ error: CODE, message }`; unmatched errors fall through to a generic 500 handler that logs server-side but never leaks a stack trace to the client.
- Global `process.on('unhandledRejection', ...)` and `process.on('uncaughtException', ...)` as a final safety net — log and keep the process alive, don't let one bad request kill the server.
- CORS: explicit allowlist, not `cors()` wide open —
  ```js
  const allowedOrigins = [
    'http://localhost:5173',           // vite dev server default port
    process.env.FRONTEND_URL           // set on Render once frontend is deployed
  ];
  app.use(cors({ origin: allowedOrigins }));
  ```
- No static file serving now — this is a pure JSON API, the frontend is a fully separate app/deploy.
- Optional but cheap: `GET /health` returning `{ status: 'ok' }` — useful for confirming the Render deploy is actually alive before wiring the frontend to it, and a small, real signal of production-mindedness.

Manual test at this point: `curl -X POST localhost:3000/api/audit -H "Content-Type: application/json" -d '{"url":"https://example.com"}'` should return a full report.

Commit: `feat: express server + /api/audit endpoint + CORS`

---

## Phase 4 — React frontend (60 min)

Inside `frontend/src/`:

**`api.js`** — small isolated wrapper, kept separate from components so the fetch/error-shape logic is in one testable place:
```js
const API_URL = import.meta.env.VITE_API_URL;

export async function auditUrl(url) {
  const res = await fetch(`${API_URL}/api/audit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = await res.json();
  if (!res.ok) throw { status: res.status, ...data }; // normalize errors from the API's error envelope
  return data;
}
```

**Component breakdown** (small, single-purpose — easy to point at individually in the Loom walkthrough):
- `UrlForm.jsx` — input + submit button, owns its own input state, disables while a request is in flight.
- `ReportCard.jsx` — renders a successful report: core metrics grouped visually apart from the "extra insights" section, with the `renderMode`/warning banner shown prominently when present (this is the visible payoff of the Phase 1 shell-detection work).
- `ErrorMessage.jsx` — renders the `message` field from a caught error cleanly; never dumps raw JSON or a stack trace to the user.
- `App.jsx` — owns the top-level state machine: `idle | loading | success | error`, wires the three components together.

Keep this state machine explicit (a single `status` string) rather than several loose booleans (`isLoading`, `hasError`, ...) — avoids impossible states like "loading and error both true," and is a small, real design choice worth naming in the README.

Commit: `feat: react frontend — form, report display, error handling`

---

## Phase 5 — Tests (Task B, but do this before deployment so failures are caught early) (45 min)

All test files live in `backend/tests/` — the React frontend isn't unit-tested for this task (out of scope given the time budget; frontend correctness is verified visually in the Loom demo instead, worth stating explicitly in the README rather than leaving unaddressed).

`tests/parseHtml.test.js` — the core of Task B's "test the parsing logic":
- **Happy path:** feed a realistic HTML fixture string with title, meta description, 1 H1, 2 images (1 missing alt), known word count → assert exact expected output.
- **Failure case 1 — malformed/empty HTML:** feed `""` or a fragment with no `<title>`/`<h1>` at all → assert it returns sensible defaults (`title: null`, `h1Count: 0`) rather than throwing.
- **Failure case 2 — SPA shell:** feed a fixture that's just `<div id="root"></div>` + script tag → assert `looksLikeEmptyShell` correctly flags it and `renderMode`/`warning` are set as expected.
- Optional 3rd/4th case if time allows: multiple H1s trigger the warning; missing OG tags are correctly flagged as absent.

`tests/validate.test.js`:
- Valid URL passes; garbage string rejected; non-http(s) protocol (e.g. `ftp://`) rejected.

`tests/audit.integration.test.js` (using `supertest` against the Express app, with `fetch` mocked or pointed at a local fixture server) — optional but strengthens Task B if time allows:
- POST with valid URL → 200 + expected shape.
- POST with invalid URL → 400 + `INVALID_URL`.
- POST that simulates a timeout → 504 + `TIMEOUT`.

Commit: `test: parsing logic + validation unit tests`

---

## Phase 6 — Deploy (35–45 min, budget extra for surprises — two services now, not one)

**Backend first (Render):**
1. Push repo to GitHub (public).
2. Render → New Web Service → connect repo → set root directory to `backend`.
3. Build command: `npm install`. Start command: `npm start`.
4. Leave `FRONTEND_URL` env var unset for now — comes back in step 7.
5. Confirm `GET /health` responds on the live Render URL before touching the frontend — isolates backend problems from frontend problems.

**Frontend second (Vercel):**
6. Vercel → New Project → import repo → set root directory to `frontend`.
7. Set env var `VITE_API_URL` to the live Render URL from step 4.
8. Deploy. Go back to Render and set `FRONTEND_URL` to the live Vercel URL, so CORS actually allows it — redeploy backend after this change.

**End-to-end check**, from the live Vercel URL in a fresh browser tab (not localhost):
- A normal site.
- A garbage URL.
- A known SPA (a bare Vite/CRA app with no SSR) — confirm the warning banner appears.
- A non-HTML URL (direct link to a PDF or image).
- Open browser devtools Network tab once to visually confirm no CORS errors — worth a screenshot for your own reference in case something breaks later.

Commit: `docs: add deployed links to README` (once README exists — Phase 7).

---

## Phase 7 — README (Task B)

Write after the tool is fully working and deployed, not before — so setup instructions are verified against what actually happened, not what was planned. Pull directly from PLANNING.md for the "3 design decisions + reasoning" section; the strongest three to lead with:
1. SPA-shell detection + honest warning instead of silent headless rendering.
2. Pure-function `lib/parseHtml.js` separated from Express, enabling isolated unit tests.
3. Typed error classes mapped to distinct HTTP status codes, rather than generic 500s.

---

## Phase 8 — Loom recording

Order for the recording:
1. Show the live deployed tool working on a normal site.
2. Show it handling a garbage URL and a timeout gracefully (no crash).
3. Show it against a known SPA, and highlight the `renderMode`/warning field.
4. Self-critique segment: walk through `lib/fetchPage.js`'s `looksLikeEmptyShell` heuristic specifically, and explain what you'd change with another day (e.g. tune the threshold with real-world testing, or implement the Playwright fallback behind a feature flag). Picking this file is deliberate — it's the most technically interesting decision in the codebase and shows you understand its limitations rather than treating it as finished.

---

## Rough time budget

| Phase | Est. time |
|---|---|
| 0 — Setup | 25 min |
| 1 — Core logic | 45 min |
| 2 — Error handling | 30 min |
| 3 — Server + CORS | 35 min |
| 4 — React frontend | 60 min |
| 5 — Tests | 45 min |
| 6 — Deploy (two services) | 35–45 min |
| 7 — README | 30–45 min |
| 8 — Loom | 15–20 min |
| **Total** | **~5.5–6 hrs** |

This runs well over the "2–3 hours" estimate given for Task B alone — reasonable, since that estimate is for B specifically and doesn't account for A, but the split-stack choice does add real time (CORS, two deploys, env vars, more React boilerplate) versus the original single-service plan. That's a legitimate tradeoff to name explicitly if asked: more setup cost, closer to a real production shape. Worth timeboxing Phase 1 and Phase 5 strictly, since those are the two most likely to expand if you start chasing edge cases past what's needed.
