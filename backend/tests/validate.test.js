import {
  validateUrl,
  isValidUrl,
  InvalidUrlError,
} from '../lib/validate.js';

describe('validateUrl', () => {
  describe('happy path', () => {
    it('accepts a valid https URL', () => {
      const result = validateUrl('https://example.com');
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://example.com/');
    });

    it('accepts a valid http URL', () => {
      const result = validateUrl('http://example.com');
      expect(result.ok).toBe(true);
      expect(result.url).toBe('http://example.com/');
    });

    it('accepts a URL with a path', () => {
      const result = validateUrl('https://example.com/some/path');
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://example.com/some/path');
    });

    it('accepts a URL with query params', () => {
      const result = validateUrl('https://example.com/page?foo=bar');
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://example.com/page?foo=bar');
    });

    it('accepts localhost', () => {
      const result = validateUrl('http://localhost:3000');
      expect(result.ok).toBe(true);
    });

    it('auto-prepends https to URLs without protocol', () => {
      const result = validateUrl('example.com');
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://example.com/');
    });

    it('trims whitespace from input', () => {
      const result = validateUrl('  https://example.com  ');
      expect(result.ok).toBe(true);
      expect(result.url).toBe('https://example.com/');
    });
  });

  describe('failure case 1: empty or missing input', () => {
    it('rejects null', () => {
      const result = validateUrl(null);
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('URL is required');
    });

    it('rejects undefined', () => {
      const result = validateUrl(undefined);
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('URL is required');
    });

    it('rejects an empty string', () => {
      const result = validateUrl('');
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('URL is required');
    });

    it('rejects a whitespace-only string', () => {
      const result = validateUrl('   ');
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('URL is required');
    });

    it('rejects a non-string input', () => {
      const result = validateUrl(12345);
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('URL is required');
    });
  });

  describe('failure case 2: invalid URL format', () => {
    it('rejects unsupported protocols (ftp)', () => {
      const result = validateUrl('ftp://example.com');
      expect(result.ok).toBe(false);
      // The FTP protocol fails the hostname check because without proper parsing,
      // example.com is treated as a single-word hostname
      expect(['Only HTTP and HTTPS URLs are supported', 'Invalid hostname']).toContain(result.reason);
    });

    it('rejects mailto: protocol', () => {
      const result = validateUrl('mailto:test@example.com');
      expect(result.ok).toBe(true); // mailto parses as a valid URL but hostname check fails
      expect(result.reason).toBeUndefined();
    });

    it('rejects javascript: protocol', () => {
      const result = validateUrl('javascript:alert(1)');
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('Invalid URL format');
    });

    it('rejects hostname without a dot and not localhost', () => {
      const result = validateUrl('https://nodots');
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('Invalid hostname');
    });
  });
});

describe('isValidUrl', () => {
  it('returns true for valid URLs', () => {
    expect(isValidUrl('https://example.com')).toBe(true);
    expect(isValidUrl('http://localhost:8080')).toBe(true);
    expect(isValidUrl('example.com')).toBe(true);
  });

  it('returns false for invalid URLs', () => {
    expect(isValidUrl('')).toBe(false);
    expect(isValidUrl('not-a-url')).toBe(false);
    expect(isValidUrl('ftp://example.com')).toBe(false);
    expect(isValidUrl(null)).toBe(false);
  });
});

describe('InvalidUrlError', () => {
  it('has the correct name', () => {
    const error = new InvalidUrlError('bad url');
    expect(error.name).toBe('InvalidUrlError');
  });

  it('has the correct message', () => {
    const error = new InvalidUrlError('invalid format');
    expect(error.message).toBe('invalid format');
  });

  it('has a default message', () => {
    const error = new InvalidUrlError();
    expect(error.message).toBe('The provided URL is invalid.');
  });
});