import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, throwError } from 'rxjs';
import { ApiError } from '../models/api-error';
import { apiErrorInterceptor } from './api-error.interceptor';

describe('apiErrorInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  function setup(...extra: Parameters<typeof withInterceptors>[0]) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiErrorInterceptor, ...extra])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  }

  const failure = (url: string): Promise<unknown> =>
    new Promise((resolve) => http.get(url).subscribe({ error: resolve }));

  it('maps a ProblemDetail body to an ApiError', async () => {
    setup();
    const result = failure('/api/properties/1');

    backend.expectOne('/api/properties/1').flush(
      { title: 'Not Found', status: 404, detail: 'Property not found: 1' },
      { status: 404, statusText: 'Not Found' },
    );

    expect(await result).toEqual<ApiError>({ status: 404, title: 'Not Found', message: 'Property not found: 1' });
  });

  it.each([
    [0, 'Cannot reach the server'],
    [401, 'You need to sign in.'],
    [403, 'You are not allowed'],
    [409, 'conflicts'],
    [500, 'unexpected error'],
  ])('falls back to a readable message for status %s without a body', async (status, text) => {
    setup();
    const result = failure('/api/x');

    const req = backend.expectOne('/api/x');
    status === 0 ? req.error(new ProgressEvent('error')) : req.flush('<html>gateway</html>', { status, statusText: 'x' });

    expect(((await result) as ApiError).message).toContain(text);
  });

  it('passes non-HTTP errors through untouched instead of disguising them', async () => {
    const boom = new Error('bug in an upstream interceptor');
    const upstreamBug = (): Observable<never> => throwError(() => boom);
    setup(() => upstreamBug());

    expect(await failure('/api/x')).toBe(boom);
  });
});
