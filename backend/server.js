const express = require('express');
const cors = require('cors');
const { audit } = require('./lib/audit');
const { ERROR_STATUS_MAP } = require('./lib/errorMap');
const { validateUrl } = require('./lib/validate');

const app = express();
app.use(express.json());

const normalizeOrigin = (value) => (typeof value === 'string' ? value.replace(/\/$/, '') : '');
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  process.env.FRONTEND_URL,
].filter(Boolean).map(normalizeOrigin);

const corsOptions = {
  origin: (origin, callback) => {
    const normalizedOrigin = normalizeOrigin(origin);

    if (!origin || allowedOrigins.includes(normalizedOrigin) || normalizedOrigin.endsWith('.vercel.app') || normalizedOrigin.endsWith('.render.com')) {
      callback(null, true);
      return;
    }

    callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));

app.options('/api/audit', cors(corsOptions), (_req, res) => {
  res.sendStatus(204);
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/audit', async (req, res) => {
  const { url } = req.body || {};

  try {
    if (typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ error: 'INVALID_URL', message: 'A URL is required.' });
    }

    const validated = validateUrl(url);
    if (!validated.ok) {
      return res.status(400).json({ error: 'INVALID_URL', message: validated.reason });
    }

    const report = await audit(validated.url);
    const responseBody = {
      ...report,
      title: report?.metrics?.title ?? report?.title ?? null,
      metaDescription: report?.metrics?.metaDescription ?? report?.metaDescription ?? null,
      h1Count: report?.metrics?.h1Count ?? report?.h1Count ?? 0,
      imagesMissingAlt: report?.metrics?.imagesMissingAlt ?? report?.imagesMissingAlt ?? 0,
      brokenImages: report?.metrics?.brokenImages ?? report?.brokenImages ?? 0,
      wordCount: report?.metrics?.wordCount ?? report?.wordCount ?? 0,
      renderMode: report?.renderMode ?? 'static',
      warning: report?.warning ?? null,
      insights: report?.insights ?? {},
    };
    return res.json(responseBody);
  } catch (error) {
    const [statusCode, code] = ERROR_STATUS_MAP[error?.name] || [500, 'INTERNAL_ERROR'];
    console.error(error);
    return res.status(statusCode).json({
      error: code,
      message: error?.message || 'Something went wrong while auditing the page.',
    });
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Unexpected server error.' });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

module.exports = {
  app,
};
