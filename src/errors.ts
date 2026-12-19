import type { FieldProblem, ProblemDocument, RateLimitInfo } from './types.js';

export class FlashError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FlashError';
  }
}

export class HttpError extends FlashError {
  readonly status: number;
  readonly statusText: string;
  readonly body: unknown;
  /** Stable code of the refusal (`NOT_FOUND`, `VALIDATION_FAILED`...). Decide on this, not on the text. */
  readonly code?: string;
  /** The refused fields of a `VALIDATION_FAILED`, empty otherwise. */
  readonly details: FieldProblem[];
  /** Identifies the request in the logs of the server. */
  readonly correlationId?: string;

  constructor(status: number, statusText: string, body: unknown) {
    const problem: Partial<ProblemDocument> = typeof body === 'object' && body !== null ? body : {};
    // `error` is what backends older than the problem documents send
    const text = problem.detail ?? problem.error;
    super(typeof text === 'string' ? text : `HTTP ${status}: ${statusText}`);
    this.name = 'HttpError';
    this.status = status;
    this.statusText = statusText;
    this.body = body;
    this.code = typeof problem.code === 'string' ? problem.code : undefined;
    this.details = Array.isArray(problem.details) ? problem.details : [];
    this.correlationId = typeof problem.correlationId === 'string' ? problem.correlationId : undefined;
  }
}

export class TimeoutError extends FlashError {
  readonly timeout: number;

  constructor(timeout: number) {
    super(`Request timed out after ${timeout}ms`);
    this.name = 'TimeoutError';
    this.timeout = timeout;
  }
}

export class RateLimitError extends HttpError {
  readonly rateLimit: RateLimitInfo;
  readonly retryAfter: number | null;

  constructor(statusText: string, body: unknown, rateLimit: RateLimitInfo, retryAfter: number | null) {
    super(429, statusText, body);
    this.name = 'RateLimitError';
    this.rateLimit = rateLimit;
    this.retryAfter = retryAfter;
  }
}

export class NetworkError extends FlashError {
  readonly originalCause: unknown;

  constructor(cause: unknown) {
    const message = cause instanceof Error ? cause.message : 'Network error';
    super(message);
    this.name = 'NetworkError';
    this.originalCause = cause;
  }
}
