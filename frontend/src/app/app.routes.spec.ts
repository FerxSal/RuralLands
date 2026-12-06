import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, AuthService } from './core/auth/auth.service';
import { apiErrorInterceptor } from './core/interceptors/api-error.interceptor';
import { routes } from './app.routes';

/** The real route table, with a stand-in AuthService: protected pages stay protected, public ones stay public. */
describe('app routes', () => {
  const login = vi.fn();
  const authenticated = signal(false);
  const roles = signal<AppRole[]>(['LANDOWNER']);

  beforeEach(() => {
    login.mockReset();
    authenticated.set(false);
    roles.set(['LANDOWNER']);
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
            roles,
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

  describe('property registration route', () => {
    const emptyList = (backend: HttpTestingController) =>
      backend
        .expectOne((r) => r.url === '/api/properties')
        .flush({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 12 });

    it('sends an anonymous visitor to sign in and remembers where they wanted to go', async () => {
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/properties/new');

      expect(login).toHaveBeenCalledWith('/properties/new');
      expect(harness.routeNativeElement?.querySelector('app-property-registration')).toBeFalsy();
    });

    it.each([[['LANDOWNER']], [['LANDOWNER', 'OFFICER']]] as AppRole[][][])('opens the form for %j', async (userRoles) => {
      authenticated.set(true);
      roles.set(userRoles);
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/properties/new');

      expect(TestBed.inject(Router).url).toBe('/properties/new');
      expect(harness.routeNativeElement?.querySelector('app-property-registration')).toBeTruthy();
      expect(login).not.toHaveBeenCalled();
    });

    it.each([[['OFFICER']], [[]]] as AppRole[][][])('redirects %j to the dashboard instead of the form', async (userRoles) => {
      authenticated.set(true);
      roles.set(userRoles);
      const harness = await RouterTestingHarness.create();
      const backend = TestBed.inject(HttpTestingController);

      await harness.navigateByUrl('/properties/new');
      emptyList(backend);

      expect(TestBed.inject(Router).url).toBe('/dashboard');
      expect(harness.routeNativeElement?.querySelector('app-property-registration')).toBeFalsy();
    });

    describe('leaving the form with unsaved input', () => {
      afterEach(() => vi.restoreAllMocks());

      async function typedForm() {
        authenticated.set(true);
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/properties/new');
        const title = harness.routeNativeElement?.querySelector<HTMLInputElement>('#title') as HTMLInputElement;
        title.value = 'Half done';
        title.dispatchEvent(new Event('input'));
        harness.detectChanges();
        return { harness };
      }

      it('stays on the form when the user declines to discard', async () => {
        const { harness } = await typedForm();
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

        await harness.navigateByUrl('/dashboard');

        expect(confirm).toHaveBeenCalledTimes(1);
        expect(TestBed.inject(Router).url).toBe('/properties/new');
      });

      it('leaves when the user agrees to discard', async () => {
        const { harness } = await typedForm();
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        const backend = TestBed.inject(HttpTestingController);

        await harness.navigateByUrl('/dashboard');
        emptyList(backend);

        expect(TestBed.inject(Router).url).toBe('/dashboard');
      });
    });
  });

  describe('property details route', () => {
    const ID = '7f1c0d9e-0000-4000-8000-000000000001';
    const body = {
      id: ID, title: 'Quinta do Sol', areaHectares: 12.5, latitude: 38.7, longitude: -9.1, cropType: 'Olive',
      description: null, status: 'SUBMITTED', createdAt: '2026-11-30T12:00:00Z',
    };

    it('sends an anonymous visitor to sign in, remembering the property, and loads nothing', async () => {
      const harness = await RouterTestingHarness.create();
      const backend = TestBed.inject(HttpTestingController);

      await harness.navigateByUrl(`/properties/${ID}`);

      expect(login).toHaveBeenCalledWith(`/properties/${ID}`);
      backend.expectNone(() => true);
    });

    it.each([[['LANDOWNER']], [['OFFICER']], [['LANDOWNER', 'OFFICER']], [[]]] as AppRole[][][])(
      'opens for roles %j (the API decides what each may see)',
      async (userRoles) => {
        authenticated.set(true);
        roles.set(userRoles);
        const harness = await RouterTestingHarness.create();
        const backend = TestBed.inject(HttpTestingController);

        await harness.navigateByUrl(`/properties/${ID}`);
        backend.expectOne(`/api/properties/${ID}`).flush(body);
        harness.detectChanges();
        // Officers also load their review tools; answer those so the page can settle.
        await new Promise((resolve) => setTimeout(resolve, 0));
        harness.detectChanges();
        backend.match(`/api/properties/${ID}/reviews/latest`).forEach((r) => r.flush({}, { status: 404, statusText: 'Not Found' }));
        backend.match(`/api/properties/${ID}/decisions`).forEach((r) => r.flush([]));
        await harness.fixture.whenStable();
        harness.detectChanges();

        expect(TestBed.inject(Router).url).toBe(`/properties/${ID}`);
        expect(harness.routeNativeElement?.querySelector('app-property-details h1')?.textContent).toBe('Quinta do Sol');
        expect(login).not.toHaveBeenCalled();
      },
    );

    it('keeps "properties/new" the registration form, never an id', async () => {
      authenticated.set(true);
      const harness = await RouterTestingHarness.create();
      const backend = TestBed.inject(HttpTestingController);

      await harness.navigateByUrl('/properties/new');

      expect(harness.routeNativeElement?.querySelector('app-property-registration')).toBeTruthy();
      expect(harness.routeNativeElement?.querySelector('app-property-details')).toBeFalsy();
      backend.expectNone(() => true);
    });

    it('shows "not found" for an id that cannot exist, without calling the API', async () => {
      authenticated.set(true);
      const harness = await RouterTestingHarness.create();
      const backend = TestBed.inject(HttpTestingController);

      await harness.navigateByUrl('/properties/abc');
      await harness.fixture.whenStable();
      harness.detectChanges();

      expect(harness.routeNativeElement?.textContent).toContain('Property not found');
      backend.expectNone(() => true);
    });
  });
});
