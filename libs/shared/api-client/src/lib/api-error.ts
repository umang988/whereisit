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
  /** No valid access token (401). `code` says whether to refresh or sign in again. */
  | 'unauthorized'
  /** Signed in, but not allowed (403), for example a suspended account. */
  | 'forbidden'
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
  /** The server's machine-readable reason, such as `code_wrong` (see `AuthErrorCode`). */
  readonly code: string | undefined;
  /** The whole error body, for fields such as `attemptsLeft` or `retryAfterSeconds`. */
  readonly body: unknown;

  constructor(
    kind: ApiErrorKind,
    status: number,
    message: string,
    issues: ValidationIssueDto[] = [],
    body: unknown = undefined,
  ) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.issues = issues;
    this.body = body;
    this.code = isRecord(body) && typeof body['code'] === 'string' ? body['code'] : undefined;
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
  const issues =
    isRecord(body) && Array.isArray(body['issues']) ? (body['issues'] as ValidationIssueDto[]) : [];
  return new ApiError(kindOf(error.status), error.status, serverMessage, issues, body);
}

function kindOf(status: number): ApiErrorKind {
  if (status === 400) return 'invalid';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 429) return 'rate-limited';
  return status >= 500 ? 'server' : 'other';
}

/** Request timeout. Generous, because many users are on a weak mobile signal. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Uploading a photo on a weak signal can take a while. */
export const UPLOAD_TIMEOUT_MS = 120_000;

/** Applies the timeout and error mapping every API call shares. */
export function apiCall<T>(timeoutMs = REQUEST_TIMEOUT_MS): MonoTypeOperatorFunction<T> {
  return (source) =>
    source.pipe(
      timeout({ first: timeoutMs }),
      catchError((error: unknown) => throwError(() => toApiError(error))),
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
