import express from 'express';
import cors from 'cors';
import { audit } from './lib/audit.js'; // Import the audit function from the audit module
import { ERROR_STATUS_MAP } from './lib/errorMap.js'; // Import the error status map for mapping error names to HTTP status codes and error codes
import { validateUrl } from './lib/validate.js'; // Import the validateUrl function for validating URLs

const app = express();
app.use(express.json());

// Function to normalize the origin by removing trailing slashes and ensuring it's a string
const normalizeOrigin = (value) => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    return new URL(value).origin; // Normalize the origin using the URL constructor
  } catch {
    return value.trim(); // Fallback if string is incomplete
  }
};

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  process.env.FRONTEND_URL,
].filter(Boolean).map(normalizeOrigin);

// CORS configuration to allow requests from specific origins and handle preflight requests
const corsOptions = {
  origin: (origin, callback) => { // Check if the request origin is allowed
    const normalizedOrigin = normalizeOrigin(origin);

    // Allow requests from allowed origins, Vercel, and Render domains
    if (!origin || allowedOrigins.includes(normalizedOrigin) || normalizedOrigin.endsWith('.vercel.app') || normalizedOrigin.endsWith('.render.com')) {
      callback(null, true);
      return;
    }

    callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
// Apply the CORS middleware to the Express app
app.use(cors(corsOptions));

// Handle preflight requests for the /api/audit endpoint
app.options('/api/audit', cors(corsOptions), (_req, res) => {
  res.sendStatus(204);
});

// Health check endpoint to verify that the server is running
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Endpoint to handle POST requests for auditing a URL
app.post('/api/audit', async (req, res) => {
  const { url } = req.body || {};

  try {
    if (typeof url !== 'string' || !url.trim()) { // Check if the URL is a non-empty string
      return res.status(400).json({ error: 'INVALID_URL', message: 'A URL is required.' });
    }

    const validated = validateUrl(url); // Validate the URL using the validateUrl function
    if (!validated.ok) {
      return res.status(400).json({ error: 'INVALID_URL', message: validated.reason });
    }

    const report = await audit(validated.url); // Call the audit function with the validated URL and await the report
    // Construct the response body with the relevant metrics and information from the report
    const responseBody = {
      ...report, // Spread the report object to include all its properties in the response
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
    // Map the error name to a status code and error code using the ERROR_STATUS_MAP
    const [statusCode, code] = ERROR_STATUS_MAP[error?.name] || [500, 'INTERNAL_ERROR']; 
    console.error(error);
    return res.status(statusCode).json({
      error: code,
      message: error?.message || 'Something went wrong while auditing the page.',
    });
  }
});

// Global error handler to catch any unhandled errors and return a standardized response
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Unexpected server error.' }); 
});

// Handle unhandled promise rejections and uncaught exceptions to prevent the server from crashing and log the errors for debugging
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

// Handle uncaught exceptions to log the error and prevent the server from crashing
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
});

// Start the server if this file is run directly, listening on the specified port (default 3000)
if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

export { app };
