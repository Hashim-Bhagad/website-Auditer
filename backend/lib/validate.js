// Function to validate a URL string and return a structured result.
function validateUrl(raw) {
  // Check if the input is a non-empty string.
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { ok: false, reason: "URL is required" };
  }

  // Trim whitespace from the input and ensure it starts with http:// or https://.
  let input = raw.trim();
  const lower = input.toLowerCase();
  const hasProtocol = lower.startsWith("http://") || lower.startsWith("https://");
  if (!hasProtocol) {
    input = "https://" + input;
  }

  let parsed;
  try {
    parsed = new URL(input); // Attempt to parse the input as a URL.
  } catch {
    return { ok: false, reason: "Invalid URL format" };
  }
// Check if the URL uses a supported protocol (HTTP or HTTPS) and block any other protocols.
  const supportedProtocols = new Set(["http:", "https:"]);
  if (!supportedProtocols.has(parsed.protocol)) {
    return { ok: false, reason: "Only HTTP and HTTPS URLs are supported" };
  }

// Validate the hostname to ensure it contains a dot or is "localhost".
  const hostname = parsed.hostname;
  const hasDotInHostname = hostname.includes(".");
  const isLocalhost = hostname === "localhost";
  if (!hasDotInHostname && !isLocalhost) {
    return { ok: false, reason: "Invalid hostname" };
  }

  return { ok: true, url: parsed.toString() };
}

// Function to check if a given input is a valid URL
function isValidUrl(input) {
  return validateUrl(input).ok; // returns true if the URL is valid, false otherwise
}

// Custom error class for invalid URL errors.
class InvalidUrlError extends Error {
  constructor(message = "The provided URL is invalid.") {
    super(message);
    this.name = "InvalidUrlError";
  }
}

export {
  validateUrl,
  isValidUrl,
  InvalidUrlError,
};
