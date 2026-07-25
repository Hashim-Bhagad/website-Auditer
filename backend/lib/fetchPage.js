const { InvalidUrlError } = require('./validate');

class FetchFailedError extends Error {
  constructor(message = 'The target site could not be reached.') {
    super(message);
    this.name = 'FetchFailedError';
  }
}

class TimeoutError extends Error {
  constructor(message = 'The request timed out.') {
    super(message);
    this.name = 'TimeoutError';
  }
}

class NotHtmlError extends Error {
  constructor(message = 'The target URL did not return HTML content.') {
    super(message);
    this.name = 'NotHtmlError';
  }
}

class UpstreamError extends Error {
  constructor(message, upstreamStatus) {
    super(message);
    this.name = 'UpstreamError';
    this.upstreamStatus = upstreamStatus;
  }
}

async function fetchPage(url, { timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    const response = await global.fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'website-auditer/1.0',
      },
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('text/html')) {
      throw new NotHtmlError(`The target URL returned ${contentType || 'an unsupported content type'}.`);
    }

    if (!response.ok) {
      throw new UpstreamError(`The target site returned HTTP ${response.status}.`, response.status);
    }

    const html = await response.text();
    const elapsed = Date.now() - started;

    return { html, status: response.status, elapsed, contentType, headers: response.headers };
  } catch (error) {
    if (error instanceof InvalidUrlError) throw error;
    if (error?.name === 'AbortError') {
      throw new TimeoutError();
    }
    if (error instanceof NotHtmlError || error instanceof UpstreamError) throw error;
    if (error?.message && /ENOTFOUND|ECONNREFUSED|ECONNRESET|getaddrinfo|resolve/i.test(error.message)) {
      throw new FetchFailedError(`Connection failed while trying to resolve the target URL: ${error.message}`);
    }

    throw new FetchFailedError(error?.message || 'The target site could not be reached.');
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  fetchPage,
  FetchFailedError,
  TimeoutError,
  NotHtmlError,
  UpstreamError,
};
