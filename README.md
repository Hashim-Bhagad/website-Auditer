# Website Auditor

Website Auditor is a lightweight web app that audits a page for a small set of practical SEO and accessibility signals. It is built as a Node.js/Express API plus a React front end and is designed to be easy to deploy on Render and Vercel.

## What it checks

- Page title
- Meta description
- H1 count
- Images missing alt text
- Approximate visible word count (excluding nav/footer/script/style content)
- Extra insights such as OG tag presence, title-length warnings, and multiple-H1 warnings
- A warning for pages that look like empty JavaScript shells

## Architecture

- Backend API: Express running from [backend/server.js](backend/server.js)
- Core audit logic: [backend/lib/audit.js](backend/lib/audit.js)
- Parsing logic: [backend/lib/parseHtml.js](backend/lib/parseHtml.js)
- Frontend: React/Vite in [frontend/src](frontend/src)

## Local development

### Backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

### Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

The frontend expects the backend at the URL provided by VITE_API_URL, which defaults to http://localhost:3000.

## API

### POST /api/audit

Request body:

```json
{
  "url": "https://example.com"
}
```

Response shape:

```json
{
  "url": "https://example.com",
  "httpStatus": 200,
  "responseTimeMs": 123,
  "title": "Example Domain",
  "metaDescription": "Example description",
  "h1Count": 1,
  "imagesMissingAlt": 0,
  "wordCount": 42,
  "renderMode": "static",
  "warning": null,
  "insights": {
    "ogTags": {
      "title": true,
      "description": true,
      "image": false
    },
    "titleLengthFlag": false,
    "multipleH1": false
  }
}
```

## Design decisions

1. SPA-shell detection over headless rendering
   - The tool detects likely client-rendered shells and surfaces a warning instead of pretending the numbers are complete. This is a deliberate choice that favors honesty and reliability over a flaky browser-based fallback.

2. Pure parsing logic separated from the server layer
   - The parsing work is isolated in [backend/lib/parseHtml.js](backend/lib/parseHtml.js), which makes it easy to test and reason about independently from HTTP concerns.

3. Typed errors mapped to HTTP status codes
   - Invalid URLs, timeouts, non-HTML responses, and upstream failures each produce explicit error categories instead of generic 500 responses, which improves API predictability.

## Deployment notes

### Backend on Render
1. Create a new Web Service in Render.
2. Connect this repository and set the root directory to `backend`.
3. Use these settings:
   - Build Command: `npm install`
   - Start Command: `npm start`
4. Render will expose the app on a URL such as `https://your-service.onrender.com`.

### Frontend on Vercel
1. Create a new Vercel project.
2. Set the root directory to `frontend`.
3. Use these settings:
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. Add an environment variable:
   - Name: `VITE_API_URL`
   - Value: `https://your-service.onrender.com`
5. If you want the browser to call the backend through the same domain, you can also use the rewrite rule in `frontend/vercel.json` after replacing `YOUR_BACKEND_URL` with your Render hostname.

### Backend environment variables
- `PORT`: Render provides this automatically.
- `FRONTEND_URL`: set this to your Vercel frontend URL so CORS allows requests from the browser.
