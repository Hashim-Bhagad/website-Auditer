function validateUrl(raw) {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, reason: 'URL is required' };
  }

  let input = raw.trim();
  if (!/^https?:\/\//i.test(input)) {
    input = 'https://' + input;
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, reason: 'Invalid URL format' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, reason: 'Only HTTP and HTTPS URLs are supported' };
  }

  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    return { ok: false, reason: 'Invalid hostname' };
  }

  return { ok: true, url: parsed.toString() };
}

function isValidUrl(input) {
  return validateUrl(input).ok;
}

class InvalidUrlError extends Error {
  constructor(message = 'The provided URL is invalid.') {
    super(message);
    this.name = 'InvalidUrlError';
  }
}

module.exports = {
  validateUrl,
  isValidUrl,
  InvalidUrlError,
};
