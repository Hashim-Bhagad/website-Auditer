const ERROR_STATUS_MAP = {
  InvalidUrlError: [400, 'INVALID_URL'],
  FetchFailedError: [502, 'FETCH_FAILED'],
  TimeoutError: [504, 'TIMEOUT'],
  NotHtmlError: [422, 'NOT_HTML'],
  UpstreamError: [502, 'UPSTREAM_ERROR'],
};

module.exports = {
  ERROR_STATUS_MAP,
};
