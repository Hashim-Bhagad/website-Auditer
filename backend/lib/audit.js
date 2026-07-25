const { validateUrl, InvalidUrlError } = require('./validate');
const { auditUrl: auditCoreUrl } = require('./auditCore');

async function audit(url, options = {}) {
  if (typeof url !== 'string' || !url.trim()) {
    throw new InvalidUrlError('URL is required');
  }

  const validated = validateUrl(url);
  if (!validated.ok) {
    throw new InvalidUrlError(validated.reason);
  }

  return auditCoreUrl(validated.url, options);
}

async function auditUrl(url, options = {}) {
  try {
    return await audit(url, options);
  } catch (error) {
    return {
      ok: false,
      status: error?.name === 'InvalidUrlError' ? 400 : 502,
      code: error?.name === 'InvalidUrlError' ? 'INVALID_URL' : 'FETCH_FAILED',
      message: error?.message || 'The audit could not be completed.',
      upstreamStatus: error?.upstreamStatus || null,
    };
  }
}

module.exports = {
  audit,
  auditUrl,
};
