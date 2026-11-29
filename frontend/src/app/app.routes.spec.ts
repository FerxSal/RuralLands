import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from './core/auth/auth.service';
import { apiErrorInterceptor } from './core/interceptors/api-error.interceptor';
import { routes } from './app.routes';

/** The real route table, with a stand-in AuthService: protected pages stay protected, public ones stay public. */
describe('app routes', () => {
  const login = vi.fn();
  const authenticated = signal(false);

  beforeEach(() => {
    login.mockReset();
    authenticated.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: authenticated,
            session: signal(null),
            roles: signal(['LANDOWNER']),
            login,
            logout: vi.fn(),
          },
        },
      ],
    });
  });

  it('sends an anonymous visitor to sign in, remembering the dashboard, and never loads properties', async () => {
    const harness = await RouterTestingHarness.create();
    const backend = TestBed.inject(HttpTestingController);

    await harness.navigateByUrl('/dashboard');

    expect(login).toHaveBeenCalledWith('/dashboard');
    expect(harness.routeNativeElement?.querySelector('app-dashboard')).toBeFalsy();
    backend.expectNone('/api/properties');
  });

  it('protects the dashboard with its query string too', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/dashboard?page=3');

    expect(login).toHaveBeenCalledWith('/dashboard?page=3');
  });

  it('protects the root path, which leads to the dashboard', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/');

    expect(login).toHaveBeenCalledWith('/dashboard');
  });

  it('treats unknown URLs as protected (they redirect to the guarded dashboard)', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/no/such/page');

    expect(login).toHaveBeenCalled();
  });

  it('shows the dashboard to a signed-in user', async () => {
    authenticated.set(true);
    const harness = await RouterTestingHarness.create();
    const backend = TestBed.inject(HttpTestingController);

    await harness.navigateByUrl('/dashboard');
    backend
      .expectOne((r) => r.url === '/api/properties')
      .flush({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 12 });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(login).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/dashboard');
    expect(harness.routeNativeElement?.querySelector('app-dashboard')).toBeTruthy();
  });

  it('keeps the sign-out landing page public', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/signed-out');

    expect(login).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/signed-out');
    expect(harness.routeNativeElement?.textContent).toContain('You have signed out');
  });
});
