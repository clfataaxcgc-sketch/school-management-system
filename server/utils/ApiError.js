class ApiError extends Error {
  // `code` is a stable machine-readable string (e.g. "PLAN_LIMIT_REACHED") and
  // `details` carries structured data for the frontend. Both are optional.
  constructor(statusCode, message, errors = [], { code, details } = {}) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.success = false;
    if (code) this.code = code;
    if (details) this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export default ApiError;
