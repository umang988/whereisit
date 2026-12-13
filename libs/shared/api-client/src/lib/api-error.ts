import { HttpErrorResponse } from '@angular/common/http';
import type { ValidationIssueDto } from '@whereisit/shared-models';
import { catchError, type MonoTypeOperatorFunction, throwError, timeout, TimeoutError } from 'rxjs';

/**
 * What went wrong, in terms a screen can act on. Screens pick their own words
 * for each kind; `message` is the server's text, for logs.
 */
export type ApiErrorKind =
  /** No connection, or the request timed out. Offer a retry. */
  | 'network'
  /** The request failed validation (400). `issues` lists each problem. */
  | 'invalid'
  | 'not-found'
  | 'rate-limited'
  /** The API failed (5xx). Offer a retry. */
  | 'server'
  | 'other';

export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly kind: ApiErrorKind;
  /** HTTP status, or 0 when the server was never reached. */
  readonly status: number;
  readonly issues: readonly ValidationIssueDto[];

  constructor(
    kind: ApiErrorKind,
    status: number,
    message: string,
    issues: ValidationIssueDto[] = [],
  ) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.issues = issues;
  }
}

/** The kind of a failure, unwrapping Angular resource errors. Anything unknown is `other`. */
export function apiErrorKind(error: unknown): ApiErrorKind {
  if (error instanceof ApiError) return error.kind;
  if (error instanceof Error && error.cause instanceof ApiError) return error.cause.kind;
  return 'other';
}

/** Converts HTTP failures and timeouts to `ApiError`; anything else is returned unchanged. */
export function toApiError(error: unknown): unknown {
  if (error instanceof TimeoutError) {
    return new ApiError('network', 0, 'The request timed out');
  }
  if (!(error instanceof HttpErrorResponse)) return error;

  const body: unknown = error.error;
  const serverMessage =
    isRecord(body) && typeof body['message'] === 'string' ? body['message'] : error.message;

  if (error.status === 0) return new ApiError('network', 0, error.message);
  if (error.status === 400) {
    const issues =
      isRecord(body) && Array.isArray(body['issues'])
        ? (body['issues'] as ValidationIssueDto[])
        : [];
    return new ApiError('invalid', 400, serverMessage, issues);
  }
  if (error.status === 404) return new ApiError('not-found', 404, serverMessage);
  if (error.status === 429) return new ApiError('rate-limited', 429, serverMessage);
  if (error.status >= 500) return new ApiError('server', error.status, serverMessage);
  return new ApiError('other', error.status, serverMessage);
}

/** Request timeout. Generous, because many users are on a weak mobile signal. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Applies the timeout and error mapping every API call shares. */
export function apiCall<T>(): MonoTypeOperatorFunction<T> {
  return (source) =>
    source.pipe(
      timeout({ first: REQUEST_TIMEOUT_MS }),
      catchError((error: unknown) => throwError(() => toApiError(error))),
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
