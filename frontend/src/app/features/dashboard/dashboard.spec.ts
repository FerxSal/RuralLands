import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, AuthService } from '../../core/auth/auth.service';
import { apiErrorInterceptor } from '../../core/interceptors/api-error.interceptor';
import { Page, Property } from '../properties/property.model';
import { Dashboard, canonicalPageParam, classifyError, parsePageParam } from './dashboard';

function property(n: number, overrides: Partial<Property> = {}): Property {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    title: `Property ${n}`,
    areaHectares: 10 + n,
    latitude: 38.7,
    longitude: -9.1,
    cropType: 'Olive',
    description: null,
    status: 'SUBMITTED',
    createdAt: '2026-11-29T10:15:30Z',
    ...overrides,
  };
}

function pageOf(items: Property[], paging: { number?: number; totalPages?: number; totalElements?: number } = {}): Page<Property> {
  return {
    content: items,
    number: paging.number ?? 0,
    size: 12,
    totalPages: paging.totalPages ?? 1,
    totalElements: paging.totalElements ?? items.length,
  };
}

async function setup(url: string, roles: AppRole[] = ['LANDOWNER'], state?: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'dashboard', component: Dashboard }], withComponentInputBinding()),
      // Same error mapping as production, so failures arrive as the app really sees them.
      provideHttpClient(withInterceptors([apiErrorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { roles: signal(roles) } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const backend = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  if (state) {
    // Arrive the way the registration page does: a router navigation carrying state.
    await router.navigateByUrl(url, { state });
    harness.detectChanges();
  } else {
    await harness.navigateByUrl(url, Dashboard);
  }

  const el = (): HTMLElement => harness.fixture.nativeElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ').trim();
  // Not `whenStable()`: in zoneless mode that also waits for requests the test has not answered yet.
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    harness.detectChanges();
  };
  // `expectOne` consumes the request, so keep it until it is answered: a test can inspect it and then respond.
  let pending: TestRequest | null = null;
  const request = (): TestRequest => (pending ??= backend.expectOne((r) => r.url === '/api/properties'));
  const take = (): TestRequest => {
    const req = request();
    pending = null;
    return req;
  };
  const respond = async (body: Page<Property>) => {
    take().flush(body);
    await settle();
  };
  const fail = async (status: number) => {
    const req = take();
    if (status === 0) {
      req.error(new ProgressEvent('error'));
    } else {
      req.flush({ title: 'x', status, detail: 'internal detail that must not be shown' }, { status, statusText: 'x' });
    }
    await settle();
  };
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  const nothingPending = () => backend.verify();

  return { harness, backend, router, el, text, settle, request, respond, fail, button, nothingPending };
}

describe('Dashboard', () => {
  describe('loading, data and count', () => {
    it('shows a busy placeholder while the first page is loading, and no cards', async () => {
      const t = await setup('/dashboard');

      expect(t.el().querySelector('[aria-busy="true"]')).not.toBeNull();
      expect(t.el().querySelectorAll('app-property-card').length).toBe(0);
      expect(t.text()).not.toContain('properties yet');
      await t.respond(pageOf([]));
    });

    it('asks the backend for page 0 of 12, newest first, and renders a card per property with the total', async () => {
      const t = await setup('/dashboard');
      expect(t.request().request.urlWithParams).toBe('/api/properties?page=0&size=12&sort=createdAt,desc');

      await t.respond(pageOf([property(1), property(2)], { totalElements: 2 }));

      expect(t.el().querySelectorAll('app-property-card').length).toBe(2);
      expect(t.text()).toContain('Property 1');
      expect(t.text()).toContain('Property 2');
      expect(t.text()).toContain('2 properties');
      expect(t.el().querySelector('[aria-busy="true"]')).toBeNull();
      t.nothingPending();
    });

    it('shows the server total, not the size of the current page', async () => {
      const t = await setup('/dashboard');

      await t.respond(pageOf([property(1), property(2)], { totalElements: 25, totalPages: 3 }));

      expect(t.text()).toContain('25 properties');
    });

    it('uses the singular for one property', async () => {
      const t = await setup('/dashboard');

      await t.respond(pageOf([property(1)]));

      expect(t.text()).toContain('1 property');
      expect(t.text()).not.toContain('1 properties');
    });
  });

  describe('cards open the details page', () => {
    it.each([[['LANDOWNER'] as AppRole[]], [['OFFICER'] as AppRole[]], [['LANDOWNER', 'OFFICER'] as AppRole[]]])(
      'for roles %j, every card links to /properties/{id}',
      async (roles) => {
        const t = await setup('/dashboard', roles);

        await t.respond(pageOf([property(1), property(2)]));

        const links = Array.from(t.el().querySelectorAll<HTMLAnchorElement>('app-property-card a.card__link'));
        expect(links.map((a) => a.getAttribute('href'))).toEqual([
          `/properties/${property(1).id}`,
          `/properties/${property(2).id}`,
        ]);
        expect(links.map((a) => a.textContent)).toEqual(['Property 1', 'Property 2']);
      },
    );
  });

  describe('empty state', () => {
    it('tells a landowner they have registered nothing, with no count, cards or pager', async () => {
      const t = await setup('/dashboard', ['LANDOWNER']);

      await t.respond(pageOf([], { totalPages: 0, totalElements: 0 }));

      expect(t.text()).toContain("You haven't registered any properties yet.");
      expect(t.el().querySelectorAll('app-property-card').length).toBe(0);
      expect(t.el().querySelector('nav.pager')).toBeNull();
      expect(t.text()).not.toMatch(/Page \d+ of/);
    });

    it('tells an officer that nothing is registered in the system', async () => {
      const t = await setup('/dashboard', ['OFFICER']);

      await t.respond(pageOf([], { totalPages: 0, totalElements: 0 }));

      expect(t.text()).toContain('No properties have been registered yet.');
      expect(t.text()).not.toContain("You haven't");
    });
  });

  describe('role-based presentation (wording only, the backend decides the data)', () => {
    it.each([
      [['LANDOWNER'] as AppRole[], 'My properties', 'The properties you have registered'],
      [['OFFICER'] as AppRole[], 'All properties', 'Every registered property'],
      [['LANDOWNER', 'OFFICER'] as AppRole[], 'All properties', 'Every registered property'], // OFFICER wins
      [['OFFICER', 'LANDOWNER'] as AppRole[], 'All properties', 'Every registered property'],
      [[] as AppRole[], 'Properties', ''],
    ])('roles %j -> "%s"', async (roles, heading, description) => {
      const t = await setup('/dashboard', roles);
      await t.respond(pageOf([property(1)]));

      expect(t.el().querySelector('h1')?.textContent).toBe(heading);
      expect(t.text()).toContain(description);
    });

    it('does not change what is requested for any role', async () => {
      for (const roles of [['LANDOWNER'], ['OFFICER'], ['LANDOWNER', 'OFFICER']] as AppRole[][]) {
        TestBed.resetTestingModule();
        const t = await setup('/dashboard', roles);
        expect(t.request().request.urlWithParams).toBe('/api/properties?page=0&size=12&sort=createdAt,desc');
        await t.respond(pageOf([]));
      }
    });
  });

  describe('errors', () => {
    it('explains a network failure and offers a retry', async () => {
      const t = await setup('/dashboard');

      await t.fail(0);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain("can't reach the server");
      expect(t.button('Try again')).toBeDefined();
    });

    it.each([500, 502, 503])('explains a %s and offers a retry, without leaking the server detail', async (status) => {
      const t = await setup('/dashboard');

      await t.fail(status);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain('server ran into a problem');
      expect(t.text()).not.toContain('internal detail');
      expect(t.button('Try again')).toBeDefined();
    });

    it('retry loads the page again and shows the data when the server has recovered', async () => {
      const t = await setup('/dashboard');
      await t.fail(500);

      t.button('Try again')?.click();
      await t.settle();
      expect(t.request().request.urlWithParams).toBe('/api/properties?page=0&size=12&sort=createdAt,desc');
      await t.respond(pageOf([property(1)]));

      expect(t.el().querySelector('[role="alert"]')).toBeNull();
      expect(t.text()).toContain('Property 1');
      t.nothingPending();
    });

    it('retry that fails again shows the error again', async () => {
      const t = await setup('/dashboard');
      await t.fail(503);

      t.button('Try again')?.click();
      await t.settle();
      await t.fail(503);

      expect(t.el().querySelector('[role="alert"]')).not.toBeNull();
      expect(t.button('Try again')).toBeDefined();
    });

    it('403 is an access-denied message with no retry button', async () => {
      const t = await setup('/dashboard', []);

      await t.fail(403);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain("doesn't have access");
      expect(t.button('Try again')).toBeUndefined();
      expect(t.el().querySelectorAll('app-property-card').length).toBe(0);
    });

    it('401 reaching the page (the interceptor is already signing in again) offers no retry either', async () => {
      const t = await setup('/dashboard');

      await t.fail(401);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain('session has ended');
      expect(t.button('Try again')).toBeUndefined();
    });

    it.each([400, 404])('an unexpected %s is reported without a retry', async (status) => {
      const t = await setup('/dashboard');

      await t.fail(status);

      expect(t.el().querySelector('[role="alert"]')).not.toBeNull();
      expect(t.button('Try again')).toBeUndefined();
    });
  });

  describe('pagination and the URL', () => {
    it('converts the one-based URL page to the zero-based backend page', async () => {
      const t = await setup('/dashboard?page=2');

      expect(t.request().request.params.get('page')).toBe('1');
      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));
    });

    it('shows "Page 2 of 3" with both buttons enabled in the middle', async () => {
      const t = await setup('/dashboard?page=2');

      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));

      expect(t.text()).toContain('Page 2 of 3');
      expect((t.button('Previous') as HTMLButtonElement).disabled).toBe(false);
      expect((t.button('Next') as HTMLButtonElement).disabled).toBe(false);
    });

    it('first page: Previous is disabled; last page: Next is disabled', async () => {
      const first = await setup('/dashboard');
      await first.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));
      expect(first.text()).toContain('Page 1 of 3');
      expect((first.button('Previous') as HTMLButtonElement).disabled).toBe(true);
      expect((first.button('Next') as HTMLButtonElement).disabled).toBe(false);

      TestBed.resetTestingModule();
      const last = await setup('/dashboard?page=3');
      await last.respond(pageOf([property(25)], { number: 2, totalPages: 3, totalElements: 25 }));
      expect(last.text()).toContain('Page 3 of 3');
      expect((last.button('Next') as HTMLButtonElement).disabled).toBe(true);
      expect((last.button('Previous') as HTMLButtonElement).disabled).toBe(false);
    });

    it('shows no pager when everything fits on one page', async () => {
      const t = await setup('/dashboard');

      await t.respond(pageOf([property(1), property(2)], { totalPages: 1 }));

      expect(t.el().querySelector('nav.pager')).toBeNull();
    });

    it('Next puts ?page=2 in the URL and requests backend page 1', async () => {
      const t = await setup('/dashboard');
      await t.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));

      t.button('Next')?.click();
      await t.settle();

      expect(t.router.url).toBe('/dashboard?page=2');
      expect(t.request().request.params.get('page')).toBe('1');
      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));
      expect(t.text()).toContain('Page 2 of 3');
    });

    it('Previous back to page 1 gives the clean URL without a page parameter', async () => {
      const t = await setup('/dashboard?page=2');
      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));

      t.button('Previous')?.click();
      await t.settle();

      expect(t.router.url).toBe('/dashboard');
      expect(t.request().request.params.get('page')).toBe('0');
      await t.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));
    });

    // The router answers the browser's back/forward buttons by navigating to the earlier/later URL, which is what this
    // does. (The harness has no popstate listener, so the real buttons are checked in the browser run.)
    it('going to an earlier and then a later URL, as back and forward do, loads the matching page', async () => {
      const t = await setup('/dashboard');
      await t.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));
      t.button('Next')?.click();
      await t.settle();
      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));
      expect(t.router.url).toBe('/dashboard?page=2');

      await t.router.navigateByUrl('/dashboard'); // back
      await t.settle();
      expect(t.request().request.params.get('page')).toBe('0');
      await t.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));
      expect(t.text()).toContain('Page 1 of 3');

      await t.router.navigateByUrl('/dashboard?page=2'); // forward
      await t.settle();
      expect(t.request().request.params.get('page')).toBe('1');
      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));
      expect(t.text()).toContain('Page 2 of 3');
      t.nothingPending();
    });

    it('a changed ?page= in the URL (e.g. a typed link) loads that page', async () => {
      const t = await setup('/dashboard');
      await t.respond(pageOf([property(1)], { totalPages: 5, totalElements: 50 }));

      await t.router.navigateByUrl('/dashboard?page=4');
      await t.settle();
      expect(t.request().request.params.get('page')).toBe('3');
      await t.respond(pageOf([property(37)], { number: 3, totalPages: 5, totalElements: 50 }));

      expect(t.text()).toContain('Page 4 of 5');
    });
  });

  describe('invalid and out-of-range pages', () => {
    it.each(['abc', '0', '-3', '1.5', '', ' 2', '2 ', '1e3', '9999999', '+2', '٣'])(
      'treats ?page=%j as page 1, cleans the URL once, and does not loop',
      async (raw) => {
        const t = await setup(`/dashboard?page=${encodeURIComponent(raw)}`);

        expect(t.request().request.params.get('page')).toBe('0');
        await t.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));

        expect(t.router.url).toBe('/dashboard');
        expect(t.text()).toContain('Page 1 of 3');
        t.nothingPending(); // no extra requests: no redirect loop
      },
    );

    it('normalises ?page=1 and zero-padded numbers to the canonical URL', async () => {
      const one = await setup('/dashboard?page=1');
      await one.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));
      expect(one.router.url).toBe('/dashboard');
      one.nothingPending();

      TestBed.resetTestingModule();
      const padded = await setup('/dashboard?page=02');
      expect(padded.request().request.params.get('page')).toBe('1');
      await padded.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));
      expect(padded.router.url).toBe('/dashboard?page=2');
    });

    it('a page past the end goes to the last page, never showing "Page 9 of 3", and settles', async () => {
      const t = await setup('/dashboard?page=9');
      expect(t.request().request.params.get('page')).toBe('8');

      await t.respond(pageOf([], { number: 8, totalPages: 3, totalElements: 25 }));
      expect(t.text()).not.toContain('Page 9');
      expect(t.el().querySelector('[aria-busy="true"]')).not.toBeNull(); // waiting for the corrected page

      expect(t.router.url).toBe('/dashboard?page=3');
      expect(t.request().request.params.get('page')).toBe('2');
      await t.respond(pageOf([property(25)], { number: 2, totalPages: 3, totalElements: 25 }));

      expect(t.text()).toContain('Page 3 of 3');
      expect(t.text()).toContain('Property 25');
      t.nothingPending();
    });

    it('a page past an EMPTY dataset goes to the clean URL and shows the empty state, never "Page 1 of 0"', async () => {
      const t = await setup('/dashboard?page=4');

      await t.respond(pageOf([], { number: 3, totalPages: 0, totalElements: 0 }));
      expect(t.router.url).toBe('/dashboard');
      expect(t.request().request.params.get('page')).toBe('0');
      await t.respond(pageOf([], { number: 0, totalPages: 0, totalElements: 0 }));

      expect(t.text()).toContain("You haven't registered any properties yet.");
      expect(t.text()).not.toMatch(/Page \d+ of 0/);
      expect(t.el().querySelector('nav.pager')).toBeNull();
      t.nothingPending();
    });

    it('when the dataset shrank since the page was valid, a retry lands on the last page that exists', async () => {
      const t = await setup('/dashboard?page=3');
      await t.fail(500);

      t.button('Try again')?.click();
      await t.settle();
      await t.respond(pageOf([], { number: 2, totalPages: 2, totalElements: 14 })); // now only 2 pages
      expect(t.router.url).toBe('/dashboard?page=2');
      await t.respond(pageOf([property(13), property(14)], { number: 1, totalPages: 2, totalElements: 14 }));

      expect(t.text()).toContain('Page 2 of 2');
      t.nothingPending();
    });
  });
});

describe('Dashboard registration entry points', () => {
  const registerLinks = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href="/properties/new"]'));

  it.each([
    [['LANDOWNER'] as AppRole[], true],
    [['LANDOWNER', 'OFFICER'] as AppRole[], true], // dual-role: the backend lets them register
    [['OFFICER'] as AppRole[], false],
    [[] as AppRole[], false],
  ])('roles %j: Register property button visible = %s', async (roles, visible) => {
    const t = await setup('/dashboard', roles);
    await t.respond(pageOf([property(1)]));

    const links = registerLinks(t.el());
    expect(links.length).toBe(visible ? 1 : 0);
    if (visible) expect(links[0]?.textContent?.trim()).toBe('Register property');
  });

  it('keeps the button while loading and after an error, so a landowner can always start a registration', async () => {
    const t = await setup('/dashboard', ['LANDOWNER']);
    expect(registerLinks(t.el()).length).toBe(1);

    await t.fail(500);

    expect(registerLinks(t.el()).length).toBe(1);
  });

  it('offers landowners a "Register your first property" link in the empty state', async () => {
    const t = await setup('/dashboard', ['LANDOWNER']);

    await t.respond(pageOf([], { totalPages: 0, totalElements: 0 }));

    const emptyLink = t.el().querySelector<HTMLAnchorElement>('.state a');
    expect(emptyLink?.textContent?.trim()).toBe('Register your first property');
    expect(emptyLink?.getAttribute('href')).toBe('/properties/new');
  });

  it('offers a dual-role user the same empty-state link (they may register), but not an officer-only user', async () => {
    const dual = await setup('/dashboard', ['LANDOWNER', 'OFFICER']);
    await dual.respond(pageOf([], { totalPages: 0, totalElements: 0 }));
    expect(dual.el().querySelector('.state a')).not.toBeNull();
    expect(dual.text()).toContain('No properties have been registered yet.'); // officer wording still wins

    TestBed.resetTestingModule();
    const officer = await setup('/dashboard', ['OFFICER']);
    await officer.respond(pageOf([], { totalPages: 0, totalElements: 0 }));
    expect(officer.el().querySelector('.state a')).toBeNull();
  });

  describe('confirmation after registering', () => {
    it('says which property was registered and that it awaits review', async () => {
      const t = await setup('/dashboard', ['LANDOWNER'], { registered: 'Quinta do Sol' });
      await t.respond(pageOf([property(1)]));

      const notice = t.el().querySelector('[role="status"]');
      expect(notice?.textContent).toContain('“Quinta do Sol” was registered and is awaiting review.');
    });

    it('can be dismissed', async () => {
      const t = await setup('/dashboard', ['LANDOWNER'], { registered: 'Quinta do Sol' });
      await t.respond(pageOf([property(1)]));

      t.el().querySelector<HTMLButtonElement>('.notice__dismiss')?.click();
      await t.settle();

      expect(t.el().querySelector('[role="status"]')).toBeNull();
    });

    it('stays while the list loads, and survives paging (it belongs to this visit)', async () => {
      const t = await setup('/dashboard', ['LANDOWNER'], { registered: 'Quinta do Sol' });
      expect(t.el().querySelector('[role="status"]')).not.toBeNull();
      await t.respond(pageOf([property(1)], { totalPages: 3, totalElements: 25 }));

      t.button('Next')?.click();
      await t.settle();
      await t.respond(pageOf([property(13)], { number: 1, totalPages: 3, totalElements: 25 }));

      expect(t.el().querySelector('[role="status"]')).not.toBeNull();
    });

    it('is absent for a normal visit', async () => {
      const t = await setup('/dashboard', ['LANDOWNER']);
      await t.respond(pageOf([property(1)]));

      expect(t.el().querySelector('[role="status"]')).toBeNull();
    });

    it.each([[{ registered: '' }], [{ registered: '   ' }], [{ registered: 42 }], [{ other: 'x' }], [{}]])(
      'ignores unusable state %j',
      async (state) => {
        const t = await setup('/dashboard', ['LANDOWNER'], state);
        await t.respond(pageOf([property(1)]));

        expect(t.el().querySelector('[role="status"]')).toBeNull();
      },
    );

    it('shows a title as text, never as markup', async () => {
      const t = await setup('/dashboard', ['LANDOWNER'], { registered: '<b>bold</b><img src=x onerror=alert(1)>' });
      await t.respond(pageOf([property(1)]));

      const notice = t.el().querySelector('[role="status"]');
      expect(notice?.querySelector('b')).toBeNull();
      expect(notice?.querySelector('img')).toBeNull();
      expect(notice?.textContent).toContain('<b>bold</b>');
    });
  });
});

describe('page helpers', () => {
  it.each([
    [undefined, 1], [null, 1], ['', 1], ['abc', 1], ['0', 1], ['-1', 1], ['1.5', 1], ['1', 1], ['2', 2], ['042', 42], ['999999', 999999], ['1000000', 1],
  ])('parsePageParam(%j) = %s', (raw, expected) => {
    expect(parsePageParam(raw as string | null | undefined)).toBe(expected);
  });

  it('canonicalPageParam omits page 1 and keeps the rest', () => {
    expect(canonicalPageParam(1)).toBeUndefined();
    expect(canonicalPageParam(2)).toBe('2');
  });

  it('classifyError reads the status from the raw error, the wrapped one, or HTTP errors', () => {
    expect(classifyError({ status: 0 })).toBe('network');
    expect(classifyError(new Error('wrapped', { cause: { status: 503 } }))).toBe('server');
    expect(classifyError({ status: 403 })).toBe('forbidden');
    expect(classifyError({ status: 401 })).toBe('session');
    expect(classifyError({ status: 404 })).toBe('unexpected');
    expect(classifyError(new Error('a bug'))).toBe('unexpected');
    expect(classifyError(undefined)).toBe('unexpected');
    expect(classifyError('text')).toBe('unexpected');
  });
});
