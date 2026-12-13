import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, AuthService } from '../../core/auth/auth.service';
import { apiErrorInterceptor } from '../../core/interceptors/api-error.interceptor';
import { Property } from '../properties/property.model';
import { PropertyDetails, classifyDetailsError, classifySaveError } from './property-details';

@Component({ template: '' })
class Stub {}

const ID = '7f1c0d9e-0000-4000-8000-000000000001';
const OTHER_ID = '7f1c0d9e-0000-4000-8000-000000000002';

function property(overrides: Partial<Property> = {}): Property {
  return {
    id: ID,
    title: 'Quinta do Sol',
    areaHectares: 12.5,
    latitude: 38.123456,
    longitude: -9.1,
    cropType: 'Olive',
    description: 'Terraced grove near the river.',
    status: 'SUBMITTED',
    createdAt: '2026-11-30T12:00:00Z',
    ...overrides,
  };
}

async function setup(url = `/properties/${ID}`, roles: AppRole[] = ['LANDOWNER']) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: { roles: () => roles } },
      provideRouter(
        [{ path: 'properties/:id', component: PropertyDetails }, { path: 'dashboard', component: Stub }],
        withComponentInputBinding(),
      ),
      // Same error mapping as production, so failures arrive as the app really sees them.
      provideHttpClient(withInterceptors([apiErrorInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const harness = await RouterTestingHarness.create();
  const backend = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  await harness.navigateByUrl(url, PropertyDetails);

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
  // `expectOne` consumes the request, so keep it until it is answered.
  let pending: TestRequest | null = null;
  const request = (id = ID): TestRequest => (pending ??= backend.expectOne(`/api/properties/${id}`));
  const take = (id = ID): TestRequest => {
    const req = request(id);
    pending = null;
    return req;
  };
  const respond = async (body: Property, id = ID) => {
    take(id).flush(body);
    await settle();
  };
  const fail = async (status: number, id = ID) => {
    const req = take(id);
    if (status === 0) req.error(new ProgressEvent('error'));
    else req.flush({ title: 'x', status, detail: 'internal detail that must not be shown' }, { status, statusText: 'x' });
    await settle();
  };
  const facts = () =>
    Object.fromEntries(
      Array.from(el().querySelectorAll('dl > div')).map((row) => [
        row.querySelector('dt')?.textContent?.trim() ?? '',
        row.querySelector('dd')?.textContent?.trim() ?? '',
      ]),
    );
  const button = (label: string) => Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === label);

  return { harness, backend, router, el, text, settle, request, respond, fail, facts, button };
}

describe('PropertyDetails', () => {
  describe('loading and data', () => {
    it('shows a busy placeholder under a neutral heading while loading, with a way back', async () => {
      const t = await setup();

      expect(t.el().querySelector('h1')?.textContent).toBe('Property details');
      expect(t.el().querySelector('[aria-busy="true"]')).not.toBeNull();
      expect(t.el().querySelector('.details__back')?.getAttribute('href')).toBe('/dashboard');
      await t.respond(property());
    });

    it('requests exactly the property in the URL, once', async () => {
      const t = await setup();

      expect(t.request().request.method).toBe('GET');
      await t.respond(property());
      t.backend.verify();
    });

    it('shows every field the API returns, formatted', async () => {
      const t = await setup();

      await t.respond(property());

      expect(t.el().querySelector('h1')?.textContent).toBe('Quinta do Sol');
      expect(t.text()).toContain('Submitted');
      const { Registered: registered, ...others } = t.facts();
      expect(others).toEqual({
        'Crop type': 'Olive',
        Area: '12.5 ha',
        Latitude: '38.123456', // up to six decimals, unlike the list's four
        Longitude: '-9.1000',
      });
      expect(registered).toMatch(/^Nov 30, 2026, \d{1,2}:\d{2}:\d{2}\s(AM|PM)$/); // date and time, in the viewer's time zone
      expect(t.el().querySelector('time')?.getAttribute('datetime')).toBe('2026-11-30T12:00:00Z');
      expect(t.el().querySelector('.description')?.textContent).toBe('Terraced grove near the river.');
      expect(t.el().querySelector('.reference code')?.textContent).toBe(ID);
      expect(t.el().querySelector('[role="alert"]')).toBeNull();
      expect(t.el().querySelector('[aria-busy="true"]')).toBeNull();
    });

    it.each([
      ['SUBMITTED', 'Submitted', 'Waiting for a registry officer to review it.'],
      ['APPROVED', 'Approved', 'Approved by a registry officer.'],
      ['REJECTED', 'Rejected', 'Rejected by a registry officer.'],
    ] as const)('explains the %s status in plain words, and invents nothing about why', async (status, label, note) => {
      const t = await setup();

      await t.respond(property({ status }));

      expect(t.el().querySelector('app-status-badge')?.textContent?.trim()).toBe(label);
      expect(t.el().querySelector('.details__status-note')?.textContent).toBe(note);
      expect(t.text()).not.toMatch(/reason|comment|because/i);
    });

    it('keeps the line breaks of a multi-line description', async () => {
      const t = await setup();

      await t.respond(property({ description: 'First line\nSecond line' }));

      const description = t.el().querySelector<HTMLElement>('.description');
      expect(description?.textContent).toBe('First line\nSecond line');
      expect(getComputedStyle(description as HTMLElement).whiteSpace).toBe('pre-wrap');
    });

    it.each([null, '', '   \n '])('says so when there is no description (%j)', async (description) => {
      const t = await setup();

      await t.respond(property({ description }));

      expect(t.el().querySelector('.description')).toBeNull();
      expect(t.text()).toContain('No description was provided.');
    });

    it('omits the location panel instead of printing NaN when coordinates are unusable', async () => {
      const t = await setup();

      await t.respond(property({ latitude: Number.NaN }));

      expect(t.facts()).not.toHaveProperty('Latitude');
      expect(t.text()).not.toContain('NaN');
    });

    it('renders text from the API as text, never as markup', async () => {
      const t = await setup();

      await t.respond(property({ title: '<img src=x onerror=alert(1)>', description: '<b>bold</b>', cropType: '<i>x</i>' }));

      expect(t.el().querySelector('img:not(.leaflet-tile):not(.map-tile)')).toBeNull(); // map tiles are the only images
      expect(t.el().querySelector('.description b')).toBeNull();
      expect(t.el().querySelector('dd i')).toBeNull();
      expect(t.el().querySelector('h1')?.textContent).toBe('<img src=x onerror=alert(1)>');
    });

    it('formats areas the way the list does', async () => {
      const t = await setup();

      await t.respond(property({ areaHectares: 1234.5 }));

      expect(t.facts()['Area']).toBe('1,234.5 ha');
    });
  });

  describe('errors', () => {
    it('404: one neutral message for "missing" and "not yours", no retry, and a way back', async () => {
      const t = await setup();

      await t.fail(404);

      const alert = t.el().querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('Property not found');
      expect(alert?.textContent).toContain('may have been removed, or you may not have access');
      expect(t.button('Try again')).toBeUndefined();
      expect(t.el().querySelector('.details__back')?.getAttribute('href')).toBe('/dashboard');
      expect(t.text()).not.toContain('internal detail');
    });

    it('403: an access message with no retry', async () => {
      const t = await setup();

      await t.fail(403);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain("doesn't have access");
      expect(t.button('Try again')).toBeUndefined();
    });

    it('401 reaching the page (the interceptor is already signing in again): no retry', async () => {
      const t = await setup();

      await t.fail(401);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain('session has ended');
      expect(t.button('Try again')).toBeUndefined();
    });

    it.each([0, 500, 502, 503])('%s: explained, with a retry, without leaking the server detail', async (status) => {
      const t = await setup();

      await t.fail(status);

      const alert = t.el().querySelector('[role="alert"]');
      expect(alert?.textContent).toMatch(status === 0 ? /can't reach the server/ : /server ran into a problem/);
      expect(t.button('Try again')).toBeDefined();
      expect(t.text()).not.toContain('internal detail');
    });

    it('retry loads the property again and shows it when the server has recovered', async () => {
      const t = await setup();
      await t.fail(503);

      t.button('Try again')?.click();
      await t.settle();
      await t.respond(property());

      expect(t.el().querySelector('[role="alert"]')).toBeNull();
      expect(t.el().querySelector('h1')?.textContent).toBe('Quinta do Sol');
      t.backend.verify();
    });

    it('a retry that fails again shows the error again', async () => {
      const t = await setup();
      await t.fail(500);

      t.button('Try again')?.click();
      await t.settle();
      await t.fail(500);

      expect(t.el().querySelector('[role="alert"]')).not.toBeNull();
      expect(t.button('Try again')).toBeDefined();
    });

    it.each([400, 409, 418])('an unexpected %s is reported without a retry', async (status) => {
      const t = await setup();

      await t.fail(status);

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain('Something went wrong');
      expect(t.button('Try again')).toBeUndefined();
    });

    it('does not fire requests by itself while sitting in an error state', async () => {
      const t = await setup();
      await t.fail(500);

      await new Promise((resolve) => setTimeout(resolve, 50));

      t.backend.verify();
    });
  });

  describe('ids that cannot exist', () => {
    it.each(['abc', 'new', '123', `${ID}x`, `x${ID}`, ID.replace(/-/g, ''), 'not-a-uuid-at-all', '..%2Fx', `${ID.slice(0, 35)}g`])(
      '/properties/%s shows "not found" and sends no request at all',
      async (id) => {
        const t = await setup(`/properties/${id}`);
        await t.settle();

        expect(t.el().querySelector('[role="alert"]')?.textContent).toContain('Property not found');
        expect(t.button('Try again')).toBeUndefined();
        t.backend.expectNone(() => true);
      },
    );

    it('accepts an upper-case UUID', async () => {
      const t = await setup(`/properties/${ID.toUpperCase()}`);

      await t.respond(property({ id: ID.toUpperCase() }), ID.toUpperCase());

      expect(t.el().querySelector('h1')?.textContent).toBe('Quinta do Sol');
    });
  });

  describe('navigating between properties', () => {
    it('loads the other property when the id in the URL changes, replacing what was shown', async () => {
      const t = await setup();
      await t.respond(property());

      await t.router.navigateByUrl(`/properties/${OTHER_ID}`);
      await t.settle();
      expect(t.el().querySelector('[aria-busy="true"]')).not.toBeNull();
      expect(t.el().querySelector('h1')?.textContent).toBe('Property details'); // nothing stale
      await t.respond(property({ id: OTHER_ID, title: 'Herdade Nova' }), OTHER_ID);

      expect(t.el().querySelector('h1')?.textContent).toBe('Herdade Nova');
      expect(t.el().querySelector('.reference code')?.textContent).toBe(OTHER_ID);
      t.backend.verify();
    });

    it('moves from a valid id to an invalid one without a request', async () => {
      const t = await setup();
      await t.respond(property());

      await t.router.navigateByUrl('/properties/abc');
      await t.settle();

      expect(t.el().querySelector('[role="alert"]')?.textContent).toContain('Property not found');
      t.backend.verify();
    });
  });

  describe('officer tools', () => {
    it('are not shown to a landowner, and no officer request is sent', async () => {
      const t = await setup(`/properties/${ID}`, ['LANDOWNER']);
      await t.respond(property());

      expect(t.el().querySelector('app-ai-review-panel')).toBeNull();
      expect(t.el().querySelector('app-decision-panel')).toBeNull();
      t.backend.verify();
    });

    it('show the AI review and the decision panel to an officer', async () => {
      const t = await setup(`/properties/${ID}`, ['OFFICER']);
      await t.respond(property());

      expect(t.el().querySelector('app-ai-review-panel')).not.toBeNull();
      expect(t.el().querySelector('app-decision-panel')).not.toBeNull();
      t.backend.expectOne(`/api/properties/${ID}/reviews/latest`);
      t.backend.expectOne(`/api/properties/${ID}/decisions`);
    });
  });

  describe('updating', () => {
    const type = async (t: Awaited<ReturnType<typeof setup>>, id: string, value: string) => {
      const input = t.el().querySelector<HTMLInputElement>(`#${id}`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      await t.settle();
    };

    it.each([['SUBMITTED'], ['CORRECTIONS_REQUESTED']] as const)('shows Update to a landowner for a %s property', async (status) => {
      const t = await setup();
      await t.respond(property({ status }));

      expect(t.button('Update')).toBeDefined();
    });

    it.each([['APPROVED'], ['REJECTED']] as const)('hides Update once the property is %s', async (status) => {
      const t = await setup();
      await t.respond(property({ status }));

      expect(t.button('Update')).toBeUndefined();
    });

    it('hides Update from officers', async () => {
      const t = await setup(`/properties/${ID}`, ['OFFICER']);
      await t.respond(property());
      t.backend.match(() => true);

      expect(t.button('Update')).toBeUndefined();
    });

    it('turns the Overview and Location panels into a form prefilled with the current values', async () => {
      const t = await setup();
      await t.respond(property());

      t.button('Update')?.click();
      await t.settle();

      const value = (id: string) => (t.el().querySelector(`#${id}`) as HTMLInputElement).value;
      expect([value('cropType'), value('areaHectares'), value('latitude'), value('longitude')]).toEqual([
        'Olive', '12.5', '38.123456', '-9.1',
      ]);
    });

    it('cancel leaves edit mode without sending anything', async () => {
      const t = await setup();
      await t.respond(property());
      t.button('Update')?.click();
      await t.settle();

      t.button('Cancel')?.click();
      await t.settle();

      expect(t.el().querySelector('form')).toBeNull();
      expect(t.facts()['Crop type']).toBe('Olive');
      t.backend.verify();
    });

    it('does not send invalid values', async () => {
      const t = await setup();
      await t.respond(property());
      t.button('Update')?.click();
      await t.settle();
      await type(t, 'latitude', '95');

      t.button('Save changes')?.click();
      await t.settle();

      expect(t.text()).toContain('Latitude must be between -90 and 90.');
      t.backend.verify();
    });

    it('saves with PUT, then reloads the property', async () => {
      const t = await setup();
      await t.respond(property());
      t.button('Update')?.click();
      await t.settle();
      await type(t, 'cropType', '  Vine ');
      await type(t, 'areaHectares', '20');

      t.button('Save changes')?.click();
      await t.settle();

      const put = t.backend.expectOne((r) => r.method === 'PUT' && r.url === `/api/properties/${ID}`);
      expect(put.request.body).toEqual({ cropType: 'Vine', areaHectares: 20, latitude: 38.123456, longitude: -9.1 });
      put.flush(property({ cropType: 'Vine', areaHectares: 20 }));
      await t.settle();
      await t.respond(property({ cropType: 'Vine', areaHectares: 20 }));

      expect(t.el().querySelector('form')).toBeNull();
      expect(t.facts()['Crop type']).toBe('Vine');
    });

    it('stays in the form and explains when the property was already decided', async () => {
      const t = await setup();
      await t.respond(property());
      t.button('Update')?.click();
      await t.settle();

      t.button('Save changes')?.click();
      await t.settle();
      t.backend
        .expectOne((r) => r.method === 'PUT')
        .flush({ title: 'x', status: 409, detail: 'internal' }, { status: 409, statusText: 'Conflict' });
      await t.settle();

      expect(t.el().querySelector('form')).not.toBeNull();
      expect(t.text()).toContain('already approved or rejected');
      expect(t.text()).not.toContain('internal');
    });

    it('classifySaveError maps statuses to kinds', () => {
      expect(classifySaveError({ status: 400 })).toBe('rejected');
      expect(classifySaveError({ status: 404 })).toBe('notFound');
      expect(classifySaveError({ status: 409 })).toBe('locked');
      expect(classifySaveError({ status: 0 })).toBe('network');
      expect(classifySaveError(new Error('bug'))).toBe('unexpected');
    });
  });

  it('classifyDetailsError reads the status from the raw error, the wrapped one, or an HTTP error', () => {
    expect(classifyDetailsError({ status: 0 })).toBe('network');
    expect(classifyDetailsError({ status: 401 })).toBe('session');
    expect(classifyDetailsError({ status: 403 })).toBe('forbidden');
    expect(classifyDetailsError({ status: 404 })).toBe('notFound');
    expect(classifyDetailsError(new Error('wrapped', { cause: { status: 503 } }))).toBe('server');
    expect(classifyDetailsError({ status: 400 })).toBe('unexpected');
    expect(classifyDetailsError(new Error('a bug'))).toBe('unexpected');
    expect(classifyDetailsError(undefined)).toBe('unexpected');
    expect(classifyDetailsError('text')).toBe('unexpected');
  });
});
