import {
  HttpErrorResponse,
  type HttpEvent,
  type HttpHandlerFn,
  type HttpInterceptorFn,
  type HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { API_BASE_URL } from '@whereisit/api-client';
import { catchError, from, type Observable, switchMap, throwError } from 'rxjs';
import { Session } from './session';

/** Sign-in and session calls: they carry no access token and never trigger a refresh. */
const SESSION_PATHS = new Set([
  '/auth/email/start',
  '/auth/email/verify',
  '/auth/google',
  '/auth/apple',
  '/auth/refresh',
  '/auth/sign-out',
]);

/**
 * Adds `Authorization: Bearer` to API calls while signed in, refreshing the
 * token shortly before it expires. When the API still answers 401
 * `access_token_invalid`, refreshes once and retries the call once. Public
 * routes ignore the header, so every API call can carry it.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const baseUrl = inject(API_BASE_URL);
  if (!request.url.startsWith(`${baseUrl}/`)) return next(request);
  const path = request.url.slice(baseUrl.length).split('?')[0];
  if (SESSION_PATHS.has(path)) return next(request);

  const session = inject(Session);
  return from(session.accessToken()).pipe(
    switchMap((token) =>
      send(request, token, next).pipe(
        catchError((error: unknown) => {
          if (!isRejectedAccessToken(error)) return throwError(() => error);
          return from(session.tokenAfterRejection(token)).pipe(
            switchMap((fresh) =>
              fresh ? send(request, fresh, next) : throwError(() => error),
            ),
          );
        }),
      ),
    ),
  );
};

function send(
  request: HttpRequest<unknown>,
  token: string | null,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> {
  return next(token ? request.clone({ setHeaders: { authorization: `Bearer ${token}` } }) : request);
}

function isRejectedAccessToken(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 401 &&
    (error.error as { code?: unknown } | null)?.code === 'access_token_invalid'
  );
}
