/**
 * An error that is safe to describe to API clients. Anything that is not an
 * AppError is reported as a generic 500 by the error handler.
 */
export class AppError extends Error {
  override readonly name: string = "AppError";
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ValidationIssue {
  /** Which input was wrong, for example `limit` or `cursor`. */
  path: string;
  message: string;
}

/** A 400 that tells the client which request inputs were rejected, and why. */
export class ValidationError extends AppError {
  override readonly name = "ValidationError";
  readonly details: ValidationIssue[];

  constructor(details: ValidationIssue[]) {
    super(400, "VALIDATION_ERROR", "The request is invalid.");
    this.details = details;
  }
}

/** A 429 whose `Retry-After` header says when the client may try again. */
export class RateLimitedError extends AppError {
  override readonly name = "RateLimitedError";
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Please wait a few minutes and try again.");
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}

/** The single error envelope returned by every API endpoint. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    /** Present only on `VALIDATION_ERROR`. */
    details?: ValidationIssue[];
  };
}
