export class AppError extends Error {
  constructor(code, message, statusCode = 400, details = null) {
    super(message);
    this.isOperational = true;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function formatErrorResponse(err) {
  throw new Error("Not implemented");
}
