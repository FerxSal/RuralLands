import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { API_BASE_URL } from '../config/api-config';
import { AuthService } from '../auth/auth.service';

/**
 * An API 401 usually means the access token expired between renewals. Refresh once and replay the request;
 * if the session cannot be recovered, sign in again.
 *
 * Never loops: the replay goes straight to `next`, so it does not pass through this interceptor again, and a 401 on
 * the replay ends the session. Must sit OUTSIDE the library's Bearer interceptor so the replay carries the new token.
 */
export const unauthorizedInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const apiBase = inject(API_BASE_URL);
  const isApiCall = req.url === apiBase || req.url.startsWith(`${apiBase}/`);
  if (!isApiCall) {
    return next(req);
  }

  return next(req).pipe(
    catchError((error: unknown) => {
      if (!isUnauthorized(error)) {
        return throwError(() => error);
      }
      return auth.refreshSession().pipe(
        switchMap((refreshed) => {
          if (!refreshed) {
            auth.handleSessionLost();
            return throwError(() => error);
          }
          return next(req.clone()).pipe(
            catchError((replayError: unknown) => {
              if (isUnauthorized(replayError)) {
                auth.handleSessionLost(); // still 401 with a fresh token: the session is not valid
              }
              return throwError(() => replayError);
            }),
          );
        }),
      );
    }),
  );
};

function isUnauthorized(error: unknown): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status === 401;
}
