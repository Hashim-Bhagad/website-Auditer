// This file defines the main audit functions for the application.
// It imports the validateUrl function and the auditUrl function from other modules
// and provides a wrapper function to handle errors and return standardized responses.
import { validateUrl } from './validate.js';
import { InvalidUrlError } from './errors.js';
import { auditUrl as auditCoreUrl } from './auditCore.js';

// Error name to status code mapping
const ERROR_STATUS_MAP = {
  InvalidUrlError: { status: 400, code: 'INVALID_URL' },
  FetchFailedError: { status: 502, code: 'FETCH_FAILED' },
  TimeoutError: { status: 504, code: 'TIMEOUT' },
  NotHtmlError: { status: 422, code: 'NOT_HTML' },
  UpstreamError: { status: 502, code: 'UPSTREAM_ERROR' },
};

// The audit function takes a URL and optional options, validates the URL, and then calls the core audit function.
async function audit(url, options = {}) {
  if (typeof url !== 'string' || !url.trim()) {
    throw new InvalidUrlError('URL is required'); // Throw an error if the URL is not a non-empty string.
  }

  const validated = validateUrl(url); // Validate the URL using the validateUrl function.
  if (!validated.ok) {
    throw new InvalidUrlError(validated.reason); // Throw an error if the URL is invalid, with the reason provided by validateUrl.
  }

  return auditCoreUrl(validated.url, options); // Call the core audit function with the validated URL and options, returning its result.
}

// The auditUrl function is a wrapper around the audit function that handles errors and returns a standardized response.
async function auditUrl(url, options = {}) {
  try {
    return await audit(url, options); // Call the audit function and return its result if successful.
  } catch (error) {
    const mapped = ERROR_STATUS_MAP[error?.name];
    const status = mapped?.status ?? 502;
    const code = mapped?.code ?? 'FETCH_FAILED';

    return {
      ok: false,
      status,
      code,
      message: error?.message || 'The audit could not be completed.',
      upstreamStatus: error?.upstreamStatus ?? null,
    };
  }
}

export { audit, auditUrl };
