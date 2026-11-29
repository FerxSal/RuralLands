import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { ApiError, ProblemDetail } from '../models/api-error';

const FALLBACK_MESSAGES: Record<number, string> = {
  0: 'Cannot reach the server. Check your connection.',
  400: 'The request was invalid.',
  401: 'You need to sign in.',
  403: 'You are not allowed to do this.',
  404: 'The requested item was not found.',
  409: 'This conflicts with the current state of the data.',
  500: 'The server hit an unexpected error.',
};

/** Normalises every HTTP failure into an ApiError built from the backend's ProblemDetail. */
export const apiErrorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) {
        return throwError(() => err); // not an HTTP failure (e.g. a bug upstream): do not disguise it
      }
      const problem = (err.error ?? {}) as ProblemDetail;
      const apiError: ApiError = {
        status: err.status,
        title: problem.title ?? err.statusText,
        message: problem.detail ?? FALLBACK_MESSAGES[err.status] ?? 'Something went wrong.',
      };
      return throwError(() => apiError);
    }),
  );
