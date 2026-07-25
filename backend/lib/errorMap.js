import {
  InvalidUrlError,
  FetchFailedError,
  TimeoutError,
  NotHtmlError,
  UpstreamError,
} from './errors.js';

const ERROR_STATUS_MAP = {
  [InvalidUrlError.name]: [400, 'INVALID_URL'],
  [FetchFailedError.name]: [502, 'FETCH_FAILED'],
  [TimeoutError.name]: [504, 'TIMEOUT'],
  [NotHtmlError.name]: [422, 'NOT_HTML'],
  [UpstreamError.name]: [502, 'UPSTREAM_ERROR'],
};

export { ERROR_STATUS_MAP };
