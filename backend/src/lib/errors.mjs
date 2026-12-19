/**
 * Application error with an HTTP status and a stable machine-readable code.
 * The router turns these into the JSON error envelope from the API contract.
 */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message, details) {
  return new AppError(400, 'INVALID_REQUEST', message, details);
}

export function validationError(details, message = 'Some fields need attention.') {
  return new AppError(422, 'VALIDATION_ERROR', message, details);
}

export function notFound(what = 'Resource') {
  return new AppError(404, 'NOT_FOUND', `${what} not found.`);
}

export function conflict(code, message, details) {
  return new AppError(409, code, message, details);
}

export function forbidden(code, message, details) {
  return new AppError(403, code, message, details);
}
