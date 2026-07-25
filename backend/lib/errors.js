class AuditError extends Error {
  constructor(message, { statusCode, code, upstreamStatus } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.upstreamStatus = upstreamStatus ?? null;
  }
}

class InvalidUrlError extends AuditError {
  constructor(message) {
    super(message, { statusCode: 400, code: 'INVALID_URL' });
  }
}

class FetchFailedError extends AuditError {
  constructor(message) {
    super(message, { statusCode: 502, code: 'FETCH_FAILED' });
  }
}

class TimeoutError extends AuditError {
  constructor(message) {
    super(message, { statusCode: 504, code: 'TIMEOUT' });
  }
}

class NotHtmlError extends AuditError {
  constructor(message) {
    super(message, { statusCode: 422, code: 'NOT_HTML' });
  }
}

class UpstreamError extends AuditError {
  constructor(message, upstreamStatus = 502) {
    super(message, { statusCode: 502, code: 'UPSTREAM_ERROR', upstreamStatus });
  }
}

export {
  AuditError,
  InvalidUrlError,
  FetchFailedError,
  TimeoutError,
  NotHtmlError,
  UpstreamError,
};
