import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { unauthorizedInterceptor } from './unauthorized.interceptor';

describe('unauthorizedInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  const auth = { refreshSession: vi.fn(), handleSessionLost: vi.fn() };

  beforeEach(() => {
    auth.refreshSession.mockReset();
    auth.handleSessionLost.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        provideHttpClient(withInterceptors([unauthorizedInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('refreshes once and replays the request when the API answers 401', () => {
    auth.refreshSession.mockReturnValue(of(true));
    let body: unknown;
    http.get('/api/properties').subscribe((b) => (body = b));

    backend.expectOne('/api/properties').flush({}, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/properties').flush({ ok: true });

    expect(body).toEqual({ ok: true });
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(auth.handleSessionLost).not.toHaveBeenCalled();
  });

  it('signs in again and surfaces the 401 when the refresh fails', () => {
    auth.refreshSession.mockReturnValue(of(false));
    let status = 0;
    http.get('/api/properties').subscribe({ error: (e) => (status = e.status) });

    backend.expectOne('/api/properties').flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(auth.handleSessionLost).toHaveBeenCalledTimes(1);
  });

  it('never loops: a 401 on the replay ends the session', () => {
    auth.refreshSession.mockReturnValue(of(true));
    let status = 0;
    http.get('/api/properties').subscribe({ error: (e) => (status = e.status) });

    backend.expectOne('/api/properties').flush({}, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/properties').flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(auth.handleSessionLost).toHaveBeenCalledTimes(1);
  });

  it('does not treat other errors on the replay as a lost session', () => {
    auth.refreshSession.mockReturnValue(of(true));
    let status = 0;
    http.get('/api/properties/1').subscribe({ error: (e) => (status = e.status) });

    backend.expectOne('/api/properties/1').flush({}, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/properties/1').flush({}, { status: 404, statusText: 'Not Found' });

    expect(status).toBe(404);
    expect(auth.handleSessionLost).not.toHaveBeenCalled();
  });

  it.each([403, 404, 500])('leaves a %s alone', (code) => {
    let status = 0;
    http.get('/api/properties').subscribe({ error: (e) => (status = e.status) });

    backend.expectOne('/api/properties').flush({}, { status: code, statusText: 'x' });

    expect(status).toBe(code);
    expect(auth.refreshSession).not.toHaveBeenCalled();
    expect(auth.handleSessionLost).not.toHaveBeenCalled();
  });

  it('ignores 401s from non-API URLs', () => {
    let status = 0;
    http.get('https://other.example/data').subscribe({ error: (e) => (status = e.status) });

    backend.expectOne('https://other.example/data').flush({}, { status: 401, statusText: 'x' });

    expect(status).toBe(401);
    expect(auth.refreshSession).not.toHaveBeenCalled();
  });

  it('does not mistake a look-alike path for the API', () => {
    http.get('/apiary/hives').subscribe({ error: () => undefined });

    backend.expectOne('/apiary/hives').flush({}, { status: 401, statusText: 'x' });

    expect(auth.refreshSession).not.toHaveBeenCalled();
  });
});
